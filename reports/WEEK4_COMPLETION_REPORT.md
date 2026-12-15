# GeoPulse — Week 4 Completion Report

**Project:** GeoPulse — Hyper-Local Retail Mobility Analytics  
**Phase:** Week 4 — Uber H3 Spatial-Temporal Aggregation, 3D Dashboard Exploration, UI Polish & Airflow Orchestration Scaffold  
**Repository:** `https://github.com/dileep-songa/geopulse-hyperlocal-retail-mobility-analytics`  
**Overall Status:** **OFFLINE-VALIDATED ANALYTICAL PIPELINE & AUTOMATION FRAMEWORK DEVELOPED** *(Live Snowflake integration, Docker/Airflow execution, and live Spark JVM integration tests not verified)*

---

## 1. Objective

Week 4 extends GeoPulse from static `500 m` store-catchment analysis to multi-resolution **Uber H3 hexagonal spatio-temporal modeling**, an interactive **24-hour IST 3D geospatial dashboard**, final **UX/accessibility and Kepler.gl overlap-lens visual polish**, and an authored **Apache Airflow container orchestration scaffold** (`geopulse_daily_pipeline`).

Core engineering goals for Week 4:
1. Implement deterministic Uber H3 spatial-temporal aggregation across resolutions **9 (`~174 m` edge)** and **10 (`~66 m` edge)** in both pure Python and PySpark with strict `4 GiB` available-RAM safeguards and explicit `no_observation` vs. `unserved` semantics.
2. Expose dense 24-hour H3 activity via FastAPI (`/api/analytics/h3-hourly`) backed by the canonical 10K reference bundle (`backend/app/data/h3_hourly_canonical_10k.json`) in mock/offline mode and honest `HTTP 404` boundary signaling in Snowflake live mode until H3 warehouse tables exist.
3. Integrate a native **Kepler.gl v3.2.6 3D `hexagonId` layer**, 24-hour IST scrubber/playback controls, responsive `AnalyticsInsights` charts, docked feature inspector, SVG `h3-js` fallback, high-contrast overlap lens visualization, and lazy-loaded WebGL bundle optimization in React 18.
4. Author a container-ready Airflow + PostgreSQL + dual-virtualenv Docker Compose scaffold with AST and cgroup/meminfo preflight integrity tests.

---

## 2. Work Completed

| Component / Deliverable | Primary Files | Classification |
| :--- | :--- | :--- |
| **Python H3 Aggregation Engine** | `src/h3_aggregation.py`, `tests/test_h3_aggregation.py` | **Implemented & Verified** (`9` tests passed offline) |
| **PySpark Scalar-UDF H3 Engine** | `src/h3_spark_aggregation.py`, `tests/test_h3_spark_aggregation.py` | **Implemented & Offline-Verified** (`11` unit/preflight tests passed; `2` JVM tests gated by `RUN_SPARK_TESTS=1` & `4 GiB` RAM) |
| **Backend H3 Endpoint & Mock Caching** | `backend/app/api/endpoints.py`, `backend/app/data_access.py`, `backend/app/schemas.py`, `backend/app/data/h3_hourly_canonical_10k.json`, `tests/test_h3_api.py` | **Implemented & Verified** (`6/6` tests passed outside sandbox; singleton mock caching verified) |
| **Kepler 3D H3, Overlap Lens, SVG Fallback & Insights UI** | `frontend/src/components/` (`H3TimeControls.jsx`, `AnalyticsInsights.jsx`, `MapFeatureInspector.jsx`, `KeplerMap.jsx`, `KeplerGlMap.jsx`, `CustomSvgMap.jsx`, `KPIBanner.jsx`, `FilterBar.jsx`, `StoreTable.jsx`, `OverlapMatrix.jsx`, `TransitionsPanel.jsx`, `Header.jsx`), `frontend/src/utils/` (`h3Helpers.js`, `analyticsHelpers.js`, `mapHelpers.js`), `frontend/src/App.jsx`, `frontend/src/index.css` | **Implemented & Verified** (`29/29` frontend tests passed; Vite build passed; 6 `1440×900` final captures visually inspected) |
| **Airflow Orchestration Framework & Daily DAG** | `airflow/Dockerfile`, `airflow/docker-compose.yml`, `airflow/.dockerignore`, `airflow/dags/geopulse_daily_pipeline.py`, `airflow/profiles/profiles.yml.example`, `.env.airflow.example`, `tests/test_airflow_dag_integrity.py` | **Framework Developed & Offline-Verified** (`4/4` AST/stub tests passed; Docker/Airflow execution not validated live) |
| **Fresh-Clone Bootstrap & Fixture Determinism** | `scripts/bootstrap_offline_fixtures.py`, `src/config.py` (`resolve_processed_part_csv`), `tests/` resolvers, `README.md` | **Implemented & Verified** (`10` matching CSV SHA-256 digests; clean-checkout `pytest` `272` passed / `2` skipped & `npm` build passed) |
| **H3 Snowflake Ingestion & H3 dbt Marts** | — | **Pending** (not implemented; `SnowflakeDataAccessLayer.get_h3_hourly_activity` intentionally returns `404`) |

