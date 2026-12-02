"""Unit and canonical dataset verification tests for GeoPulse Week 4 Phase 1A / 1A.1 H3 aggregation."""

from __future__ import annotations

import csv
from decimal import Decimal
from pathlib import Path
import tempfile
import unittest

import h3

from src.h3_aggregation import (
    CATCHMENT_STATUS_EXCLUSIVE,
    CATCHMENT_STATUS_MULTI,
    CATCHMENT_STATUS_NO_OBSERVATION,
    CATCHMENT_STATUS_UNSERVED,
    HOURS_IN_DAY,
    H3AggregationConfig,
    aggregate_h3_hourly_observed,
    assign_ping_h3_cells,
    build_membership_lookup,
    compute_non_vehicular_share,
    compute_stationary_dwell_ratio,
    coordinate_to_h3_cell,
    enrich_pings_with_memberships,
    expand_dense_24h_spine,
    load_csv_records,
    run_h3_aggregation,
    write_h3_hourly_csv,
)


class TestH3AssignmentAndValidation(unittest.TestCase):
    """Test H3 cell coordinate ordering, validation, and error handling."""

    def test_coordinate_ordering_maps_to_indiranagar_bengaluru(self):
        # STORE_A coordinates in Indiranagar, Bengaluru: 12.9760 N, 77.6320 E
        lat, lon = 12.9760, 77.6320
        cell9 = coordinate_to_h3_cell(lat, lon, 9)
        cell10 = coordinate_to_h3_cell(lat, lon, 10)

        self.assertTrue(h3.is_valid_cell(cell9))
        self.assertTrue(h3.is_valid_cell(cell10))
        self.assertEqual(h3.get_resolution(cell9), 9)
        self.assertEqual(h3.get_resolution(cell10), 10)

        decoded_lat, decoded_lon = h3.cell_to_latlng(cell10)
        self.assertAlmostEqual(decoded_lat, lat, places=2)
        self.assertAlmostEqual(decoded_lon, lon, places=2)
        self.assertEqual(h3.cell_to_parent(cell10, 9), cell9)

    def test_empty_input_handled_cleanly(self):
        result = assign_ping_h3_cells([])
        self.assertEqual(result.valid_count, 0)
        self.assertEqual(result.invalid_count, 0)
        self.assertEqual(result.assigned_pings, [])
        observed = aggregate_h3_hourly_observed([])
        self.assertEqual(observed, {})
        self.assertEqual(expand_dense_24h_spine(observed), [])

    def test_invalid_coordinates_and_timestamps_handled_explicitly(self):
        bad_records = [
            {
                "ping_id": "p-bad-lat",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00Z",
                "latitude": "95.0",
                "longitude": "77.6320",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "p-bad-lon",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00Z",
                "latitude": "12.9760",
                "longitude": "185.0",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "p-nan",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00Z",
                "latitude": "nan",
                "longitude": "77.6320",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "p-naive-ts",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00",
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "p-valid",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00Z",
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "stationary_dwell",
            },
        ]

        res = assign_ping_h3_cells(bad_records, fail_on_invalid=False)
        self.assertEqual(res.valid_count, 1)
        self.assertEqual(res.invalid_count, 4)
        self.assertEqual([r.ping_id for r in res.invalid_records], ["p-bad-lat", "p-bad-lon", "p-nan", "p-naive-ts"])
        self.assertEqual(res.assigned_pings[0].ping_id, "p-valid")

        with self.assertRaises(ValueError):
            assign_ping_h3_cells(bad_records, fail_on_invalid=True)

    def test_duplicate_ping_id_rejected(self):
        dup_records = [
            {
                "ping_id": "dup-1",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00Z",
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "dup-1",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:35:00Z",
                "latitude": "12.9761",
                "longitude": "77.6321",
                "movement_mode": "pedestrian_walking",
            },
        ]
        with self.assertRaises(ValueError):
            assign_ping_h3_cells(dup_records, fail_on_invalid=True)


