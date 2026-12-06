"""Tests for Week 4 H3 hourly backend data access and API endpoint."""

from __future__ import annotations

import csv
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

from backend.app.api.endpoints import get_h3_hourly_activity
from backend.app.data_access import MockDataAccessLayer, SnowflakeDataAccessLayer
from backend.app.main import app


class TestH3HourlyAPI(unittest.TestCase):
    """Verify Week 4 H3 hourly API contracts, filters, CSV ingestion, and error handling."""

    @classmethod
    def setUpClass(cls):
        cls.dal = MockDataAccessLayer()

    def test_openapi_documents_h3_hourly_route(self):
        schema = app.openapi()
        self.assertIn("/api/analytics/h3-hourly", schema["paths"])

    def test_canonical_h3_hourly_dense_counts_and_semantics(self):
        res = get_h3_hourly_activity(dal=self.dal)
        self.assertEqual(res.data_provenance, "geopulse_synthetic_v1")
        self.assertEqual(res.timezone, "Asia/Kolkata")
        self.assertEqual(res.available_resolutions, [9, 10])
        self.assertEqual(res.available_dates, ["2026-11-16", "2026-11-17"])
        self.assertEqual(res.total_rows, 3912 + 17712)
        self.assertEqual(res.observed_rows, 4117)
        self.assertEqual(res.empty_observation_rows, 21624 - 4117)

        res9 = get_h3_hourly_activity(h3_resolution=9, dal=self.dal)
        self.assertEqual(res9.total_rows, 3912)
        self.assertEqual(sum(r.total_pings for r in res9.rows), 10000)

        res10 = get_h3_hourly_activity(h3_resolution=10, dal=self.dal)
        self.assertEqual(res10.total_rows, 17712)
        self.assertEqual(sum(r.total_pings for r in res10.rows), 10000)

        # Verify empty observation rows keep NULL ratios and 'no_observation' status
        nov16_h16 = get_h3_hourly_activity(
            h3_resolution=9, local_date="2026-11-16", hour_of_day=16, dal=self.dal
        )
        self.assertEqual(nov16_h16.observed_rows, 0)
        self.assertEqual(nov16_h16.empty_observation_rows, nov16_h16.total_rows)
        for row in nov16_h16.rows:
            self.assertEqual(row.total_pings, 0)
            self.assertIsNone(row.non_vehicular_share)
            self.assertIsNone(row.stationary_dwell_ratio)
            self.assertEqual(row.observed_catchment_status_in_hour, "no_observation")

        # Verify observed_only returns active unserved/exclusive/multi cells without no_observation
        obs_h9 = get_h3_hourly_activity(
            h3_resolution=9, local_date="2026-11-16", hour_of_day=9, observed_only=True, dal=self.dal
        )
        self.assertGreater(obs_h9.total_rows, 0)
        statuses = {r.observed_catchment_status_in_hour for r in obs_h9.rows}
        self.assertNotIn("no_observation", statuses)
        self.assertIn("unserved", statuses)

    def test_invalid_resolution_raises_400_and_snowflake_raises_404(self):
        with self.assertRaises(HTTPException) as ctx:
            get_h3_hourly_activity(h3_resolution=8, dal=self.dal)
        self.assertEqual(ctx.exception.status_code, 400)

        sf_dal = SnowflakeDataAccessLayer()
        with self.assertRaises(HTTPException) as ctx_sf:
            get_h3_hourly_activity(dal=sf_dal)
        self.assertEqual(ctx_sf.exception.status_code, 404)

    def test_prefers_generated_week4_spark_csv_when_present(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            (root / "data" / "reference").mkdir(parents=True)
            (root / "data" / "reference" / "synthetic_store_locations.csv").write_text(
                "store_id,store_name,longitude,latitude,location_type,data_provenance\n",
                encoding="utf-8",
            )
            spark_dir = root / "data" / "processed" / "week4_h3_spark" / "h3_hourly_activity"
            spark_dir.mkdir(parents=True)
            with open(spark_dir / "part-00000.csv", "w", encoding="utf-8", newline="") as handle:
                writer = csv.DictWriter(
                    handle,
                    fieldnames=[
                        "h3_resolution",
                        "hex_id",
                        "local_date",
                        "hour_of_day",
                        "utc_hour_bucket",
                        "ist_hour_bucket",
                        "total_pings",
                        "distinct_devices",
                        "stationary_dwell_pings",
                        "pedestrian_pings",
                        "vehicular_pings",
                        "non_vehicular_share",
                        "stationary_dwell_ratio",
                        "observed_overlapping_store_count_in_hour",
                        "observed_intersecting_store_ids_in_hour",
                        "observed_catchment_status_in_hour",
                        "observed_overlapping_store_count_in_local_date",
                        "observed_intersecting_store_ids_in_local_date",
                        "observed_catchment_status_in_local_date",
                    ],
                )
                writer.writeheader()
                writer.writerow({
                    "h3_resolution": "9",
                    "hex_id": "8961892e367ffff",
                    "local_date": "2026-11-16",
                    "hour_of_day": "8",
                    "utc_hour_bucket": "2026-11-16T02:30:00Z",
                    "ist_hour_bucket": "2026-11-16T08:00:00+05:30",
                    "total_pings": "4",
                    "distinct_devices": "2",
                    "stationary_dwell_pings": "1",
                    "pedestrian_pings": "2",
                    "vehicular_pings": "1",
                    "non_vehicular_share": "0.7500",
                    "stationary_dwell_ratio": "0.2500",
                    "observed_overlapping_store_count_in_hour": "0",
                    "observed_intersecting_store_ids_in_hour": "",
                    "observed_catchment_status_in_hour": "unserved",
                    "observed_overlapping_store_count_in_local_date": "0",
                    "observed_intersecting_store_ids_in_local_date": "",
                    "observed_catchment_status_in_local_date": "unserved",
                })
                writer.writerow({
                    "h3_resolution": "9",
                    "hex_id": "8961892e367ffff",
                    "local_date": "2026-11-16",
                    "hour_of_day": "0",
                    "utc_hour_bucket": "2026-11-15T18:30:00Z",
                    "ist_hour_bucket": "2026-11-16T00:00:00+05:30",
                    "total_pings": "0",
                    "distinct_devices": "0",
                    "stationary_dwell_pings": "0",
                    "pedestrian_pings": "0",
                    "vehicular_pings": "0",
                    "non_vehicular_share": "",
                    "stationary_dwell_ratio": "",
                    "observed_overlapping_store_count_in_hour": "0",
                    "observed_intersecting_store_ids_in_hour": "",
                    "observed_catchment_status_in_hour": "no_observation",
                    "observed_overlapping_store_count_in_local_date": "0",
                    "observed_intersecting_store_ids_in_local_date": "",
                    "observed_catchment_status_in_local_date": "unserved",
                })

            local_dal = MockDataAccessLayer(repo_root=root)
            res = local_dal.get_h3_hourly_activity()
            self.assertEqual(res.source_layer, "week4_h3_spark_csv")
            self.assertEqual(res.total_rows, 2)
            self.assertEqual(res.observed_rows, 1)
            self.assertEqual(res.empty_observation_rows, 1)
            zero_row = next(r for r in res.rows if r.hour_of_day == 0)
            self.assertIsNone(zero_row.non_vehicular_share)
            self.assertEqual(zero_row.observed_catchment_status_in_hour, "no_observation")


if __name__ == "__main__":
    unittest.main()