---

## 3. Technical Implementation

### 3.1 Dual-Resolution H3 Engine & Semantic Distinctions (`src/h3_aggregation.py`, `src/h3_spark_aggregation.py`)
- **Grid Coverage & Granularity:** Projects all `10,000` canonical synthetic mobility pings (`seed=42`) onto Uber H3 cells at resolution `9` (`3,912` dense hourly rows across `163` cell-dates) and resolution `10` (`17,712` dense hourly rows across `738` cell-dates), producing **`21,624` canonical rows** (`19` columns) over dense `00:00–23:00` `Asia/Kolkata` (IST) spines (`2026-11-16` and `2026-11-17`).
- **`no_observation` vs. `unserved`:** Observed telemetry outside all `500 m` candidate catchments is labeled `unserved` with numeric ping/ratio values. Unobserved hours on active cell-dates are padded as `no_observation` with `0` pings and SQL `NULL` / JSON `null` ratios (`non_vehicular_share`, `stationary_dwell_ratio`) rather than zero-imputation or fabricated interpolation.
- **Host RAM Preflight & Spark Parity:** `src/h3_spark_aggregation.py` enforces a non-bypassable **`>= 4.00 GiB`** available host RAM check prior to launching a JVM (`local[2]`, `1536m` driver heap, `4` shuffle partitions, Java 11, pure-Java Windows Hadoop shim `tools/shims/windows-hadoop-shim.jar`).

### 3.2 FastAPI H3 Route & Mock DAL Optimization (`backend/app/`)
- Added `GET /api/analytics/h3-hourly` supporting optional `h3_resolution` (`9` or `10`; else HTTP `400`), `local_date`, `hour_of_day` (`0..23`; else HTTP `422`), and `observed_only` filters returning `H3HourlyResponse` (`19` typed fields per row).
- `MockDataAccessLayer` expands the compact reference bundle `backend/app/data/h3_hourly_canonical_10k.json` (`21,624` rows, verified `100%` against `src.h3_aggregation`) or local Spark/Phase 1A CSV outputs when present; `get_data_access_layer()` caches the mock DAL singleton cleanly across requests until `close_data_access_connections()`.
- Aligned OpenAPI docstrings and `API_DESCRIPTION` with synthetic-device terminology (`synthetic devices`, `catchment-reached devices`, `cross-catchment transitions`).

### 3.3 React 18, Official Kepler.gl v3.2.6 & Visual Polish (`frontend/`)
- **Lazy-Loaded Kepler.gl WebGL View:** `KeplerMap.jsx` wraps `KeplerGlMap.jsx` in `React.lazy` + `React.Suspense`, splitting `KeplerGlMap-*.js` out of the initial entry bundle while retaining instant toggle access to `CustomSvgMap.jsx` (`h3-js@3.7.2` planar polygon approximation).
- **Overlap Lens & 3D H3 Layer Calibration (`frontend/src/utils/mapHelpers.js`):**
  - Synchronized `config.visState.layers` array order with `visState.layerOrder` (`[stores, transitions, h3_3d_layer, overlap_lens, mobility_observations, catchments]`) so Kepler Redux retains `overlap_lens_layer` before translucent `h3_3d_layer` prisms instead of hiding the overlap lenses behind WebGL depth-testing.
  - Styled `overlap_lens_layer` in high-contrast **Orchid-Magenta** (`[217, 70, 239]`, `opacity: 0.66`, border `[240, 171, 252]`, `thickness: 3.5`) alongside `h3_3d_layer` (`coverage: 0.94`, `opacity: 0.26`, `strokeOpacity: 0.55`) and slimmed `2px` catchments / `2.5px` transition arcs.
  - Positioned `stores_layer` labels without collisions (`store_id` above marker at `size: 16`, `store_name` to the right at `anchor: 'start', alignment: 'center', size: 13, outlineWidth: 0`), resolving the `STORE_D` / `STORE_B` overlap.