class TestMovementRatiosAndCatchmentSemantics(unittest.TestCase):
    """Test explicit movement ratio helpers, rounding, and hourly vs local-date catchment semantics."""

    def test_movement_ratio_rounding_and_zero_denominator(self):
        # Zero denominator -> None (NULL)
        self.assertIsNone(compute_non_vehicular_share(0, 0, 0))
        self.assertIsNone(compute_stationary_dwell_ratio(0, 0))

        # Four-decimal ROUND_HALF_UP verification:
        # 1 / 8 = 0.1250 -> exact; 1 / 6 = 0.166666... -> 0.1667; 5 / 6 = 0.833333... -> 0.8333
        self.assertEqual(compute_stationary_dwell_ratio(1, 6), Decimal("0.1667"))
        self.assertEqual(compute_non_vehicular_share(1, 4, 6), Decimal("0.8333"))
        # Boundary half-up test: 1 / 20000 = 0.00005 -> 0.0001
        self.assertEqual(compute_stationary_dwell_ratio(1, 20000), Decimal("0.0001"))

    def test_multi_hour_catchment_union_and_no_observation_vs_unserved(self):
        # Cell A receives STORE_A in hour 8 IST, STORE_B in hour 9 IST, and no pings in other hours.
        # Cell B receives a genuinely unserved ping (0 memberships) in hour 15 IST.
        pings = [
            {
                "ping_id": "a-h8",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00Z",  # 08:00 IST
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "stationary_dwell",
            },
            {
                "ping_id": "a-h9",
                "device_id": "d2",
                "event_timestamp": "2026-11-16T03:30:00Z",  # 09:00 IST
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "b-h15-unserved",
                "device_id": "d3",
                "event_timestamp": "2026-11-16T09:30:00Z",  # 15:00 IST
                "latitude": "12.9660",
                "longitude": "77.6540",
                "movement_mode": "vehicular_transit",
            },
        ]
        memberships = [
            {"ping_id": "a-h8", "store_id": "STORE_A"},
            {"ping_id": "a-h9", "store_id": "STORE_B"},
        ]

        assigned = assign_ping_h3_cells(pings, fail_on_invalid=True)
        enriched = enrich_pings_with_memberships(assigned.assigned_pings, build_membership_lookup(memberships))
        dense = expand_dense_24h_spine(aggregate_h3_hourly_observed(enriched))

        res10 = [r for r in dense if r.h3_resolution == 10]
        cell_a_hex = enriched[0].h3_res10
        cell_b_hex = enriched[2].h3_res10

        cell_a_rows = [r for r in res10 if r.hex_id == cell_a_hex and r.local_date == "2026-11-16"]
        self.assertEqual(len(cell_a_rows), 24)

        # Hour 8: hourly status is exclusive (STORE_A), local-date status is multi_catchment_overlap (STORE_A, STORE_B)
        h8 = next(r for r in cell_a_rows if r.hour_of_day == 8)
        self.assertEqual(h8.observed_overlapping_store_count_in_hour, 1)
        self.assertEqual(h8.observed_intersecting_store_ids_in_hour, ("STORE_A",))
        self.assertEqual(h8.observed_catchment_status_in_hour, CATCHMENT_STATUS_EXCLUSIVE)
        self.assertEqual(h8.observed_overlapping_store_count_in_local_date, 2)
        self.assertEqual(h8.observed_intersecting_store_ids_in_local_date, ("STORE_A", "STORE_B"))
        self.assertEqual(h8.observed_catchment_status_in_local_date, CATCHMENT_STATUS_MULTI)

        # Hour 9: hourly status is exclusive (STORE_B), local-date status remains multi_catchment_overlap
        h9 = next(r for r in cell_a_rows if r.hour_of_day == 9)
        self.assertEqual(h9.observed_intersecting_store_ids_in_hour, ("STORE_B",))
        self.assertEqual(h9.observed_catchment_status_in_hour, CATCHMENT_STATUS_EXCLUSIVE)
        self.assertEqual(h9.observed_catchment_status_in_local_date, CATCHMENT_STATUS_MULTI)

        # Hour 7 (zero activity) of Cell A: hourly status must be no_observation (never unserved),
        # while local-date fields remain consistent across all 24 rows.
        h7 = next(r for r in cell_a_rows if r.hour_of_day == 7)
        self.assertEqual(h7.total_pings, 0)
        self.assertEqual(h7.observed_overlapping_store_count_in_hour, 0)
        self.assertEqual(h7.observed_intersecting_store_ids_in_hour, ())
        self.assertEqual(h7.observed_catchment_status_in_hour, CATCHMENT_STATUS_NO_OBSERVATION)
        self.assertNotEqual(h7.observed_catchment_status_in_hour, CATCHMENT_STATUS_UNSERVED)

        for row in cell_a_rows:
            self.assertEqual(row.observed_overlapping_store_count_in_local_date, 2)
            self.assertEqual(row.observed_intersecting_store_ids_in_local_date, ("STORE_A", "STORE_B"))
            self.assertEqual(row.observed_catchment_status_in_local_date, CATCHMENT_STATUS_MULTI)

        # Cell B has genuinely unserved ping at hour 15, and no_observation on all other 23 hours
        cell_b_rows = [r for r in res10 if r.hex_id == cell_b_hex and r.local_date == "2026-11-16"]
        self.assertEqual(len(cell_b_rows), 24)
        h15_b = next(r for r in cell_b_rows if r.hour_of_day == 15)
        h7_b = next(r for r in cell_b_rows if r.hour_of_day == 7)
        self.assertEqual(h15_b.observed_catchment_status_in_hour, CATCHMENT_STATUS_UNSERVED)
        self.assertEqual(h7_b.observed_catchment_status_in_hour, CATCHMENT_STATUS_NO_OBSERVATION)
        for row in cell_b_rows:
            self.assertEqual(row.observed_overlapping_store_count_in_local_date, 0)
            self.assertEqual(row.observed_intersecting_store_ids_in_local_date, ())
            self.assertEqual(row.observed_catchment_status_in_local_date, CATCHMENT_STATUS_UNSERVED)


