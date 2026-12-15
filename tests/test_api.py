"""Unit and integration test suite for GeoPulse FastAPI backend.

Tests mock data access, API endpoint responses, schema validation, parameter filtering, and error handling.
Directly tests endpoint functions and OpenAPI schema resolution for deterministic execution.
"""

import os
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch
from src.config import resolve_processed_part_csv
from backend.app.config import Settings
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
        resolve_processed_part_csv(
            Path("data/processed/store_catchments"),
            artifact_label="store_catchments CSV",
        )
        resolve_processed_part_csv(
            Path("data/processed/week2_retail_analytics/hourly_store_activity"),
            artifact_label="hourly_store_activity CSV",
        )
        cls.dal = MockDataAccessLayer()

    def test_health_endpoint(self):
        """Verify health check response structure in explicitly isolated mock mode."""
        from backend.app.config import settings as app_settings
        from backend.app.data_access import close_data_access_connections

        try:
            with patch.object(app_settings, "DATA_SOURCE_MODE", "mock"):
                close_data_access_connections()
                res = health_check()
            self.assertEqual(res.status, "healthy")
            self.assertEqual(res.service, "geopulse-mobility-api")
            self.assertEqual(res.version, "1.0.0")
            self.assertEqual(res.data_source_mode, "mock")
            self.assertEqual(res.connection_status, "mock")
            self.assertFalse(res.snowflake_connected)
            self.assertIsNotNone(res.timestamp)
        finally:
            close_data_access_connections()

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
        self.assertEqual(kpi.observation_window_start_ist, "2026-11-16 08:00:07.600")
        self.assertEqual(kpi.observation_window_end_ist, "2026-11-17 06:52:00.701")
        self.assertEqual(kpi.observation_timezone, "Asia/Kolkata")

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
        self.assertEqual(ab_pair.shared_unique_devices, 56)
        self.assertEqual(ab_pair.total_shared_lens_pings, 60)
        self.assertAlmostEqual(ab_pair.mean_hourly_shared_devices, 4.33, places=2)
        self.assertEqual(ab_pair.peak_hourly_shared_devices, 9)
        self.assertAlmostEqual(ab_pair.device_jaccard_index, 0.2373, places=4)
        self.assertAlmostEqual(ab_pair.overlap_coefficient, 0.3836, places=4)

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
        self.assertAlmostEqual(ab_list[0].median_transit_minutes, 0.82, places=2)
        self.assertAlmostEqual(ab_list[0].mean_transit_speed_mps, 7.48, places=2)
        self.assertFalse(hasattr(ab_list[0], "mean_duration_minutes"))

        # Duration filter uses median_transit_minutes
        fast = get_cross_catchment_transitions(max_duration_minutes=1.0, dal=self.dal)
        self.assertTrue(all(t.median_transit_minutes <= 1.0 for t in fast))

    def test_get_hourly_activity(self):
        """Verify diurnal footfall hourly aggregations and IST daypart derivation."""
        data = get_hourly_activity(dal=self.dal)
        self.assertEqual(len(data), 81)
        for row in data:
            h = row.hour_of_day
            expected = (
                "morning" if 6 <= h <= 11
                else "afternoon" if 12 <= h <= 16
                else "evening" if 17 <= h <= 21
                else "night"
            )
            self.assertEqual(row.time_of_day, expected)

        # Filtered by store and daypart
        resp_a = get_hourly_activity(store_id="STORE_A", dal=self.dal)
        self.assertGreater(len(resp_a), 0)
        night_rows = get_hourly_activity(time_of_day="night", dal=self.dal)
        self.assertGreater(len(night_rows), 0)
        self.assertTrue(all(r.time_of_day == "night" for r in night_rows))

    def test_get_kepler_datasets(self):
        """Verify Kepler.gl formatted GeoJSON layer payload and all three physical overlap lenses."""
        layers = get_kepler_datasets(dal=self.dal)
        self.assertIn("stores", layers)
        self.assertIn("catchments", layers)
        self.assertIn("transitions", layers)
        self.assertEqual(len(layers["stores"]["features"]), 4)
        self.assertEqual(len(layers["catchments"]["features"]), 4)
        self.assertEqual(len(layers["transitions"]["features"]), 12)
        self.assertEqual(
            [f["id"] for f in layers["overlap_lens"]["features"]],
            ["lens_STORE_A_STORE_B", "lens_STORE_B_STORE_C", "lens_STORE_B_STORE_D"],
        )
        ab_lens = next(f for f in layers["overlap_lens"]["features"] if f["id"] == "lens_STORE_A_STORE_B")
        self.assertEqual(ab_lens["properties"]["store_a"], "STORE_A")
        self.assertEqual(ab_lens["properties"]["store_b"], "STORE_B")
        self.assertEqual(ab_lens["properties"]["shared_unique_devices"], 56)
        self.assertEqual(ab_lens["properties"]["total_shared_lens_pings"], 60)
        self.assertIn("geometry_source", ab_lens["properties"])
        first_trans_props = layers["transitions"]["features"][0]["properties"]
        for key in (
            "pair",
            "origin_store_id",
            "destination_store_id",
            "origin_store_name",
            "destination_store_name",
            "median_transit_minutes",
        ):
            self.assertIn(key, first_trans_props)
        self.assertNotIn("mean_duration_minutes", first_trans_props)

    def test_get_kepler_config(self):
        """Verify Kepler.gl map viewport and styling configuration."""
        cfg = get_kepler_config()
        self.assertIn("version", cfg)
        map_state = cfg["config"]["mapState"]
        self.assertAlmostEqual(map_state["latitude"], 12.980, places=2)
        self.assertAlmostEqual(map_state["longitude"], 77.640, places=2)

    def test_snowflake_dal_missing_credentials(self):
        """Verify SnowflakeDataAccessLayer refuses queries when credentials/account are missing."""
        s_dal = SnowflakeDataAccessLayer()
        s_dal.account = None
        s_dal.user = None
        with self.assertRaises(DatabaseConnectionError):
            s_dal.get_stores()
        with self.assertRaises(DatabaseConnectionError):
            s_dal.get_cannibalization_kpis()

    def test_snowflake_dal_mocked_queries(self):
        """Verify SnowflakeDataAccessLayer maps live SQL query results into Pydantic models."""
        from unittest.mock import MagicMock, patch
        s_dal = SnowflakeDataAccessLayer()
        s_dal.account = "test_acc"
        s_dal.user = "test_user"

        mock_conn = MagicMock()
        mock_cur = MagicMock()
        mock_conn.cursor.return_value.__enter__.return_value = mock_cur
        mock_conn.__enter__.return_value = mock_conn

        with patch.object(s_dal, "_get_connection", return_value=mock_conn):
            # 1. Test get_stores
            mock_cur.fetchall.return_value = [("STORE_A", "GeoPulse Coffee A"), ("STORE_B", "GeoPulse Coffee B")]
            stores = s_dal.get_stores()
            self.assertEqual(len(stores), 2)
            self.assertEqual(stores[0].store_id, "STORE_A")

            # 2. Test get_cannibalization_kpis
            mock_cur.fetchone.return_value = (
                "GEOPULSE_STUDY_AREA", 4, 4051, 350, 216, 134, 38.29, 61.71,
                "2026-11-16 08:00:07.600", "2026-11-17 06:52:00.701", "Asia/Kolkata",
                "geopulse_synthetic_v1", "Synthetic caveat"
            )
            kpis = s_dal.get_cannibalization_kpis()
            self.assertEqual(kpis.distinct_devices_observed_in_any_store, 350)
            self.assertEqual(kpis.distinct_devices_visiting_2_or_more_stores, 134)
            self.assertAlmostEqual(kpis.multi_store_device_percentage, 38.29, places=2)
            self.assertEqual(kpis.observation_window_start_ist, "2026-11-16 08:00:07.600")
            self.assertEqual(kpis.observation_window_end_ist, "2026-11-17 06:52:00.701")
            self.assertEqual(kpis.observation_timezone, "Asia/Kolkata")

            # 3. Test get_store_cannibalization
            mock_cur.fetchall.return_value = [
                ("STORE_A", "GeoPulse Coffee A", 1200, 146, 81, 65, 44.52, 350, 134, 38.29, None, None, "Asia/Kolkata", "geopulse_synthetic_v1", "caveat")
            ]
            store_c = s_dal.get_store_cannibalization(store_id="STORE_A")
            self.assertEqual(len(store_c), 1)
            self.assertEqual(store_c[0].store_id, "STORE_A")
            self.assertEqual(store_c[0].distinct_devices_store, 146)

            # 4. Test get_pairwise_overlap
            mock_cur.fetchall.return_value = [
                ("STORE_A", "GeoPulse Coffee A", "STORE_B", "GeoPulse Coffee B", 29518.22, 1531204.36, 0.0193, 146, 146, 53, 239, 0.2218, 0.3630, 95, 3.79, 7, 0.1575, 0.1575, 0.1575, 0.1233, 0.1233, 0.1233)
            ]
            overlap = s_dal.get_pairwise_overlap()
            self.assertEqual(len(overlap), 1)
            self.assertAlmostEqual(overlap[0].lens_intersection_area_m2, 29518.22, places=2)

            # 5. Test get_cross_catchment_transitions
            mock_cur.fetchall.return_value = [
                ("STORE_A", "STORE_B", "GeoPulse Coffee A", "GeoPulse Coffee B", 146, 23, 23, 23, 23, 0.1575, 0.1575, 0.1575, 8.5, 4.2)
            ]
            trans = s_dal.get_cross_catchment_transitions()
            self.assertEqual(len(trans), 1)
            self.assertEqual(trans[0].origin_store_id, "STORE_A")
            self.assertAlmostEqual(trans[0].median_transit_minutes, 8.5, places=2)
            self.assertAlmostEqual(trans[0].mean_transit_speed_mps, 4.2, places=2)

            # 6. Test get_hourly_activity (6 actual FCT_HOURLY_STORE_ACTIVITY columns)
            mock_cur.fetchall.return_value = [
                ("STORE_A", "GeoPulse Coffee A", "2026-11-16", 14, 25, 40)
            ]
            hourly = s_dal.get_hourly_activity()
            self.assertEqual(len(hourly), 1)
            self.assertEqual(hourly[0].time_of_day, "afternoon")
            self.assertEqual(hourly[0].ping_count, 40)

            # 7. Test get_kepler_datasets with contextual mock dispatch (single get_stores call)
            mock_cur.fetchall.side_effect = [
                # get_stores
                [("STORE_A", "GeoPulse Coffee A"), ("STORE_B", "GeoPulse Coffee B")],
                # get_cross_catchment_transitions
                [("STORE_A", "STORE_B", "GeoPulse Coffee A", "GeoPulse Coffee B", 146, 23, 23, 23, 23, 0.1575, 0.1575, 0.1575, 8.5, 4.2)],
                # get_pairwise_overlap
                [("STORE_A", "GeoPulse Coffee A", "STORE_B", "GeoPulse Coffee B", 29518.22, 1531204.36, 0.0193, 146, 146, 53, 239, 0.2218, 0.3630, 95, 3.79, 7, 0.1575, 0.1575, 0.1575, 0.1233, 0.1233, 0.1233)],
                # get_hourly_activity (6 columns)
                [("STORE_A", "GeoPulse Coffee A", "2026-11-16", 14, 25, 40)],
            ]
            datasets = s_dal.get_kepler_datasets()
            self.assertIn("stores", datasets)
            self.assertIn("catchments", datasets)
            self.assertIn("overlap_lens", datasets)
            self.assertIn("transitions", datasets)
            self.assertIn("mobility_observations", datasets)
            self.assertEqual(datasets["stores"]["features"][0]["id"], "store_STORE_A")
            self.assertEqual(datasets["catchments"]["features"][0]["id"], "catchment_STORE_A")
            self.assertEqual(len(datasets["mobility_observations"]["features"]), 1)
            obs_props = datasets["mobility_observations"]["features"][0]["properties"]
            self.assertEqual(obs_props["time_of_day"], "afternoon")
            self.assertEqual(obs_props["ping_count"], 40)

            # Verify identical GeoJSON property schemas across Mock and Snowflake modes
            mock_layers = self.dal.get_kepler_datasets()
            for layer_name in ("stores", "catchments", "overlap_lens", "transitions", "mobility_observations"):
                self.assertEqual(
                    set(mock_layers[layer_name]["features"][0]["properties"].keys()),
                    set(datasets[layer_name]["features"][0]["properties"].keys()),
                    f"Property mismatch between Mock and Snowflake for layer '{layer_name}'",
                )

    def test_snowflake_config_defaults_and_env_overrides(self):
        """Verify Snowflake OAuth defaults and environment-variable overrides."""
        with patch.dict(os.environ, {}, clear=True):
            default_cfg = Settings(_env_file=None)
            self.assertEqual(default_cfg.DATA_SOURCE_MODE, "mock")
            self.assertIsNone(default_cfg.SNOWFLAKE_ACCOUNT)
            self.assertIsNone(default_cfg.SNOWFLAKE_USER)
            self.assertIsNone(default_cfg.SNOWFLAKE_PASSWORD)
            self.assertEqual(default_cfg.SNOWFLAKE_AUTHENTICATOR, "OAUTH_AUTHORIZATION_CODE")
            self.assertEqual(default_cfg.SNOWFLAKE_ROLE, "GEOPULSE_READ_ONLY")
            self.assertEqual(default_cfg.SNOWFLAKE_WAREHOUSE, "COMPUTE_WH")
            self.assertEqual(default_cfg.SNOWFLAKE_DATABASE, "GEOPULSE_DB")
            self.assertEqual(default_cfg.SNOWFLAKE_SCHEMA, "ANALYTICS")
            self.assertEqual(default_cfg.SNOWFLAKE_CONNECTION_TIMEOUT, 30)

        env_overrides = {
            "DATA_SOURCE_MODE": "snowflake",
            "SNOWFLAKE_ACCOUNT": "test_account.ap-southeast-7.aws",
            "SNOWFLAKE_USER": "test_env_user",
            "SNOWFLAKE_ROLE": "CUSTOM_ANALYST_ROLE",
            "SNOWFLAKE_WAREHOUSE": "ANALYTICS_WH",
            "SNOWFLAKE_AUTHENTICATOR": "externalbrowser",
            "SNOWFLAKE_CONNECTION_TIMEOUT": "45",
        }
        with patch.dict(os.environ, env_overrides, clear=True):
            override_cfg = Settings(_env_file=None)
            self.assertEqual(override_cfg.DATA_SOURCE_MODE, "snowflake")
            self.assertEqual(override_cfg.SNOWFLAKE_ACCOUNT, "test_account.ap-southeast-7.aws")
            self.assertEqual(override_cfg.SNOWFLAKE_USER, "test_env_user")
            self.assertEqual(override_cfg.SNOWFLAKE_ROLE, "CUSTOM_ANALYST_ROLE")
            self.assertEqual(override_cfg.SNOWFLAKE_WAREHOUSE, "ANALYTICS_WH")
            self.assertEqual(override_cfg.SNOWFLAKE_AUTHENTICATOR, "externalbrowser")
            self.assertEqual(override_cfg.SNOWFLAKE_CONNECTION_TIMEOUT, 45)

    def test_snowflake_oauth_connection_arguments(self):
        """Verify mocked connector receives OAuth authorization-code args and disables temp credential caching."""
        mock_connector = types.ModuleType("snowflake.connector")
        mock_connector.connect = MagicMock(return_value=MagicMock())
        mock_snowflake = types.ModuleType("snowflake")
        mock_snowflake.connector = mock_connector

        env_vars = {
            "SNOWFLAKE_ACCOUNT": "test_account.ap-southeast-7.aws",
            "SNOWFLAKE_USER": "test_oauth_user",
        }
        with patch.dict(os.environ, env_vars, clear=True):
            cfg = Settings(_env_file=None)
            s_dal = SnowflakeDataAccessLayer(settings_override=cfg)

        with patch.dict(sys.modules, {"snowflake": mock_snowflake, "snowflake.connector": mock_connector}):
            s_dal._get_connection()

        mock_connector.connect.assert_called_once_with(
            account="test_account.ap-southeast-7.aws",
            user="test_oauth_user",
            warehouse="COMPUTE_WH",
            database="GEOPULSE_DB",
            schema="ANALYTICS",
            login_timeout=30,
            role="GEOPULSE_READ_ONLY",
            authenticator="OAUTH_AUTHORIZATION_CODE",
            client_store_temporary_credential=False,
        )

    def test_snowflake_auth_mode_overrides(self):
        """Verify non-OAuth authenticators and password auth do not force OAuth-specific parameters."""
        # Case-insensitive OAuth authorization code still sets client_store_temporary_credential=False
        with patch.dict(
            os.environ,
            {
                "SNOWFLAKE_ACCOUNT": "test_account.ap-southeast-7.aws",
                "SNOWFLAKE_USER": "test_user",
                "SNOWFLAKE_AUTHENTICATOR": " oauth_authorization_code ",
            },
            clear=True,
        ):
            s_dal_oauth = SnowflakeDataAccessLayer(settings_override=Settings(_env_file=None))
            oauth_kwargs = s_dal_oauth._build_connection_kwargs()
            self.assertEqual(oauth_kwargs["authenticator"], " oauth_authorization_code ")
            self.assertIs(oauth_kwargs["client_store_temporary_credential"], False)

        # Alternate authenticator omits client_store_temporary_credential
        with patch.dict(
            os.environ,
            {
                "SNOWFLAKE_ACCOUNT": "test_account.ap-southeast-7.aws",
                "SNOWFLAKE_USER": "test_user",
                "SNOWFLAKE_AUTHENTICATOR": "externalbrowser",
            },
            clear=True,
        ):
            s_dal_ext = SnowflakeDataAccessLayer(settings_override=Settings(_env_file=None))
            ext_kwargs = s_dal_ext._build_connection_kwargs()
            self.assertEqual(ext_kwargs["authenticator"], "externalbrowser")
            self.assertNotIn("client_store_temporary_credential", ext_kwargs)

        # Password auth passes password instead of OAuth authenticator
        with patch.dict(
            os.environ,
            {
                "SNOWFLAKE_ACCOUNT": "test_account.ap-southeast-7.aws",
                "SNOWFLAKE_USER": "test_user",
                "SNOWFLAKE_PASSWORD": "dummy_test_password",
            },
            clear=True,
        ):
            s_dal_pw = SnowflakeDataAccessLayer(settings_override=Settings(_env_file=None))
            pw_kwargs = s_dal_pw._build_connection_kwargs()
            self.assertEqual(pw_kwargs["password"], "dummy_test_password")
            self.assertNotIn("authenticator", pw_kwargs)
            self.assertNotIn("client_store_temporary_credential", pw_kwargs)

    def test_snowflake_hourly_activity_uses_actual_columns_and_derives_daypart(self):
        """Verify get_hourly_activity queries only actual FCT_HOURLY_STORE_ACTIVITY columns and derives time_of_day."""
        import datetime

        s_dal = SnowflakeDataAccessLayer()
        s_dal.account = "test_acc"
        s_dal.user = "test_user"

        mock_conn = MagicMock()
        mock_cur = MagicMock()
        mock_conn.cursor.return_value.__enter__.return_value = mock_cur
        mock_conn.__enter__.return_value = mock_conn

        # Cover morning (8), afternoon (14), evening (19), night (23)
        mock_cur.fetchall.return_value = [
            ("STORE_A", "GeoPulse Coffee A", datetime.date(2026, 11, 16), 8, 17, 92),
            ("STORE_A", "GeoPulse Coffee A", datetime.date(2026, 11, 16), 14, 15, 64),
            ("STORE_A", "GeoPulse Coffee A", datetime.date(2026, 11, 16), 19, 22, 88),
            ("STORE_A", "GeoPulse Coffee A", datetime.date(2026, 11, 16), 23, 3, 5),
        ]

        with patch.object(s_dal, "_get_connection", return_value=mock_conn):
            rows = s_dal.get_hourly_activity(
                store_id="STORE_A",
                calendar_date="2026-11-16",
                time_of_day="morning",
            )

        executed_sql, executed_params = mock_cur.execute.call_args[0]
        select_clause = executed_sql.split("FROM")[0]
        for expected_col in (
            "store_id",
            "store_name",
            "calendar_date",
            "hour_of_day",
            "distinct_device_count",
            "ping_count",
        ):
            self.assertIn(expected_col, select_clause)
        self.assertNotIn("time_of_day", executed_sql)
        self.assertIn("hour_of_day BETWEEN", executed_sql)
        self.assertEqual(executed_params, ("STORE_A", "2026-11-16", "morning"))

        self.assertEqual(len(rows), 4)
        self.assertEqual([r.time_of_day for r in rows], ["morning", "afternoon", "evening", "night"])
        self.assertEqual(rows[0].calendar_date, "2026-11-16")
        self.assertEqual(rows[0].distinct_device_count, 17)
        self.assertEqual(rows[0].ping_count, 92)

    def test_snowflake_preserves_null_ratios_and_surfaces_failures(self):
        """Verify NULL ratios remain None and Snowflake errors raise HTTP 500 without mock fallback."""
        from fastapi import HTTPException

        s_dal = SnowflakeDataAccessLayer()
        s_dal.account = "test_acc"
        s_dal.user = "test_user"

        mock_conn = MagicMock()
        mock_cur = MagicMock()
        mock_conn.cursor.return_value.__enter__.return_value = mock_cur
        mock_conn.__enter__.return_value = mock_conn

        # Undefined ratios/averages (NULL in Snowflake) must stay None, never coerced to 0.0
        mock_cur.fetchone.return_value = (
            "GEOPULSE_STUDY_AREA", 4, 0, 0, 0, 0, None, None, None, None, "Asia/Kolkata", "geopulse_synthetic_v1", "caveat"
        )
        with patch.object(s_dal, "_get_connection", return_value=mock_conn):
            null_kpis = s_dal.get_cannibalization_kpis()
        self.assertIsNone(null_kpis.multi_store_device_percentage)
        self.assertIsNone(null_kpis.single_store_device_percentage)

        mock_cur.fetchall.return_value = [
            ("STORE_A", "GeoPulse Coffee A", 0, 0, 0, 0, None, 0, 0, None, None, None, "Asia/Kolkata", "geopulse_synthetic_v1", "caveat")
        ]
        with patch.object(s_dal, "_get_connection", return_value=mock_conn):
            null_stores = s_dal.get_store_cannibalization()
        self.assertIsNone(null_stores[0].store_multi_visit_percentage)
        self.assertIsNone(null_stores[0].network_multi_store_device_percentage)

        mock_cur.fetchall.return_value = [
            ("STORE_A", "GeoPulse Coffee A", "STORE_C", "GeoPulse Coffee C", 0.0, 1560722.58, None, 146, 127, 0, 273, None, None, 0, None, 0, None, None, None, None, None, None)
        ]
        with patch.object(s_dal, "_get_connection", return_value=mock_conn):
            overlap = s_dal.get_pairwise_overlap()
        self.assertEqual(len(overlap), 1)
        self.assertIsNone(overlap[0].geometric_overlap_ratio)
        self.assertIsNone(overlap[0].device_jaccard_index)
        self.assertIsNone(overlap[0].overlap_coefficient)
        self.assertIsNone(overlap[0].mean_hourly_shared_devices)
        self.assertIsNone(overlap[0].pctr_15m_a_to_b)
        self.assertIsNone(overlap[0].pctr_30m_a_to_b)
        self.assertIsNone(overlap[0].pctr_60m_a_to_b)
        self.assertIsNone(overlap[0].pctr_15m_b_to_a)
        self.assertIsNone(overlap[0].pctr_30m_b_to_a)
        self.assertIsNone(overlap[0].pctr_60m_b_to_a)

        mock_cur.fetchall.return_value = [
            ("STORE_A", "GeoPulse Coffee A", "STORE_C", "GeoPulse Coffee C", 0, 0, 0, 0, 0, None, None, None, None, None)
        ]
        with patch.object(s_dal, "_get_connection", return_value=mock_conn):
            null_trans = s_dal.get_cross_catchment_transitions()
        self.assertIsNone(null_trans[0].pctr_15m)
        self.assertIsNone(null_trans[0].pctr_30m)
        self.assertIsNone(null_trans[0].pctr_60m)
        self.assertIsNone(null_trans[0].median_transit_minutes)
        self.assertIsNone(null_trans[0].mean_transit_speed_mps)

        # Snowflake query error in hourly_activity and kepler_datasets must raise HTTPException(500), never mock fallback
        mock_cur.execute.side_effect = RuntimeError("SQL compilation error: invalid identifier 'TEST_COL'")
        with patch.object(s_dal, "_get_connection", return_value=mock_conn):
            with self.assertRaises(HTTPException) as hourly_exc:
                get_hourly_activity(dal=s_dal)
            self.assertEqual(hourly_exc.exception.status_code, 500)
            self.assertIn("invalid identifier", hourly_exc.exception.detail)

            with self.assertRaises(HTTPException) as kepler_exc:
                get_kepler_datasets(dal=s_dal)
            self.assertEqual(kepler_exc.exception.status_code, 500)

    def test_snowflake_connection_reuse_lifecycle_and_shutdown(self):
        """Verify repeated requests reuse a single connection and close() tears it down safely."""
        from backend.app.data_access import close_data_access_connections
        from backend.app.config import settings as app_settings

        mock_conn = MagicMock()
        mock_conn.is_closed.return_value = False
        mock_conn.is_valid.return_value = True
        mock_cur = MagicMock()
        mock_conn.cursor.return_value.__enter__.return_value = mock_cur

        mock_cur.fetchall.side_effect = [
            [("STORE_A", "GeoPulse Coffee A")],
            [("STORE_A", "GeoPulse Coffee A", "2026-11-16", 14, 25, 40)],
            [("STORE_A", "GeoPulse Coffee A", 1200, 146, 81, 65, 44.52, 350, 134, 38.29, None, None, "Asia/Kolkata", "geopulse_synthetic_v1", "caveat")],
        ]

        try:
            with patch.object(app_settings, "DATA_SOURCE_MODE", "snowflake"), \
                 patch.object(app_settings, "SNOWFLAKE_ACCOUNT", "test_account.ap-southeast-7.aws"), \
                 patch.object(app_settings, "SNOWFLAKE_USER", "test_user"), \
                 patch.object(SnowflakeDataAccessLayer, "_get_connection", return_value=mock_conn) as mock_connect:
                close_data_access_connections()

                # Before first query: configured but not yet connected
                pre_health = health_check()
                self.assertEqual(pre_health.data_source_mode, "snowflake")
                self.assertEqual(pre_health.connection_status, "configured")
                self.assertFalse(pre_health.snowflake_connected)
                self.assertEqual(mock_connect.call_count, 0)

                dal1 = get_data_access_layer()
                dal2 = get_data_access_layer()
                self.assertIs(dal1, dal2)

                dal1.get_stores()
                dal2.get_hourly_activity()
                dal1.get_store_cannibalization()

                # Exactly ONE Snowflake connection established across 3 API calls
                self.assertEqual(mock_connect.call_count, 1)
                self.assertEqual(mock_conn.close.call_count, 0)

                live_health = health_check()
                self.assertEqual(live_health.status, "healthy")
                self.assertEqual(live_health.connection_status, "connected")
                self.assertTrue(live_health.snowflake_connected)

                # Shutdown cleanly closes the shared connection
                close_data_access_connections()
                self.assertEqual(mock_conn.close.call_count, 1)
        finally:
            close_data_access_connections()

    def test_snowflake_expired_session_reconnects_and_auth_failure_reports_unavailable(self):
        """Verify stale sessions reconnect automatically and auth timeouts report degraded/unavailable."""
        from backend.app.data_access import close_data_access_connections
        from backend.app.config import settings as app_settings

        conn1 = MagicMock()
        conn1.is_closed.return_value = False
        conn1.is_valid.return_value = True
        cur1 = MagicMock()
        cur1.fetchall.return_value = [("STORE_A", "GeoPulse Coffee A")]
        conn1.cursor.return_value.__enter__.return_value = cur1

        conn2 = MagicMock()
        conn2.is_closed.return_value = False
        conn2.is_valid.return_value = True
        cur2 = MagicMock()
        cur2.fetchall.return_value = [("STORE_A", "GeoPulse Coffee A")]
        conn2.cursor.return_value.__enter__.return_value = cur2

        s_dal = SnowflakeDataAccessLayer()
        s_dal.account = "test_account.ap-southeast-7.aws"
        s_dal.user = "test_user"

        with patch.object(s_dal, "_get_connection", side_effect=[conn1, conn2]) as mock_connect:
            s_dal.get_stores()
            self.assertEqual(mock_connect.call_count, 1)

            # Simulate expired/invalid Snowflake session on reused connection
            conn1.is_valid.return_value = False
            s_dal.get_stores()
            self.assertEqual(mock_connect.call_count, 2)
            conn1.close.assert_called_once()

        # Simulate 30s OAuth login timeout: health must report degraded/unavailable and no mock fallback
        try:
            with patch.object(app_settings, "DATA_SOURCE_MODE", "snowflake"), \
                 patch.object(app_settings, "SNOWFLAKE_ACCOUNT", "test_account.ap-southeast-7.aws"), \
                 patch.object(app_settings, "SNOWFLAKE_USER", "test_user"), \
                 patch.object(
                     SnowflakeDataAccessLayer,
                     "_get_connection",
                     side_effect=DatabaseConnectionError("000014 (HYT00): Failed to login: login timed out after 30s"),
                 ):
                close_data_access_connections()
                dal = get_data_access_layer()
                with self.assertRaises(DatabaseConnectionError):
                    dal.get_stores()

                err_health = health_check()
                self.assertEqual(err_health.status, "degraded")
                self.assertEqual(err_health.data_source_mode, "snowflake")
                self.assertEqual(err_health.connection_status, "unavailable")
                self.assertFalse(err_health.snowflake_connected)
                self.assertIn("login timed out after 30s", err_health.detail)
        finally:
            close_data_access_connections()

    def test_snowflake_concurrent_requests_serialize_single_oauth_login(self):
        """Verify concurrent dashboard calls share one OAuth connection safely without parallel logins."""
        import concurrent.futures
        import threading
        import time

        s_dal = SnowflakeDataAccessLayer()
        s_dal.account = "test_account.ap-southeast-7.aws"
        s_dal.user = "test_user"

        mock_conn = MagicMock()
        mock_conn.is_closed.return_value = False
        mock_conn.is_valid.return_value = True

        active_queries = 0
        max_concurrent_queries = 0
        tracker_lock = threading.Lock()

        def make_cursor():
            cur = MagicMock()

            def exec_side_effect(sql, params=None):
                nonlocal active_queries, max_concurrent_queries
                with tracker_lock:
                    active_queries += 1
                    max_concurrent_queries = max(max_concurrent_queries, active_queries)
                time.sleep(0.01)
                with tracker_lock:
                    active_queries -= 1

            cur.execute.side_effect = exec_side_effect
            cur.fetchall.return_value = [("STORE_A", "GeoPulse Coffee A")]
            cm = MagicMock()
            cm.__enter__.return_value = cur
            return cm

        mock_conn.cursor.side_effect = make_cursor

        def slow_oauth_connect():
            time.sleep(0.05)
            return mock_conn

        with patch.object(s_dal, "_get_connection", side_effect=slow_oauth_connect) as mock_connect:
            with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
                futures = [pool.submit(s_dal.get_stores) for _ in range(6)]
                results = [f.result() for f in futures]

        self.assertEqual(len(results), 6)
        self.assertEqual(mock_connect.call_count, 1)
        self.assertEqual(max_concurrent_queries, 1)
        s_dal.close()

    def test_mock_dal_caching_and_reset_lifecycle(self):
        """Verify offline mock DAL caches across requests and clears cleanly on shutdown."""
        from backend.app.data_access import close_data_access_connections
        from backend.app.config import settings as app_settings

        try:
            with patch.object(app_settings, "DATA_SOURCE_MODE", "mock"):
                close_data_access_connections()
                m1 = get_data_access_layer()
                m2 = get_data_access_layer()
                self.assertIsInstance(m1, MockDataAccessLayer)
                self.assertIs(m1, m2)

                close_data_access_connections()
                m3 = get_data_access_layer()
                self.assertIsNot(m1, m3)
        finally:
            close_data_access_connections()


if __name__ == "__main__":
    unittest.main()