- **Dashboard UX, Accessibility & Responsive Polish:**
  - Clarified `KPIBanner.jsx` population context (`350 of 500 generated devices`, guarded by dataset provenance `geopulse_synthetic_v1` and study area checks; `134` multi-store `38.29%` + `216` exclusive `61.71%`).
  - Added `H3TimeControls.jsx` (`00:00–23:00 IST` slider, `900 ms` playback, resolution/date switching, `no_observation` toggle), `AnalyticsInsights.jsx` (`Catchment Device Composition`, `24-Hour H3 Diurnal Profile`, `Overlap & Transit` summary with consistent 2-decimal percentages and mobile tick thinning), `MapFeatureInspector.jsx`, semantic keyboard buttons in `StoreTable.jsx`, empty states in `OverlapMatrix.jsx` / `TransitionsPanel.jsx`, and `clamp(420px, 56vh, 560px)` SVG height bounding in `CustomSvgMap.jsx`.

### 3.4 Airflow Orchestration Framework (`airflow/`) & Fresh-Checkout Bootstrap (`scripts/bootstrap_offline_fixtures.py`)
- Authored multi-stage `airflow/Dockerfile` (`apache/airflow:2.11.2-python3.12`, PostgreSQL `16-alpine`, `LocalExecutor`, OpenJDK 11, isolated `/opt/geopulse/venvs/spark` and `/opt/geopulse/venvs/dbt`), `airflow/docker-compose.yml`, zero-secret `.env.airflow.example` and `airflow/profiles/profiles.yml.example`, and sequential daily DAG `geopulse_daily_pipeline` (`preflight_check -> pyspark_h3_daily -> dbt_debug -> dbt_run -> dbt_test`) with Linux cgroup v1/v2 + `/proc/meminfo` `>= 4 GiB` headroom guards. Docker/Airflow execution was **not validated live**.
- Added `scripts/bootstrap_offline_fixtures.py` and `resolve_processed_part_csv()` in `src/config.py` so any clean checkout deterministically regenerates `data/raw/synthetic_mobility_pings.csv`, compiles `tools/shims/windows-hadoop-shim.jar` on Windows, and creates all `9` processed Week 2 CSV directories (`part-00000.csv` + `_SUCCESS`) without manual file copying or committed binary/CSV artifacts.

---

## 4. Final Validation Summary

| Validation | Result |
| :--- | :--- |
| Fresh-checkout bootstrap | Passed |
| Deterministic CSV regeneration | 10 matching SHA-256 digests |
| Python offline tests | 272 passed, 2 skipped |
| H3 API tests | 6 passed |
| Frontend tests | 29 passed |
| Frontend production build | Passed |
| Python compileall | Passed |
| Git diff check | Passed |

| Suite / Check Details | Environment / Command | Result / Scope Notes |
| :--- | :--- | :--- |
| **Clean-Checkout Bootstrap & Determinism** | `scripts/bootstrap_offline_fixtures.py` in isolated `%TEMP%` checkout | Ran cleanly twice (`--force` Run 1 == Run 3 across `10` CSV SHA-256 digests) |
| **Offline Python Suite (excl. H3 HTTP `TestClient`)** | `DATA_SOURCE_MODE=mock`, `pytest tests/ --ignore=tests/test_h3_api.py -v` | `266` passed, `2` skipped (`TestLiveSparkParityIntegration` gated by `RUN_SPARK_TESTS != 1`), `14` subtests passed (both workspace and clean checkout) |
| **H3 API & Phase 1A.1 Parity Suite** | `DATA_SOURCE_MODE=mock`, `pytest tests/test_h3_api.py -v` (unsandboxed host loopback) | `6` passed, `1` `StarletteDeprecationWarning` (both workspace and clean checkout; sandbox blocks AnyIO `socketpair()`) |
| **Frontend Suite & Production Build** | `npm.cmd --prefix frontend test` & `run build` (`vite v6.4.6`) | `29/29` UI tests passed (`11` + `4` + `14`), Vite build exited `0` (verified after final polish) |
| **Offline dbt Parse, Compileall & Hygiene** | `venv\Scripts\dbt.exe parse`, `python -m compileall -q`, `git diff --check`, link & secret scan | Exited `0` (`1` dbt 1.12 deprecation notice on `intermediate_week3.yml`; `0` broken links; `0` secret hits) |
| **Live Chrome Visual QA (`1440×900`)** | 6 views at `1440×900`, `100%` zoom (`DATA_SOURCE_MODE=mock`) across dashboard, Kepler, insights, tables & SVG | `0` console errors, `0` failed requests, `scrollWidth=1434 <= 1440`, sticky header nav verified (`noStickyOverlap: true`) |

