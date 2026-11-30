"""Unit and integration test suite for GeoPulse FastAPI backend.

Tests mock data access, API endpoint responses, schema validation, parameter filtering, and error handling.
Directly tests endpoint functions and OpenAPI schema resolution for deterministic execution.
"""

import unittest
from backend.app.main import app, health_check
from backend.app.data_access import (
    MockDataAccessLayer,
    SnowflakeDataAccessLayer,
    DatabaseConnectionError,
    get_data_access_layer,
)
from backend.app.api.endpoints import (
    get_stores,
    get_cannibalization_kpis,
    get_store_cannibalization,
    get_pairwise_overlap,
    get_cross_catchment_transitions,
    get_hourly_activity,
    get_kepler_datasets,
    get_kepler_config,
)


class TestGeoPulseAPI(unittest.TestCase):
    """Test suite for GeoPulse REST API endpoints and data access."""

    @classmethod
    def setUpClass(cls):
        cls.dal = MockDataAccessLayer()

    def test_health_endpoint(self):
        """Verify health check response structure and status code."""
        res = health_check()
        self.assertEqual(res.status, "healthy")
        self.assertEqual(res.service, "geopulse-mobility-api")
        self.assertEqual(res.version, "1.0.0")
        self.assertEqual(res.data_source_mode, "mock")
        self.assertIsNotNone(res.timestamp)

    def test_openapi_schema_generation(self):
        """Verify FastAPI generates a valid OpenAPI schema with all routes."""
        schema = app.openapi()
        self.assertEqual(schema["info"]["title"], "GeoPulse Hyper-Local Mobility Analytics API")
        paths = schema["paths"]
        expected_routes = [
            "/api/health",
            "/api/stores",
            "/api/kpis/cannibalization",
            "/api/analytics/store-cannibalization",
            "/api/analytics/pairwise-overlap",
            "/api/analytics/cross-catchment-transitions",
            "/api/analytics/hourly-activity",
            "/api/kepler/datasets",
            "/api/kepler/config",
        ]
        for r in expected_routes:
            self.assertIn(r, paths, f"Route {r} must be documented in OpenAPI schema")

    def test_get_stores_endpoint(self):
        """Verify candidate store retrieval and geometry attributes."""
        stores = get_stores(self.dal)
        self.assertEqual(len(stores), 4)
        store_ids = {s.store_id for s in stores}
        self.assertEqual(store_ids, {"STORE_A", "STORE_B", "STORE_C", "STORE_D"})
        for s in stores:
            self.assertEqual(s.catchment_radius_m, 500.0)
            self.assertTrue(77.6 <= s.longitude <= 77.7)
            self.assertTrue(12.9 <= s.latitude <= 13.0)
            self.assertTrue(s.geometry_wkt.startswith("POLYGON"))

    def test_get_cannibalization_kpis(self):
        """Verify network-wide cannibalization KPI calculation matches accepted figures."""
        kpi = get_cannibalization_kpis(self.dal)
        self.assertEqual(kpi.study_area_id, "GEOPULSE_STUDY_AREA")
        self.assertEqual(kpi.total_monitored_stores, 4)
        self.assertEqual(kpi.total_membership_pings, 4051)
        self.assertEqual(kpi.distinct_devices_observed_in_any_store, 350)
        self.assertEqual(kpi.distinct_devices_visiting_single_store, 216)
        self.assertEqual(kpi.distinct_devices_visiting_2_or_more_stores, 134)
        self.assertAlmostEqual(kpi.multi_store_device_percentage, 38.29, places=2)
        self.assertAlmostEqual(kpi.single_store_device_percentage, 61.71, places=2)
        self.assertEqual(
            kpi.distinct_devices_visiting_single_store + kpi.distinct_devices_visiting_2_or_more_stores,
            kpi.distinct_devices_observed_in_any_store,
        )

    def test_get_store_cannibalization_all_and_filtered(self):
        """Verify store-level cannibalization data and store_id filter."""
        # Unfiltered
        data = get_store_cannibalization(store_id=None, dal=self.dal)
        self.assertEqual(len(data), 4)

        store_map = {s.store_id: s for s in data}
        self.assertEqual(store_map["STORE_A"].distinct_devices_store, 146)
        self.assertEqual(store_map["STORE_A"].exclusive_devices_store, 81)
        self.assertEqual(store_map["STORE_A"].multi_store_devices_store, 65)
        self.assertAlmostEqual(store_map["STORE_A"].store_multi_visit_percentage, 44.52, places=2)

        self.assertEqual(store_map["STORE_B"].distinct_devices_store, 146)
        self.assertEqual(store_map["STORE_B"].exclusive_devices_store, 37)
        self.assertEqual(store_map["STORE_B"].multi_store_devices_store, 109)
        self.assertAlmostEqual(store_map["STORE_B"].store_multi_visit_percentage, 74.66, places=2)

        # Filtered
        f_data = get_store_cannibalization(store_id="STORE_A", dal=self.dal)
        self.assertEqual(len(f_data), 1)
        self.assertEqual(f_data[0].store_id, "STORE_A")

    def test_get_pairwise_overlap_all_and_filtered(self):
        """Verify pairwise competition metrics (GOR, DJI, DOC, PCTR)."""
        pairs = get_pairwise_overlap(store_id=None, dal=self.dal)
        self.assertEqual(len(pairs), 6)

        ab_pair = next(p for p in pairs if p.store_id_a == "STORE_A" and p.store_id_b == "STORE_B")
        self.assertAlmostEqual(ab_pair.lens_intersection_area_m2, 29518.22, places=2)
        self.assertAlmostEqual(ab_pair.geometric_overlap_ratio, 0.0193, places=4)
        self.assertEqual(ab_pair.shared_unique_devices, 53)
        self.assertEqual(ab_pair.total_shared_lens_pings, 95)
        self.assertAlmostEqual(ab_pair.device_jaccard_index, 0.2218, places=4)
        self.assertAlmostEqual(ab_pair.overlap_coefficient, 0.3630, places=4)

        # Filtered
        filt = get_pairwise_overlap(store_id="STORE_A", dal=self.dal)
        self.assertEqual(len(filt), 3)

    def test_get_cross_catchment_transitions(self):
        """Verify cross-catchment directional mobility transitions."""
        trans = get_cross_catchment_transitions(dal=self.dal)
        self.assertEqual(len(trans), 12)

        # Directional filter
        ab_list = get_cross_catchment_transitions(
            origin_store_id="STORE_A", destination_store_id="STORE_B", dal=self.dal
        )
        self.assertEqual(len(ab_list), 1)
        self.assertEqual(ab_list[0].total_transitions, 23)

    def test_get_hourly_activity(self):
        """Verify diurnal footfall hourly aggregations."""
        data = get_hourly_activity(dal=self.dal)
        self.assertEqual(len(data), 81)

        # Filtered by store
        resp_a = get_hourly_activity(store_id="STORE_A", dal=self.dal)
        self.assertGreater(len(resp_a), 0)

    def test_get_kepler_datasets(self):
        """Verify Kepler.gl formatted GeoJSON layer payload."""
        layers = get_kepler_datasets(dal=self.dal)
        self.assertIn("stores", layers)
        self.assertIn("catchments", layers)
        self.assertIn("transitions", layers)
        self.assertEqual(len(layers["stores"]["features"]), 4)
        self.assertEqual(len(layers["catchments"]["features"]), 4)
        self.assertGreater(len(layers["transitions"]["features"]), 0)

    def test_get_kepler_config(self):
        """Verify Kepler.gl map viewport and styling configuration."""
        cfg = get_kepler_config()
        self.assertIn("version", cfg)
        map_state = cfg["config"]["mapState"]
        self.assertAlmostEqual(map_state["latitude"], 12.980, places=2)
        self.assertAlmostEqual(map_state["longitude"], 77.640, places=2)

    def test_snowflake_dal_requires_authorization(self):
        """Verify SnowflakeDataAccessLayer enforces safety and refuses unauthorized live queries."""
        s_dal = SnowflakeDataAccessLayer()
        with self.assertRaises(DatabaseConnectionError):
            s_dal.get_stores()
        with self.assertRaises(DatabaseConnectionError):
            s_dal.get_cannibalization_kpis()


if __name__ == "__main__":
    unittest.main()
