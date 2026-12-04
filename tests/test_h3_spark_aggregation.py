"""Unit and gated Spark parity tests for GeoPulse Week 4 Phase 1B PySpark H3 integration.

All default tests run completely offline without starting a SparkSession or JVM.
Live Spark execution tests are explicitly gated behind ``RUN_SPARK_TESTS=1`` so
JVM workloads only execute after explicit user authorization.
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
from decimal import Decimal
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

import h3

from src.config import DATA_PROVENANCE_TAG
from src.h3_aggregation import (
    CATCHMENT_STATUS_EXCLUSIVE,
    CATCHMENT_STATUS_MULTI,
    CATCHMENT_STATUS_NO_OBSERVATION,
    CATCHMENT_STATUS_UNSERVED,
    H3AggregationConfig,
    REQUIRED_PING_COLUMNS,
    aggregate_h3_hourly_observed,
    assign_ping_h3_cells,
    build_membership_lookup,
    compute_non_vehicular_share,
    compute_stationary_dwell_ratio,
    enrich_pings_with_memberships,
    expand_dense_24h_spine,
    run_h3_aggregation,
)
from src.h3_spark_aggregation import (
    DEFAULT_SPARK_OUTPUT_DIR,
    H3_ASSIGNMENTS_OUTPUT_COLUMNS,
    H3_HOURLY_OUTPUT_COLUMNS,
    MIN_AVAILABLE_RAM_BYTES,
    TARGET_DRIVER_MEMORY,
    TARGET_SHUFFLE_PARTITIONS,
    VALIDATED_PING_REQUIRED_FIELDS,
    WINDOWS_HADOOP_FS_IMPL,
    H3SparkConfig,
    assign_h3_res10_scalar,
    assign_h3_res9_scalar,
    build_empty_validated_pings_df,
    check_host_memory_safety,
    compare_assignments_against_reference,
    compare_hourly_outputs_against_reference,
    compare_summary_against_reference,
    configure_spark_pre_launch_environment,
    create_h3_spark_session,
    parse_utc_timestamp_scalar,
    resolve_local_offset_iso_suffix,
    run_h3_spark_aggregation,
    validate_input_files_preflight,
    validate_output_destinations_preflight,
    validate_runtime_prerequisites,
    validate_spark_session_compatibility,
    write_spark_csv_output,
)


class TestH3SparkSafeguardsAndPreflight(unittest.TestCase):
    """Offline tests for configuration, RAM preflight, Java 11 pinning, and output guards."""

    def test_config_defaults_and_safety_enforcement(self):
        cfg = H3SparkConfig()
        self.assertEqual(cfg.output_dir, DEFAULT_SPARK_OUTPUT_DIR)
        self.assertFalse(cfg.overwrite)
        self.assertEqual(cfg.min_available_ram_bytes, MIN_AVAILABLE_RAM_BYTES)
        self.assertEqual(cfg.driver_memory, TARGET_DRIVER_MEMORY)
        self.assertEqual(cfg.shuffle_partitions, TARGET_SHUFFLE_PARTITIONS)
        self.assertTrue(cfg.get_hourly_output_path().endswith("h3_hourly_activity"))
        self.assertTrue(cfg.get_assignments_output_path().endswith("h3_ping_assignments"))

        with self.assertRaises(ValueError):
            H3SparkConfig(min_available_ram_bytes=MIN_AVAILABLE_RAM_BYTES - 1)
        with self.assertRaises(ValueError):
            H3SparkConfig(resolutions=(9,))

    def test_host_memory_safeguard_enforced(self):
        with mock.patch("src.h3_spark_aggregation.query_host_available_memory_bytes", return_value=MIN_AVAILABLE_RAM_BYTES):
            self.assertEqual(check_host_memory_safety(), MIN_AVAILABLE_RAM_BYTES)

        below_threshold = MIN_AVAILABLE_RAM_BYTES - (100 * 1024 * 1024)
        with mock.patch("src.h3_spark_aggregation.query_host_available_memory_bytes", return_value=below_threshold):
            with self.assertRaises(RuntimeError):
                check_host_memory_safety()

        with self.assertRaises(ValueError):
            check_host_memory_safety(min_bytes=1024)

    def test_prelaunch_environment_configuration_and_missing_runtime_failure(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            fake_java_home = Path(tmpdir) / "jdk11"
            (fake_java_home / "bin").mkdir(parents=True)
            (fake_java_home / "bin" / "java.exe").write_text("", encoding="utf-8")
            fake_shim = Path(tmpdir) / "windows-hadoop-shim.jar"
            fake_shim.write_bytes(b"shim")

            with mock.patch("src.h3_spark_aggregation.platform.system", return_value="Windows"), \
                 mock.patch("src.h3_spark_aggregation.query_host_available_memory_bytes", return_value=5 * 1024 ** 3), \
                 mock.patch.dict(os.environ, {"PATH": r"C:\Windows\System32", "JAVA_HOME": r"C:\jdk17"}, clear=False):
                env_info = configure_spark_pre_launch_environment(
                    H3SparkConfig(), java_home=fake_java_home, shim_jar=fake_shim
                )
                self.assertEqual(env_info["JAVA_HOME"], str(fake_java_home))
                self.assertIn("--driver-memory 1536m", env_info["PYSPARK_SUBMIT_ARGS"])
                self.assertIn("spark.sql.shuffle.partitions=4", env_info["PYSPARK_SUBMIT_ARGS"])
                self.assertIn("spark.sql.session.timeZone=UTC", env_info["PYSPARK_SUBMIT_ARGS"])
                self.assertIn("spark.sql.execution.arrow.pyspark.enabled=false", env_info["PYSPARK_SUBMIT_ARGS"])
                self.assertIn(f"spark.hadoop.fs.file.impl={WINDOWS_HADOOP_FS_IMPL}", env_info["PYSPARK_SUBMIT_ARGS"])
                self.assertIn("windows-hadoop-shim.jar", env_info["PYSPARK_SUBMIT_ARGS"])
                self.assertNotIn("sedona", env_info["PYSPARK_SUBMIT_ARGS"].lower())

            # Missing Java 11 fails safely without fallback
            with mock.patch("src.h3_spark_aggregation.platform.system", return_value="Windows"), \
                 mock.patch("src.h3_spark_aggregation.query_host_available_memory_bytes", return_value=5 * 1024 ** 3):
                with self.assertRaises(FileNotFoundError):
                    validate_runtime_prerequisites(
                        java_home=Path(tmpdir) / "missing_jdk11",
                        shim_jar=fake_shim,
                    )

            # Missing Hadoop shim fails safely
            with mock.patch("src.h3_spark_aggregation.platform.system", return_value="Windows"), \
                 mock.patch("src.h3_spark_aggregation.query_host_available_memory_bytes", return_value=5 * 1024 ** 3):
                with self.assertRaises(FileNotFoundError):
                    validate_runtime_prerequisites(
                        java_home=fake_java_home,
                        shim_jar=Path(tmpdir) / "missing-shim.jar",
                    )

    def test_external_and_active_spark_session_compatibility_checks(self):
        # Mock external session with non-UTC timezone -> must fail cleanly
        bad_tz_session = mock.MagicMock()
        bad_tz_session.conf.get.side_effect = lambda key, default="": {
            "spark.sql.session.timeZone": "Asia/Kolkata",
            "spark.sql.execution.arrow.pyspark.enabled": "false",
        }.get(key, default)
        with self.assertRaises(RuntimeError) as ctx:
            validate_spark_session_compatibility(bad_tz_session)
        self.assertIn("UTC", str(ctx.exception))

        # Mock active session with Arrow enabled -> must fail cleanly
        bad_arrow_session = mock.MagicMock()
        bad_arrow_session.conf.get.side_effect = lambda key, default="": {
            "spark.sql.session.timeZone": "UTC",
            "spark.sql.execution.arrow.pyspark.enabled": "true",
        }.get(key, default)
        with self.assertRaises(RuntimeError) as ctx_arrow:
            validate_spark_session_compatibility(bad_arrow_session)
        self.assertIn("arrow", str(ctx_arrow.exception).lower())

        # Mock already-active JVM with mismatched driver memory -> create_h3_spark_session fails safely
        active_bad_jvm = mock.MagicMock()
        active_bad_jvm.conf.get.side_effect = lambda key, default="": {
            "spark.sql.session.timeZone": "UTC",
            "spark.sql.execution.arrow.pyspark.enabled": "false",
            "spark.driver.memory": "512m",
            "spark.sql.shuffle.partitions": "4",
        }.get(key, default)
        active_bad_jvm.sparkContext._jsc.hadoopConfiguration().get.return_value = WINDOWS_HADOOP_FS_IMPL

        with mock.patch("src.h3_spark_aggregation.query_host_available_memory_bytes", return_value=5 * 1024 ** 3), \
             mock.patch("pyspark.sql.SparkSession.getActiveSession", return_value=active_bad_jvm):
            with self.assertRaises(RuntimeError) as ctx_jvm:
                create_h3_spark_session(H3SparkConfig())
            self.assertIn("already-started JVM", str(ctx_jvm.exception))

        # External non-UTC session rejected in run_h3_spark_aggregation before reading data
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            mob_csv = root / "pings.csv"
            mem_csv = root / "memberships.csv"
            mob_csv.write_text("ping_id,device_id,event_timestamp,latitude,longitude,movement_mode\n", encoding="utf-8")
            mem_csv.write_text("ping_id,store_id\n", encoding="utf-8")
            cfg = H3SparkConfig(
                mobility_input_path=str(mob_csv),
                memberships_input_path=str(mem_csv),
                output_dir=str(root / "out"),
            )
            with self.assertRaises(RuntimeError):
                run_h3_spark_aggregation(cfg, spark_session=bad_tz_session, write_csv=False)

    def test_input_and_output_preflight_including_optional_provenance(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            mob_csv = root / "pings_6col.csv"
            mem_csv = root / "memberships.csv"
            out_dir = root / "week4_out"

            # Valid 6-column schema WITHOUT optional data_provenance must pass preflight
            mob_csv.write_text(",".join(REQUIRED_PING_COLUMNS) + "\n", encoding="utf-8")
            mem_csv.write_text("ping_id,store_id\n", encoding="utf-8")

            cfg = H3SparkConfig(
                mobility_input_path=str(mob_csv),
                memberships_input_path=str(mem_csv),
                output_dir=str(out_dir),
                overwrite=False,
            )
            validated = validate_input_files_preflight(cfg)
            self.assertEqual(len(validated["mobility_files"]), 1)
            self.assertEqual(len(validated["membership_files"]), 1)

            # Pre-existing hourly output raises FileExistsError when overwrite=False
            hourly_dir = Path(cfg.get_hourly_output_path())
            hourly_dir.mkdir(parents=True)
            with self.assertRaises(FileExistsError):
                validate_output_destinations_preflight(cfg, write_hourly=True)

            # Explicitly permitting overwrite succeeds
            cfg_overwrite = H3SparkConfig(
                mobility_input_path=str(mob_csv),
                memberships_input_path=str(mem_csv),
                output_dir=str(out_dir),
                overwrite=True,
            )
            self.assertEqual(len(validate_output_destinations_preflight(cfg_overwrite, write_hourly=True)), 1)

            # Missing required column fails preflight
            mob_csv.write_text("ping_id,device_id\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                validate_input_files_preflight(cfg)

    def test_empty_input_normalized_schema_contract_and_writer_sort_order(self):
        # Verify offline via mock DataFrame that empty_valid populates every downstream column
        # required by temporal/H3 stages and write_assignments=True without JVM startup.
        class _FakeCol:
            def cast(self, _dtype):
                return self

        class _FakeDF:
            def __init__(self, cols):
                self.columns = list(cols)
                self.calls = []

            def withColumn(self, name, _expr):
                self.calls.append(name)
                if name not in self.columns:
                    self.columns.append(name)
                return self

        fake_f = mock.MagicMock()
        fake_f.lit.return_value = _FakeCol()
        fake_f.col.return_value = _FakeCol()

        with mock.patch.dict("sys.modules", {"pyspark.sql.functions": fake_f, "pyspark.sql": mock.MagicMock(functions=fake_f)}):
            empty_6col = _FakeDF(REQUIRED_PING_COLUMNS)
            normalized = build_empty_validated_pings_df(empty_6col)
            for req in VALIDATED_PING_REQUIRED_FIELDS:
                self.assertIn(req, normalized.columns)
            # Every non-H3 assignment output field exists after enrichment stages
            self.assertIn("event_timestamp_raw", normalized.columns)
            self.assertIn("data_provenance", normalized.columns)

        # Verify write_spark_csv_output coalesces BEFORE sorting within partitions
        with tempfile.TemporaryDirectory() as tmpdir:
            out_dir = Path(tmpdir) / "sorted_out"
            order_log = []
            mock_df = mock.MagicMock()
            mock_writer = mock.MagicMock()

            def _select(*cols):
                order_log.append(("select", cols))
                return mock_df

            def _coalesce(n):
                order_log.append(("coalesce", n))
                return mock_df

            def _sort(*cols):
                order_log.append(("sortWithinPartitions", cols))
                return mock_df

            mock_df.select.side_effect = _select
            mock_df.coalesce.side_effect = _coalesce
            mock_df.sortWithinPartitions.side_effect = _sort
            mock_df.write.mode.return_value = mock_writer
            mock_writer.option.return_value = mock_writer

            write_spark_csv_output(
                mock_df,
                out_dir,
                selected_columns=H3_HOURLY_OUTPUT_COLUMNS,
                sort_columns=("h3_resolution", "local_date", "hex_id", "hour_of_day"),
                single_partition=True,
                overwrite=False,
            )
            self.assertEqual([op for op, _ in order_log], ["select", "coalesce", "sortWithinPartitions"])


class TestScalarUdfAndParityVerifier(unittest.TestCase):
    """Offline tests for H3 scalar UDFs, Phase 1A.1 timestamp parity, and reference comparator."""

    def test_scalar_h3_udfs_preserve_coordinate_order_and_null_safety(self):
        lat, lon = 12.9760, 77.6320
        c9 = assign_h3_res9_scalar(lat, lon)
        c10 = assign_h3_res10_scalar(lat, lon)

        self.assertTrue(h3.is_valid_cell(c9))
        self.assertTrue(h3.is_valid_cell(c10))
        self.assertEqual(h3.get_resolution(c9), 9)
        self.assertEqual(h3.get_resolution(c10), 10)
        decoded_lat, decoded_lon = h3.cell_to_latlng(c10)
        self.assertAlmostEqual(decoded_lat, lat, places=2)
        self.assertAlmostEqual(decoded_lon, lon, places=2)

        self.assertIsNone(assign_h3_res9_scalar(None, lon))
        self.assertIsNone(assign_h3_res10_scalar(lat, None))
        with self.assertRaises(ValueError):
            assign_h3_res9_scalar(95.0, lon)

    def test_timestamp_scalar_matches_phase1a1_and_handles_malformed_dates(self):
        # Accepted Phase 1A.1 formats (Z, lowercase z, +05:30, +0530) normalize cleanly to UTC
        self.assertEqual(
            parse_utc_timestamp_scalar("2026-11-16T02:30:07.600Z"),
            datetime(2026, 11, 16, 2, 30, 7, 600000, tzinfo=timezone.utc),
        )
        self.assertEqual(
            parse_utc_timestamp_scalar("2026-11-16T02:30:07z"),
            datetime(2026, 11, 16, 2, 30, 7, tzinfo=timezone.utc),
        )
        self.assertEqual(
            parse_utc_timestamp_scalar("2026-11-16T08:00:07+05:30"),
            datetime(2026, 11, 16, 2, 30, 7, tzinfo=timezone.utc),
        )
        self.assertEqual(
            parse_utc_timestamp_scalar("2026-11-16T08:00:07+0530"),
            datetime(2026, 11, 16, 2, 30, 7, tzinfo=timezone.utc),
        )

        # Malformed calendar date, timezone-naive timestamp, blank, None return None safely
        self.assertIsNone(parse_utc_timestamp_scalar("2026-02-30T12:00:00Z"))
        self.assertIsNone(parse_utc_timestamp_scalar("2026-11-16T08:00:00"))
        self.assertIsNone(parse_utc_timestamp_scalar("   "))
        self.assertIsNone(parse_utc_timestamp_scalar(None))

    def test_offset_suffix_helper(self):
        self.assertEqual(resolve_local_offset_iso_suffix("Asia/Kolkata"), "+05:30")
        self.assertEqual(resolve_local_offset_iso_suffix("UTC"), "+00:00")

    def test_reference_parity_comparator_exact_duplicate_and_summary_checks(self):
        pings = [
            {
                "ping_id": "p1",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:07.600Z",
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "stationary_dwell",
            },
            {
                "ping_id": "p2",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:45:00Z",
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "p3",
                "device_id": "d2",
                "event_timestamp": "2026-11-16T19:00:00Z",  # 2026-11-17 00:30 IST
                "latitude": "12.9660",
                "longitude": "77.6540",
                "movement_mode": "vehicular_transit",
            },
        ]
        memberships = [
            {"ping_id": "p1", "store_id": "STORE_A"},
            {"ping_id": "p2", "store_id": "STORE_A"},
            {"ping_id": "p2", "store_id": "STORE_B"},
        ]

        assigned = assign_ping_h3_cells(pings, fail_on_invalid=True)
        enriched = enrich_pings_with_memberships(assigned.assigned_pings, build_membership_lookup(memberships))
        ref_rows = expand_dense_24h_spine(aggregate_h3_hourly_observed(enriched))

        simulated_spark_rows = []
        for r in ref_rows:
            d = r.to_csv_dict()
            d["non_vehicular_share"] = r.non_vehicular_share
            d["stationary_dwell_ratio"] = r.stationary_dwell_ratio
            simulated_spark_rows.append(d)

        parity = compare_hourly_outputs_against_reference(simulated_spark_rows, ref_rows)
        self.assertTrue(parity["reconciled"])
        self.assertEqual(parity["compared_rows"], len(ref_rows))

        # Duplicate key in reference_rows must raise AssertionError
        with self.assertRaises(AssertionError):
            compare_hourly_outputs_against_reference(simulated_spark_rows, list(ref_rows) + [ref_rows[0]])

        # Zero-activity status mismatch -> fails
        bad_status_rows = [dict(r) for r in simulated_spark_rows]
        empty_idx = next(i for i, r in enumerate(bad_status_rows) if int(r["total_pings"]) == 0)
        bad_status_rows[empty_idx]["observed_catchment_status_in_hour"] = CATCHMENT_STATUS_UNSERVED
        with self.assertRaises(AssertionError):
            compare_hourly_outputs_against_reference(bad_status_rows, ref_rows)

        # NULL ratio mismatch -> fails
        bad_null_rows = [dict(r) for r in simulated_spark_rows]
        bad_null_rows[empty_idx]["stationary_dwell_ratio"] = Decimal("0.0000")
        with self.assertRaises(AssertionError):
            compare_hourly_outputs_against_reference(bad_null_rows, ref_rows)

        # Summary verification helper catches ping/catchment count mismatch
        ref_summary = {
            "valid_pings": 3,
            "invalid_pings": 0,
            "ping_catchment_status_counts": {"unserved": 1, "exclusive": 1, "multi_catchment_overlap": 1},
            "resolution_summaries": {
                9: {"active_cells": 2, "active_cell_dates": 2, "hourly_rows": 48, "zero_activity_rows": 46, "total_pings": 3, "stationary_dwell_pings": 1, "pedestrian_pings": 1, "vehicular_pings": 1},
                10: {"active_cells": 2, "active_cell_dates": 2, "hourly_rows": 48, "zero_activity_rows": 46, "total_pings": 3, "stationary_dwell_pings": 1, "pedestrian_pings": 1, "vehicular_pings": 1},
            },
        }
        self.assertTrue(
            compare_summary_against_reference(
                {"valid_count": 3, "invalid_count": 0},
                {"unserved": 1, "exclusive": 1, "multi_catchment_overlap": 1},
                ref_summary["resolution_summaries"],
                ref_summary,
            )["summary_reconciled"]
        )
        with self.assertRaises(AssertionError):
            compare_summary_against_reference(
                {"valid_count": 3, "invalid_count": 0},
                {"unserved": 2, "exclusive": 0, "multi_catchment_overlap": 1},
                ref_summary["resolution_summaries"],
                ref_summary,
            )

    def test_assignment_parity_comparator_all_14_columns_and_edge_cases(self):
        # Reference pings in arbitrary input order, mixing timestamps (lowercase z, +05:30, +0530, .000Z),
        # unserved pings, single-store exclusive, and sorted multi-store overlaps.
        pings = [
            {
                "ping_id": "p_multi_offset",
                "device_id": "d2",
                "event_timestamp": "2026-11-16T08:00:07+05:30",  # -> 2026-11-16T02:30:07Z
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "stationary_dwell",
            },
            {
                "ping_id": "p_unserved_lower_z",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:15:00z",  # -> 2026-11-16T02:15:00Z
                "latitude": "12.9660",
                "longitude": "77.6540",
                "movement_mode": "vehicular_transit",
            },
            {
                "ping_id": "p_excl_compact_offset",
                "device_id": "d3",
                "event_timestamp": "2026-11-16T08:15:00.000+0530",  # -> 2026-11-16T02:45:00Z
                "latitude": "12.9765",
                "longitude": "77.6325",
                "movement_mode": "pedestrian_walking",
                "data_provenance": "custom_src_v2",
            },
        ]
        memberships = [
            {"ping_id": "p_multi_offset", "store_id": "STORE_B"},
            {"ping_id": "p_multi_offset", "store_id": "STORE_A"},
            {"ping_id": "p_excl_compact_offset", "store_id": "STORE_C"},
        ]

        assigned = assign_ping_h3_cells(pings, fail_on_invalid=True)
        ref_enriched = enrich_pings_with_memberships(assigned.assigned_pings, build_membership_lookup(memberships))

        raw_ts_by_id = {p["ping_id"]: p["event_timestamp"] for p in pings}
        spark_csv_rows = []
        for p in ref_enriched:
            spark_csv_rows.append(
                {
                    "ping_id": p.ping_id,
                    "device_id": p.device_id,
                    "event_timestamp_raw": raw_ts_by_id[p.ping_id],
                    "local_date": p.local_date,
                    "hour_of_day": str(p.hour_of_day),
                    "utc_hour_bucket": p.utc_hour_bucket,
                    "ist_hour_bucket": p.ist_hour_bucket,
                    "movement_mode": p.movement_mode,
                    "data_provenance": p.data_provenance,
                    "h3_res9": p.h3_res9,
                    "h3_res10": p.h3_res10,
                    "overlapping_store_count": str(p.overlapping_store_count),
                    # Unserved empty list serializes as "" (also verify None normalization below)
                    "intersecting_store_ids": ",".join(p.intersecting_store_ids),
                    "catchment_status": p.catchment_status,
                }
            )

        # Simulate Spark CSV sorted order (event_timestamp_raw, ping_id), different from Phase 1A.1 order
        shuffled_spark_rows = sorted(
            spark_csv_rows,
            key=lambda r: (r["event_timestamp_raw"], r["ping_id"]),
            reverse=True,
        )
        res = compare_assignments_against_reference(shuffled_spark_rows, ref_enriched)
        self.assertEqual(res, {"assignments_reconciled": True, "compared_assignments": 3})

        # Unserved row with None for intersecting_store_ids normalizes cleanly to ""
        rows_with_none = [dict(r) for r in shuffled_spark_rows]
        unserved_row = next(r for r in rows_with_none if r["ping_id"] == "p_unserved_lower_z")
        unserved_row["intersecting_store_ids"] = None
        self.assertTrue(compare_assignments_against_reference(rows_with_none, ref_enriched)["assignments_reconciled"])

        # Empty input parity works cleanly
        self.assertEqual(
            compare_assignments_against_reference([], []),
            {"assignments_reconciled": True, "compared_assignments": 0},
        )

        # Duplicate ping_id detection (both Spark and reference) and missing/extra keys
        with self.assertRaises(AssertionError):
            compare_assignments_against_reference(shuffled_spark_rows + [shuffled_spark_rows[0]], ref_enriched)
        with self.assertRaises(AssertionError):
            compare_assignments_against_reference(shuffled_spark_rows, list(ref_enriched) + [ref_enriched[0]])
        with self.assertRaises(AssertionError):
            compare_assignments_against_reference(shuffled_spark_rows[:-1], ref_enriched)

        extra_row = dict(shuffled_spark_rows[0], ping_id="p_extra")
        with self.assertRaises(AssertionError):
            compare_assignments_against_reference(shuffled_spark_rows[:-1] + [extra_row], ref_enriched)

        # Intentional field mismatch on EVERY ONE of the 14 columns in H3_ASSIGNMENTS_OUTPUT_COLUMNS
        self.assertEqual(len(H3_ASSIGNMENTS_OUTPUT_COLUMNS), 14)
        multi_idx = next(i for i, r in enumerate(shuffled_spark_rows) if r["ping_id"] == "p_multi_offset")
        mutated_values = {
            "ping_id": "p_mutated",
            "device_id": "d_wrong",
            "event_timestamp_raw": "2026-11-16T02:30:08Z",
            "local_date": "2026-11-17",
            "hour_of_day": "9",
            "utc_hour_bucket": "2026-11-16T03:00:00Z",
            "ist_hour_bucket": "2026-11-16T09:00:00+05:30",
            "movement_mode": "vehicular_transit",
            "data_provenance": "wrong_provenance",
            "h3_res9": "890000000000000",
            "h3_res10": "8a0000000000000",
            "overlapping_store_count": "1",
            "intersecting_store_ids": "STORE_B,STORE_A",  # Unsorted order mismatch caught
            "catchment_status": CATCHMENT_STATUS_EXCLUSIVE,
        }
        self.assertEqual(set(mutated_values.keys()), set(H3_ASSIGNMENTS_OUTPUT_COLUMNS))
        for col_name, bad_val in mutated_values.items():
            bad_rows = [dict(r) for r in shuffled_spark_rows]
            bad_rows[multi_idx][col_name] = bad_val
            with self.subTest(mutated_column=col_name):
                with self.assertRaises(AssertionError):
                    compare_assignments_against_reference(bad_rows, ref_enriched)


class TestLiveSparkParityIntegration(unittest.TestCase):
    """Live Spark/JVM integration tests — skipped unless RUN_SPARK_TESTS=1 is explicitly authorized."""

    @unittest.skipUnless(
        os.environ.get("RUN_SPARK_TESTS") == "1",
        "Skipped Spark/JVM integration test; requires explicit approval via RUN_SPARK_TESTS=1.",
    )
    def test_spark_10k_canonical_parity_with_phase1a1(self):
        repo_root = Path(__file__).resolve().parents[1]
        mobility_path = repo_root / "data" / "raw" / "synthetic_mobility_pings.csv"
        memberships_path = repo_root / "data" / "processed" / "store_catchment_memberships"
        if not mobility_path.is_file() or not memberships_path.exists():
            self.skipTest("Canonical 10K dataset fixtures unavailable locally.")

        with tempfile.TemporaryDirectory() as tmpdir:
            cfg = H3SparkConfig(
                mobility_input_path=str(mobility_path),
                memberships_input_path=str(memberships_path),
                output_dir=tmpdir,
                fail_on_invalid=True,
                overwrite=False,
            )
            res = run_h3_spark_aggregation(
                cfg,
                write_csv=True,
                write_assignments=True,
                verify_against_reference=True,
            )
            self.assertEqual(res["status"], "SUCCESS")
            self.assertTrue(res["parity"]["reconciled"])
            self.assertTrue(res["parity"]["summary_reconciled"])
            self.assertEqual(res["validation"]["valid_count"], 10000)
            self.assertEqual(res["validation"]["invalid_count"], 0)

            # Catchment & movement totals
            self.assertEqual(res["ping_catchment_status_counts"][CATCHMENT_STATUS_UNSERVED], 6044)
            self.assertEqual(res["ping_catchment_status_counts"][CATCHMENT_STATUS_EXCLUSIVE], 3861)
            self.assertEqual(res["ping_catchment_status_counts"][CATCHMENT_STATUS_MULTI], 95)

            res9 = res["resolution_counts"][9]
            res10 = res["resolution_counts"][10]
            self.assertEqual(res9["active_cells"], 101)
            self.assertEqual(res9["active_cell_dates"], 163)
            self.assertEqual(res9["hourly_rows"], 3912)
            self.assertEqual(res9["total_pings"], 10000)
            self.assertEqual(res9["stationary_dwell_pings"], 3928)
            self.assertEqual(res9["pedestrian_pings"], 4289)
            self.assertEqual(res9["vehicular_pings"], 1783)

            self.assertEqual(res10["active_cells"], 602)
            self.assertEqual(res10["active_cell_dates"], 738)
            self.assertEqual(res10["hourly_rows"], 17712)
            self.assertEqual(res10["total_pings"], 10000)
            self.assertEqual(res10["stationary_dwell_pings"], 3928)
            self.assertEqual(res10["pedestrian_pings"], 4289)
            self.assertEqual(res10["vehicular_pings"], 1783)

            # Network movement ratios
            self.assertEqual(
                compute_non_vehicular_share(res10["stationary_dwell_pings"], res10["pedestrian_pings"], res10["total_pings"]),
                Decimal("0.8217"),
            )
            self.assertEqual(
                compute_stationary_dwell_ratio(res10["stationary_dwell_pings"], res10["total_pings"]),
                Decimal("0.3928"),
            )

            # CSV disk read-back verification (hourly activity + ping assignments)
            hourly_csv_dir = Path(res["outputs"]["h3_hourly_activity"])
            hourly_parts = sorted(hourly_csv_dir.glob("part-*.csv"))
            self.assertEqual(len(hourly_parts), 1)
            with open(hourly_parts[0], "r", encoding="utf-8", newline="") as handle:
                reader = csv.DictReader(handle)
                self.assertEqual(tuple(reader.fieldnames or ()), H3_HOURLY_OUTPUT_COLUMNS)
                disk_hourly = list(reader)
            self.assertEqual(len(disk_hourly), 3912 + 17712)
            sort_keys = [(int(r["h3_resolution"]), r["local_date"], r["hex_id"], int(r["hour_of_day"])) for r in disk_hourly]
            self.assertEqual(sort_keys, sorted(sort_keys))
            empty_disk = [r for r in disk_hourly if int(r["total_pings"]) == 0]
            self.assertTrue(
                all(
                    r["non_vehicular_share"] == ""
                    and r["stationary_dwell_ratio"] == ""
                    and r["observed_catchment_status_in_hour"] == CATCHMENT_STATUS_NO_OBSERVATION
                    for r in empty_disk
                )
            )
            disk_parity = compare_hourly_outputs_against_reference(disk_hourly, res["hourly_rows"])
            self.assertTrue(disk_parity["reconciled"])

            assign_csv_dir = Path(res["outputs"]["h3_ping_assignments"])
            assign_parts = sorted(assign_csv_dir.glob("part-*.csv"))
            self.assertEqual(len(assign_parts), 1)
            with open(assign_parts[0], "r", encoding="utf-8", newline="") as handle:
                assign_reader = csv.DictReader(handle)
                self.assertEqual(tuple(assign_reader.fieldnames or ()), H3_ASSIGNMENTS_OUTPUT_COLUMNS)
                disk_assignments = list(assign_reader)
            self.assertEqual(len(disk_assignments), 10000)
            assign_sort_keys = [(r["event_timestamp_raw"], r["ping_id"]) for r in disk_assignments]
            self.assertEqual(assign_sort_keys, sorted(assign_sort_keys))

            ref_assignments_run = run_h3_aggregation(
                H3AggregationConfig(
                    mobility_input_path=str(mobility_path),
                    memberships_input_path=str(memberships_path),
                    fail_on_invalid=True,
                ),
                write_csv=False,
            )
            assign_parity = compare_assignments_against_reference(
                disk_assignments,
                ref_assignments_run["enriched_pings"],
            )
            self.assertTrue(assign_parity["assignments_reconciled"])
            self.assertEqual(assign_parity["compared_assignments"], 10000)

    @unittest.skipUnless(
        os.environ.get("RUN_SPARK_TESTS") == "1",
        "Skipped Spark/JVM integration test; requires explicit approval via RUN_SPARK_TESTS=1.",
    )
    def test_spark_optional_provenance_empty_input_invalid_and_duplicates(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            mem_csv = root / "memberships.csv"
            mem_csv.write_text("ping_id,store_id\np1,STORE_A\n", encoding="utf-8")

            # 1. Six-column CSV without optional data_provenance -> defaults to geopulse_synthetic_v1
            six_col_csv = root / "six_col.csv"
            six_col_csv.write_text(
                "ping_id,device_id,event_timestamp,latitude,longitude,movement_mode\n"
                "p1,d1,2026-11-16T02:30:00z,12.9760,77.6320,stationary_dwell\n",
                encoding="utf-8",
            )
            res_6 = run_h3_spark_aggregation(
                H3SparkConfig(
                    mobility_input_path=str(six_col_csv),
                    memberships_input_path=str(mem_csv),
                    output_dir=str(root / "out_6col"),
                    fail_on_invalid=True,
                ),
                write_csv=True,
                write_assignments=True,
                verify_against_reference=True,
            )
            self.assertEqual(res_6["validation"]["valid_count"], 1)
            assign_file = sorted(Path(res_6["outputs"]["h3_ping_assignments"]).glob("part-*.csv"))[0]
            with open(assign_file, "r", encoding="utf-8", newline="") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(rows[0]["data_provenance"], DATA_PROVENANCE_TAG)

            # 2. Empty header-only CSV with write_assignments=True
            empty_csv = root / "empty.csv"
            empty_csv.write_text("ping_id,device_id,event_timestamp,latitude,longitude,movement_mode\n", encoding="utf-8")
            res_empty = run_h3_spark_aggregation(
                H3SparkConfig(
                    mobility_input_path=str(empty_csv),
                    memberships_input_path=str(mem_csv),
                    output_dir=str(root / "out_empty"),
                    fail_on_invalid=True,
                ),
                write_csv=True,
                write_assignments=True,
            )
            self.assertEqual(res_empty["validation"]["valid_count"], 0)
            self.assertEqual(res_empty["hourly_rows"], [])

            # 3. Invalid coordinates & malformed calendar date under both modes
            bad_csv = root / "bad.csv"
            bad_csv.write_text(
                "ping_id,device_id,event_timestamp,latitude,longitude,movement_mode\n"
                "p1,d1,2026-11-16T02:30:00Z,12.9760,77.6320,stationary_dwell\n"
                "p_bad_lat,d1,2026-11-16T02:31:00Z,95.0,77.6320,pedestrian_walking\n"
                "p_bad_date,d1,2026-02-30T12:00:00Z,12.9760,77.6320,pedestrian_walking\n",
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                run_h3_spark_aggregation(
                    H3SparkConfig(
                        mobility_input_path=str(bad_csv),
                        memberships_input_path=str(mem_csv),
                        output_dir=str(root / "out_bad_fail"),
                        fail_on_invalid=True,
                    ),
                    write_csv=False,
                )
            res_lenient = run_h3_spark_aggregation(
                H3SparkConfig(
                    mobility_input_path=str(bad_csv),
                    memberships_input_path=str(mem_csv),
                    output_dir=str(root / "out_bad_ok"),
                    fail_on_invalid=False,
                ),
                write_csv=False,
            )
            self.assertEqual(res_lenient["validation"], {"input_count": 3, "valid_count": 1, "invalid_count": 2})

            # 4. Duplicate ping_id fails safely in both validation modes
            dup_csv = root / "dup.csv"
            dup_csv.write_text(
                "ping_id,device_id,event_timestamp,latitude,longitude,movement_mode\n"
                "dup1,d1,2026-11-16T02:30:00Z,12.9760,77.6320,stationary_dwell\n"
                "dup1,d1,2026-11-16T02:35:00Z,12.9761,77.6321,pedestrian_walking\n",
                encoding="utf-8",
            )
            for mode_flag in (True, False):
                with self.assertRaises(ValueError):
                    run_h3_spark_aggregation(
                        H3SparkConfig(
                            mobility_input_path=str(dup_csv),
                            memberships_input_path=str(mem_csv),
                            output_dir=str(root / f"out_dup_{mode_flag}"),
                            fail_on_invalid=mode_flag,
                        ),
                        write_csv=False,
                    )


if __name__ == "__main__":
    unittest.main()