class TestH3AggregationAndTemporalSpine(unittest.TestCase):
    """Test movement partitioning, IST date split, CSV export, and canonical 10K reconciliation."""

    def test_synthetic_fixture_invariants_and_zero_hour_handling(self):
        pings = [
            {
                "ping_id": "p1",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:07.600Z",  # 2026-11-16 08:00:07 IST
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "stationary_dwell",
            },
            {
                "ping_id": "p2",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:45:00Z",  # 2026-11-16 08:15:00 IST
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "pedestrian_walking",
            },
            {
                "ping_id": "p3",
                "device_id": "d2",
                "event_timestamp": "2026-11-16T02:50:00Z",  # 2026-11-16 08:20:00 IST
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "vehicular_transit",
            },
            {
                "ping_id": "p4",
                "device_id": "d3",
                "event_timestamp": "2026-11-16T19:00:00Z",  # 2026-11-17 00:30:00 IST
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "vehicular_transit",
            },
            {
                "ping_id": "p5",
                "device_id": "d4",
                "event_timestamp": "2026-11-16T09:30:00Z",  # 2026-11-16 15:00:00 IST
                "latitude": "12.9660",
                "longitude": "77.6540",
                "movement_mode": "pedestrian_walking",
            },
        ]
        memberships = [
            {"ping_id": "p1", "store_id": "STORE_A"},
            {"ping_id": "p2", "store_id": "STORE_A"},
            {"ping_id": "p2", "store_id": "STORE_B"},
        ]

        assigned = assign_ping_h3_cells(pings, fail_on_invalid=True)
        enriched = enrich_pings_with_memberships(assigned.assigned_pings, build_membership_lookup(memberships))
        dense = expand_dense_24h_spine(aggregate_h3_hourly_observed(enriched))

        res10_rows = [r for r in dense if r.h3_resolution == 10]
        res9_rows = [r for r in dense if r.h3_resolution == 9]
        self.assertEqual(len(res10_rows), 72)
        self.assertEqual(len(res9_rows), 72)
        self.assertEqual(sum(r.total_pings for r in res10_rows), 5)
        self.assertEqual(sum(r.total_pings for r in res9_rows), 5)

        cell1_hex10 = enriched[0].h3_res10
        nov16_rows = [r for r in res10_rows if r.hex_id == cell1_hex10 and r.local_date == "2026-11-16"]
        nov17_rows = [r for r in res10_rows if r.hex_id == cell1_hex10 and r.local_date == "2026-11-17"]
        self.assertEqual([r.hour_of_day for r in nov16_rows], list(HOURS_IN_DAY))
        self.assertEqual([r.hour_of_day for r in nov17_rows], list(HOURS_IN_DAY))

        h8 = next(r for r in nov16_rows if r.hour_of_day == 8)
        self.assertFalse(hasattr(h8, "stickiness_ratio"))
        self.assertEqual(h8.utc_hour_bucket, "2026-11-16T02:30:00Z")
        self.assertEqual(h8.ist_hour_bucket, "2026-11-16T08:00:00+05:30")
        self.assertEqual(h8.total_pings, 3)
        self.assertEqual(h8.distinct_devices, 2)
        self.assertEqual(h8.stationary_dwell_pings, 1)
        self.assertEqual(h8.pedestrian_pings, 1)
        self.assertEqual(h8.vehicular_pings, 1)
        self.assertEqual(h8.non_vehicular_share, Decimal("0.6667"))
        self.assertEqual(h8.stationary_dwell_ratio, Decimal("0.3333"))
        self.assertEqual(h8.observed_overlapping_store_count_in_hour, 2)
        self.assertEqual(h8.observed_intersecting_store_ids_in_hour, ("STORE_A", "STORE_B"))
        self.assertEqual(h8.observed_catchment_status_in_hour, CATCHMENT_STATUS_MULTI)

        # Hour 0 IST on 2026-11-17 -> 1 vehicular ping, both movement ratios are 0.0000
        h0_nov17 = next(r for r in nov17_rows if r.hour_of_day == 0)
        self.assertEqual(h0_nov17.utc_hour_bucket, "2026-11-16T18:30:00Z")
        self.assertEqual(h0_nov17.ist_hour_bucket, "2026-11-17T00:00:00+05:30")
        self.assertEqual(h0_nov17.non_vehicular_share, Decimal("0.0000"))
        self.assertEqual(h0_nov17.stationary_dwell_ratio, Decimal("0.0000"))
        self.assertEqual(h0_nov17.observed_catchment_status_in_local_date, CATCHMENT_STATUS_UNSERVED)

        # Empty hours 7 and 16: zero counts, NULL movement ratios, no_observation hourly status
        for empty_hr in (7, 16):
            row = next(r for r in nov16_rows if r.hour_of_day == empty_hr)
            self.assertEqual(row.total_pings, 0)
            self.assertEqual(row.distinct_devices, 0)
            self.assertIsNone(row.non_vehicular_share)
            self.assertIsNone(row.stationary_dwell_ratio)
            self.assertEqual(row.observed_overlapping_store_count_in_hour, 0)
            self.assertEqual(row.observed_intersecting_store_ids_in_hour, ())
            self.assertEqual(row.observed_catchment_status_in_hour, CATCHMENT_STATUS_NO_OBSERVATION)
            self.assertEqual(row.observed_catchment_status_in_local_date, CATCHMENT_STATUS_MULTI)

    def test_csv_writer_schema_and_overwrite_guard(self):
        pings = [
            {
                "ping_id": "w1",
                "device_id": "d1",
                "event_timestamp": "2026-11-16T02:30:00Z",
                "latitude": "12.9760",
                "longitude": "77.6320",
                "movement_mode": "stationary_dwell",
            }
        ]
        assigned = assign_ping_h3_cells(pings, fail_on_invalid=True)
        enriched = enrich_pings_with_memberships(assigned.assigned_pings, build_membership_lookup([{"ping_id": "w1", "store_id": "STORE_A"}]))
        dense = expand_dense_24h_spine(aggregate_h3_hourly_observed(enriched))
        with tempfile.TemporaryDirectory() as tmpdir:
            out_file = Path(tmpdir) / "h3_hourly_activity.csv"
            row = next(r for r in dense if r.h3_resolution == 10 and r.hour_of_day == 8 and r.total_pings == 1)
            empty_row = next(r for r in dense if r.h3_resolution == 10 and r.hour_of_day == 7 and r.local_date == "2026-11-16")
            write_h3_hourly_csv([row, empty_row], out_file, overwrite=False)
            self.assertTrue(out_file.exists())
            with open(out_file, "r", encoding="utf-8") as handle:
                reader = csv.DictReader(handle)
                self.assertNotIn("stickiness_ratio", reader.fieldnames or [])
                exported = list(reader)
            self.assertEqual(len(exported), 2)
            self.assertEqual(exported[0]["non_vehicular_share"], "1.0000")
            self.assertEqual(exported[0]["stationary_dwell_ratio"], "1.0000")
            self.assertEqual(exported[0]["observed_intersecting_store_ids_in_hour"], "STORE_A")
            self.assertEqual(exported[0]["observed_catchment_status_in_hour"], CATCHMENT_STATUS_EXCLUSIVE)
            self.assertEqual(exported[0]["observed_catchment_status_in_local_date"], CATCHMENT_STATUS_EXCLUSIVE)
            self.assertEqual(exported[1]["total_pings"], "0")
            self.assertEqual(exported[1]["non_vehicular_share"], "")
            self.assertEqual(exported[1]["stationary_dwell_ratio"], "")
            self.assertEqual(exported[1]["observed_catchment_status_in_hour"], CATCHMENT_STATUS_NO_OBSERVATION)
            self.assertEqual(exported[1]["observed_catchment_status_in_local_date"], CATCHMENT_STATUS_EXCLUSIVE)
            with self.assertRaises(FileExistsError):
                write_h3_hourly_csv([row], out_file, overwrite=False)
            write_h3_hourly_csv([row], out_file, overwrite=True)

    def test_canonical_10k_dataset_end_to_end_reconciliation(self):
        repo_root = Path(__file__).resolve().parents[1]
        mobility_path = repo_root / "data" / "raw" / "synthetic_mobility_pings.csv"
        memberships_path = repo_root / "data" / "processed" / "store_catchment_memberships"
        if not mobility_path.exists() or not memberships_path.exists():
            self.skipTest("Canonical dataset CSV fixtures not present locally.")

        raw_memberships = load_csv_records(memberships_path)
        self.assertEqual(len(raw_memberships), 4051)
        membership_lookup = build_membership_lookup(raw_memberships)
        self.assertEqual(len(membership_lookup), 3956)

        cfg = H3AggregationConfig(
            mobility_input_path=str(mobility_path),
            memberships_input_path=str(memberships_path),
            fail_on_invalid=True,
        )
        res = run_h3_aggregation(cfg, write_csv=False)
        summary = res["summary"]
        hourly_rows = res["hourly_rows"]
        enriched_pings = res["enriched_pings"]

        self.assertEqual(summary["valid_pings"], 10000)
        self.assertEqual(summary["invalid_pings"], 0)
        self.assertEqual(summary["local_dates"], ["2026-11-16", "2026-11-17"])

        status_counts = summary["ping_catchment_status_counts"]
        self.assertEqual(status_counts[CATCHMENT_STATUS_UNSERVED], 6044)
        self.assertEqual(status_counts[CATCHMENT_STATUS_EXCLUSIVE], 3861)
        self.assertEqual(status_counts[CATCHMENT_STATUS_MULTI], 95)
        self.assertEqual(sum(status_counts.values()), 10000)

        for resolution in (9, 10):
            stats = summary["resolution_summaries"][resolution]
            self.assertEqual(stats["total_pings"], 10000)
            self.assertEqual(
                stats["stationary_dwell_pings"] + stats["pedestrian_pings"] + stats["vehicular_pings"],
                10000,
            )
            self.assertEqual(stats["hourly_rows"], stats["active_cell_dates"] * 24)

            subset = [r for r in hourly_rows if r.h3_resolution == resolution]
            by_cell_date = {}
            for r in subset:
                by_cell_date.setdefault((r.hex_id, r.local_date), []).append(r)

            for _, rows_for_date in by_cell_date.items():
                self.assertEqual(len(rows_for_date), 24)
                local_date_signatures = {
                    (
                        r.observed_overlapping_store_count_in_local_date,
                        r.observed_intersecting_store_ids_in_local_date,
                        r.observed_catchment_status_in_local_date,
                    )
                    for r in rows_for_date
                }
                self.assertEqual(len(local_date_signatures), 1)

            for r in subset:
                self.assertEqual(r.stationary_dwell_pings + r.pedestrian_pings + r.vehicular_pings, r.total_pings)
                if r.total_pings == 0:
                    self.assertIsNone(r.non_vehicular_share)
                    self.assertIsNone(r.stationary_dwell_ratio)
                    self.assertEqual(r.observed_catchment_status_in_hour, CATCHMENT_STATUS_NO_OBSERVATION)
                    self.assertNotEqual(r.observed_catchment_status_in_hour, CATCHMENT_STATUS_UNSERVED)
                    self.assertEqual(r.observed_overlapping_store_count_in_hour, 0)
                    self.assertEqual(r.observed_intersecting_store_ids_in_hour, ())
                else:
                    self.assertIsNotNone(r.non_vehicular_share)
                    self.assertIsNotNone(r.stationary_dwell_ratio)
                    self.assertNotEqual(r.observed_catchment_status_in_hour, CATCHMENT_STATUS_NO_OBSERVATION)

            for hr in (7, 16):
                hr_rows = [r for r in subset if r.hour_of_day == hr]
                self.assertEqual(len(hr_rows), len(by_cell_date))
                self.assertTrue(
                    all(
                        r.total_pings == 0
                        and r.non_vehicular_share is None
                        and r.stationary_dwell_ratio is None
                        and r.observed_catchment_status_in_hour == CATCHMENT_STATUS_NO_OBSERVATION
                        for r in hr_rows
                    )
                )

        for p in enriched_pings:
            self.assertTrue(h3.is_valid_cell(p.h3_res9))
            self.assertTrue(h3.is_valid_cell(p.h3_res10))
            self.assertEqual(h3.get_resolution(p.h3_res9), 9)
            self.assertEqual(h3.get_resolution(p.h3_res10), 10)
            self.assertEqual(h3.latlng_to_cell(p.latitude, p.longitude, 9), p.h3_res9)
            self.assertEqual(h3.latlng_to_cell(p.latitude, p.longitude, 10), p.h3_res10)
            self.assertLessEqual(h3.grid_distance(h3.cell_to_parent(p.h3_res10, 9), p.h3_res9), 1)


if __name__ == "__main__":
    unittest.main()