**Explicit Non-Validated Scope Disclosures:**
- **Live Snowflake integration not verified** in this submission pass.
- **Docker/Airflow execution not verified** live (DAG & Compose validated via offline AST/stub tests only).
- **Live Spark JVM integration tests not executed** (`RUN_SPARK_TESTS=1` tests skipped under `2.45 GiB < 4.00 GiB` host RAM safeguard).

---

## 5. Results

- **Canonical H3 Resolution 9 & 10 Metrics:**
  - Total dense H3 rows: **`21,624`** (`3,912` Res 9 across `163` cell-dates + `17,712` Res 10 across `738` cell-dates).
  - Observed vs. padded hours: **`4,117`** active hour-cell observations (`10,000` pings conserved at both resolutions) and **`17,507`** `no_observation` rows with `NULL` movement ratios.
- **Visual QA Artifacts (`reports/visual_qa/`):**
  - [01_main_dashboard_1440x900.png](visual_qa/01_main_dashboard_1440x900.png) (`1440×900`) — main desktop overview with Header quick-jump navigation, KPI cards, observation window, filters, and Kepler.gl Spatial View.
  - [02_kepler_map_1440x900.png](visual_qa/02_kepler_map_1440x900.png) (`1440×900`) — Official Kepler.gl Spatial View over Carto DarkMatter with 4 candidate stores, `500 m` catchments, H3 Res 9 hexagons, `2.5px` transitions, and orchid-magenta overlap lenses.
  - [03_corridor_insights_1440x900.png](visual_qa/03_corridor_insights_1440x900.png) (`1440×900`) — Corridor Mobility & Overlap Insights (`Catchment Device Composition`, `24-Hour H3 Diurnal Profile`, pairwise overlap, and top directed corridors).
  - [04_store_table_overlap_1440x900.png](visual_qa/04_store_table_overlap_1440x900.png) (`1440×900`) — Store-Level Breakdown (`Multi-Store Rate` column + progress bars) and Symmetric Store-Pair Overlap table.
  - [05_transitions_table_footer_1440x900.png](visual_qa/05_transitions_table_footer_1440x900.png) (`1440×900`) — Directional Cross-Catchment Transitions (`2`-decimal formatting) and single footer methodology disclaimer.
  - [06_svg_topology_fallback_1440x900.png](visual_qa/06_svg_topology_fallback_1440x900.png) (`1440×900`) — SVG Vector Topology Fallback with H3 Res 9 hexagons, transition corridors, lens area badges, and compact collapsed legend.

![Kepler.gl 3D H3 & Overlap Lens View (1440×900)](visual_qa/02_kepler_map_1440x900.png)

---

## 6. Limitations and Pending Work

1. **Docker/Airflow Execution Not Validated Live:** `airflow/docker-compose.yml` and `geopulse_daily_pipeline` have only been verified offline via AST/stub tests (`4/4` passed). Live container build, scheduler/worker execution, and end-to-end scheduled runs have **not** been executed.
2. **Airflow Authentication & Privilege Boundary:** `.env.airflow.example` defaults `SNOWFLAKE_ROLE=GEOPULSE_READ_ONLY` so no template grants accidental write access. Unattended `dbt_run` execution would require a separate least-privilege dbt transformation role and noninteractive Snowflake authentication rather than interactive `OAUTH_AUTHORIZATION_CODE`.
3. **Live Snowflake Integration Not Verified:** `SnowflakeDataAccessLayer.get_h3_hourly_activity` returns `HTTP 404` (`TableNotFoundError`) because automated H3-to-Snowflake ingestion and H3 dbt marts are pending, and live Snowflake queries/loading were not verified in this academic review pass (`DATA_SOURCE_MODE=mock` is the verified default).
4. **Live Spark JVM Integration Tests Not Executed:** Live `RUN_SPARK_TESTS=1` JVM parity tests are skipped (`2` skipped) when `RUN_SPARK_TESTS != 1` under the `4.00 GiB` available RAM safeguard (`~2.45 GiB` available on workstation).
5. **No Automated CI Workflow:** Repository has no `.github/workflows/` CI workflow yet (fresh-checkout bootstrap verified locally via `scripts/bootstrap_offline_fixtures.py`).
6. **Synthetic Data & Overlap Scope:** Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization. All observations derive from `geopulse_synthetic_v1` (`seed=42`) and serve exploratory spatial intelligence for hypothetical retail locations.
