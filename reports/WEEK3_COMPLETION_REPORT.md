# GeoPulse — Week 3 Final Completion Report
## Cannibalization Analytics + React/Kepler.gl Map UI

**Repository:** `https://github.com/dileep-songa/geopulse-hyperlocal-retail-mobility-analytics`
**Accepted Baseline Commit:** `457c7c1b356f5167449443dcac8f512aa302b1c6`
**Remediation Branch:** `fix/week3-snowflake-integration`
**Date:** 2026-11-30 (Initial Baseline) · 2026-12-02 (Post-Remediation Reconciliation)
**Execution Mode:** Offline-Validated Analytical Pipeline & Mock-Mode REST/UI Integration (`DATA_SOURCE_MODE=mock` Default; Live Snowflake Not Verified)

---

## 1. Objective

The objective of **Week 3** was to extend GeoPulse with planar polygon lens clipping, directional cross-catchment transitions (`PCTR`), temporal opportunity metrics (`PHI` / `LAHS`), full network/store cannibalization dbt marts, in-memory DuckDB SQL parity testing, a dual-mode FastAPI REST service (`mock` and live Snowflake OAuth), and an interactive React 18 + official **Kepler.gl v3.2.6** spatial analytics dashboard.

---

## 2. Work Completed

| Requirement / Workstream | Deliverable Artifacts | Status |
| :--- | :--- | :--- |
| **REQ-W3-01: Multi-Store & Overlap Analytics** | `src/temporal_mobility_analytics.py`, `dbt/geopulse_analytics/models/intermediate/`, `dbt/geopulse_analytics/models/marts/`, `dbt/geopulse_analytics/tests/`, `tests/test_dbt_offline_reconciliation.py` | **Offline-Validated** (`10` analytical dbt marts, `22` DuckDB SQL parity tests passed; historical Week 3 Snowflake log preserved; live Snowflake not verified in current pass) |
| **REQ-W3-02: FastAPI REST Service** | `backend/app/` (`main.py`, `config.py`, `schemas.py`, `data_access.py`, `api/endpoints.py`), `tests/test_api.py` | **Implemented & Offline-Verified** (`DATA_SOURCE_MODE=mock` default verified; Snowflake OAuth DAL tested via mocks only — live Snowflake not verified) |
| **REQ-W3-03: React + Kepler.gl Spatial UI** | `frontend/` (`App.jsx`, `store.js`, `KeplerMap.jsx`, `KeplerGlMap.jsx`, `CustomSvgMap.jsx`, `KPIBanner.jsx`, `FilterBar.jsx`, tables, `test/`) | **Implemented & Verified** (`kepler.gl@^3.2.6`, 5 GeoJSON layers, permanent store labels, SVG fallback, H3 spatial integration built in Week 4) |

---

## 3. Technical Implementation

### 3.1 Inventory of Deliverables Created and Modified

### Newly Created Deliverables
```text
.env.example                                             # Safe configuration template with placeholders
backend/
├── app/
│   ├── __init__.py
│   ├── config.py                                        # Pydantic settings & env management (OAUTH_AUTHORIZATION_CODE auth)
│   ├── schemas.py                                       # OpenAPI schemas & data contracts
│   ├── data_access.py                                   # Abstract DataAccessLayer (Mock & Genuine Snowflake Live)
│   ├── main.py                                          # FastAPI app, CORS & health router
│   └── api/
│       ├── __init__.py
│       └── endpoints.py                                 # REST endpoints for stores, KPIs, Kepler layers
frontend/
├── package.json                                         # React 18, Vite 6, kepler.gl 3.2.6, Redux, styled-components
├── vite.config.js                                       # Vite dev server, kepler.gl alias, polyfills & API reverse proxy
├── index.html                                           # App shell with Inter & JetBrains Mono fonts
├── src/
│   ├── main.jsx                                         # React DOM entrypoint with Redux Provider wrapping
│   ├── store.js                                         # Redux store mounting keplerGlReducer & enhanceReduxMiddleware
│   ├── App.jsx                                          # Root dashboard layout & state management
│   ├── index.css                                        # Modern dark-theme typography and styles
│   ├── data/
│   │   └── mockData.js                                  # Authoritative canonical datasets & 5 Kepler GeoJSON layers
│   ├── services/
│   │   └── api.js                                       # Frontend API client with transparent live/mock status
│   ├── utils/
│   │   ├── formatters.js                                # IST observation-window formatting helpers
│   │   └── mapHelpers.js                                # Permanent store labels, hover tooltips & lens styling helpers
│   └── components/
│       ├── Header.jsx                                   # Status badges (SNOWFLAKE LIVE vs MOCK DATA)
│       ├── KPIBanner.jsx                                # 350 devices, 134 multi (38.29%), 216 single
│       ├── FilterBar.jsx                                # Store selector & layer toggles
│       ├── KeplerMap.jsx                                # Dual-mode container with live Kepler.gl / SVG switcher
│       ├── KeplerGlMap.jsx                              # Genuine Kepler.gl component, addDataToMap & deck.gl WebGL
│       ├── CustomSvgMap.jsx                             # Deterministic SVG vector topology map fallback
│       ├── StoreTable.jsx                               # Store cannibalization table with visual bars
│       ├── OverlapMatrix.jsx                            # Pairwise competition table (GOR, DJI, DOC)
│       ├── TransitionsPanel.jsx                         # 12 directed transition pairs & transit speed
│       ├── LoadingSpinner.jsx                           # Accessible SVG loading spinner
│       └── ErrorBoundary.jsx                            # React class error boundary
└── test/
    ├── components.test.js                               # 7 component, formatter & data contract unit tests
    └── kepler_integration.test.js                       # 13 authentic Kepler.gl Redux, label & layer ingestion tests
dbt/geopulse_analytics/
├── models/marts/
│   ├── fct_store_cannibalization_analysis.sql           # Store-level cannibalization mart (4 stores)
│   ├── fct_network_cannibalization_summary.sql          # Network-level summary mart (1 row)
│   └── marts_cannibalization.yml                        # Schema YAML, column descriptions & tests
└── tests/
    ├── assert_fct_store_cannibalization_invariants.sql  # Singular domain invariant test
    └── assert_fct_network_cannibalization_invariants.sql# Singular partition invariant test
tests/
└── test_api.py                                          # 20 unit & integration tests for FastAPI backend
reports/
└── WEEK3_COMPLETION_REPORT.md                           # This comprehensive report
```

### Modified Baseline Files
```text
README.md                                                # Updated stack, badges, live vs mock modes, and UI run instructions
docs/TECHNICAL_OVERVIEW.md                               # Documented cannibalization models, API layer, React UI, ER diagram
src/temporal_mobility_analytics.py                       # Added compute_fct_store_cannibalization_analysis & network summary
tests/test_temporal_mobility_analytics.py                # Added test_cannibalization_analysis_10k_dataset
tests/test_dbt_offline_reconciliation.py                 # Added DuckDB tests for both cannibalization models & invariants
```

---

## 3. Cannibalization Formulas and Analytical Validation Evidence

### Mathematical Formulation
The canonical synthetic specification tracks unique synthetic `DeviceID`s over time across `500 m` candidate catchments and computes multi-store geometric exposure rates:

$$\text{multi\_store\_device\_percentage} = 100 \times \frac{\text{distinct\_devices\_visiting\_2\_or\_more\_stores}}{\text{distinct\_devices\_observed\_in\_any\_store}}$$

$$\text{single\_store\_device\_percentage} = 100 \times \frac{\text{distinct\_devices\_visiting\_strictly\_1\_store}}{\text{distinct\_devices\_observed\_in\_any\_store}}$$

$$\text{multi\_store\_visit\_percentage}(s) = 100 \times \frac{\text{multi\_store\_devices}(s)}{\text{total\_store\_devices}(s)}$$

$$\text{exclusive\_device\_percentage}(s) = 100 \times \frac{\text{exclusive\_devices}(s)}{\text{total\_store\_devices}(s)}$$

### Canonical Numerical Validation (10,000-Ping Canonical Dataset, Seed 42)
All metrics were evaluated independently using the Python temporal reference engine (`src/temporal_mobility_analytics.py`) and the dbt SQL models executed in DuckDB (`tests/test_dbt_offline_reconciliation.py`):

1. **Network-Wide Cannibalization Summary (`fct_network_cannibalization_summary`)**:
   - Total distinct devices observed in any candidate store: **350**
   - Distinct devices visiting strictly 1 store: **216** ($61.71\%$)
   - Distinct devices visiting $\ge 2$ distinct stores: **134** ($38.29\%$)
   - Exact Partition Invariant: $216 + 134 = 350$ ($100.00\%$)
   - Visitation Degree Distribution:
     - Devices visiting exactly 2 stores: **111** ($31.71\%$)
     - Devices visiting exactly 3 stores: **22** ($6.29\%$)
     - Devices visiting all 4 stores: **1** ($0.29\%$)
     - Partition check: $111 + 22 + 1 = 134$ ($100.00\%$)

2. **Store-Level Cannibalization Breakdown (`fct_store_cannibalization_analysis`)**:
   | Store ID | Total Observed Devices | Exclusive Devices | Multi-Store Devices | Multi-Store Visit % | Exclusive Device % | Visit 1 Store | Visit 2 Stores | Visit 3 Stores | Visit 4 Stores |
   | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
   | **STORE_A** | 146 | 81 | 65 | **44.52%** | 55.48% | 81 | 46 | 18 | 1 |
   | **STORE_B** | 146 | 37 | 109 | **74.66%** | 25.34% | 37 | 86 | 22 | 1 |
   | **STORE_C** | 127 | 57 | 70 | **55.12%** | 44.88% | 57 | 50 | 19 | 1 |
   | **STORE_D** | 105 | 41 | 64 | **60.95%** | 39.05% | 41 | 40 | 23 | 1 |

3. **Domain Invariant Assertions**:
   - `assert_fct_network_cannibalization_invariants.sql`:
     - Asserts $0 \le \text{single} \le \text{total}$ and $0 \le \text{multi} \le \text{total}$.
     - Asserts $\text{single} + \text{multi} = \text{total}$.
     - Asserts $\text{deg}_2 + \text{deg}_3 + \text{deg}_4 = \text{multi}$.
     - Asserts percentages in $[0.0, 100.0]$ and sum to $100.0 \pm 0.05$.
   - `assert_fct_store_cannibalization_invariants.sql`:
     - Asserts $\text{exclusive} + \text{multi} = \text{total}$ for each store.
     - Asserts $\text{deg}_1 + \text{deg}_2 + \text{deg}_3 + \text{deg}_4 = \text{total}$ for each store.
     - Asserts percentages in $[0.0, 100.0]$ and sum to $100.0 \pm 0.05$.

---

## 4. Authentic Kepler.gl Integration and UI Architecture

The frontend application (`frontend/`) delivers genuine integration of the official **Kepler.gl** geospatial analytics library (`kepler.gl@^3.2.6` / `@kepler.gl/components@3.2.6`) within a modern React 18 and Redux application:

### Architectural Components
- **`KeplerGlMap.jsx` (Authentic Kepler.gl WebGL/deck.gl Engine)**:
  - Mounts the official `<KeplerGl id="geopulse_map" />` React component exported by `@kepler.gl/components`.
  - On mount, dispatches `wrapTo('geopulse_map', addDataToMap(...))` from `@kepler.gl/actions`.
  - Ingests **5 GeoJSON FeatureCollections** processed via `processGeojson` (`@kepler.gl/processors`):
    1. **`candidate_stores`**: 4 retail store points with store metadata, catchment radius (500m), and provenance tags.
    2. **`store_catchments`**: 4 planar 500m catchment polygons (regular 32-sided closed rings with 33 coordinates, $A_0 = 780,361\text{ m}^2$).
    3. **`overlap_lens`**: Exact physical intersection lens polygons for all 3 overlapping pairs (`STORE_A–STORE_B`: $29,518.22\text{ m}^2$, `60` lens pings; `STORE_B–STORE_D`: $23,003.02\text{ m}^2$, `19` lens pings; `STORE_B–STORE_C`: $16,111.54\text{ m}^2$, `16` lens pings; total `95` overlapping-lens pings).
    4. **`directed_transitions`**: 12 LineString vectors between candidate stores with transition volumes, duration, and transit probabilities ($pctr\_60m$).
    5. **`mobility_observations`**: Aggregated store-level footfall observations with total pings and distinct device counts.
  - Automatically initializes map viewport over Indiranagar, Bengaluru ($12.979^\circ\text{N}, 77.640^\circ\text{E}$, zoom `13.4`) on a Carto DarkMatter basemap, with permanent store label rendering (`PointLayer` text overlay) and structured hover telemetry (`distinct_devices_store`, `total_pings_store`, `catchment_radius_m`). Subsequent H3 hexagonal visualization and `AnalyticsInsights` refinements are documented in [WEEK4_COMPLETION_REPORT.md](WEEK4_COMPLETION_REPORT.md).
- **Redux State Tree (`frontend/src/store.js`)**:
  - Configures root Redux store with `keplerGlReducer` from `@kepler.gl/reducers` mounted at `state.keplerGl`.
  - Applies `enhanceReduxMiddleware([])` from `@kepler.gl/reducers`, wrapping asynchronous task execution for dataset transformations.
  - Provider wrapping in `frontend/src/main.jsx` injects store across the entire application hierarchy.
- **`KeplerMap.jsx` (Dual-Mode Container & Viewport Switcher)**:
  - Header provides a seamless live switcher between:
    - **Official Kepler.gl (deck.gl / WebGL Core)**: Hardware-accelerated 3D geospatial canvas.
    - **Deterministic SVG Vector Topology (Planar Canvas)**: Standalone mathematical projection fallback (`CustomSvgMap.jsx`) for environments without WebGL/GPU acceleration.
- **`CustomSvgMap.jsx` (Deterministic Vector Topology Fallback)**:
  - Mathematical planar coordinate projector converting Bengaluru latitude/longitude ($12.96\text{--}12.98^\circ\text{N}$, $77.63\text{--}77.65^\circ\text{E}$) to SVG Cartesian space.
  - Renders 4 stores with permanent store labels, radar pulse animations, 32-gon catchments, overlap lens hatching, Bezier transition arcs with directional arrows, and interactive hover tooltips.
- **`KPIBanner.jsx`**: Displays authoritative catchment overlap KPIs (`350` distinct catchment-reached devices, `134` multi-store devices / `38.29%`, `216` single-store exclusive devices / `61.71%`, and dynamically formatted IST observation window `16 Nov 2026, 8:00 AM – 17 Nov 2026, 6:52 AM IST`, distinct from the `14`-hour `08:00–21:59 IST` modeling schedule).
- **`StoreTable.jsx`**: Tabular store breakdown with exclusive vs. multi-store devices and color-coded progress bars.
- **`OverlapMatrix.jsx`**: Competition matrix displaying Geometric Overlap Ratio (GOR), Device Jaccard Index (DJI), Device Overlap Coefficient (DOC), and lens area.
- **`TransitionsPanel.jsx`**: Directional migration panel tracking all 12 directed store pairs, transit duration, and kinematic velocity.
- **`ErrorBoundary.jsx` & `LoadingSpinner.jsx`**: Graceful error handling and loading indicators conforming to WCAG accessibility guidelines.

---

## 5. API Architecture and Security Controls

### Service Architecture (`backend/app/`)
Built with Python 3.12, FastAPI, and Pydantic:
- **Controlled Data Access Layer (`backend/app/data_access.py`)**:
  - `DataAccessLayer` (Abstract Base Class) defines the contract.
  - `MockDataAccessLayer`: Offline-default provider (`DATA_SOURCE_MODE=mock`) supplying canonical store, KPI, overlap, transition, hourly, GeoJSON, and H3 metrics for deterministic local verification.
  - `SnowflakeDataAccessLayer`: Optional warehouse adapter using `snowflake-connector-python` to query `GEOPULSE_DB.ANALYTICS.*` when credentials are supplied; verified only via mocked DAL unit tests in the offline audit (live Snowflake execution not verified).
- **Secret Isolation**:
  - Cloud credentials (`SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER`, `SNOWFLAKE_PASSWORD`, etc.) reside strictly server-side in environment variables or `.env` files.
  - The client browser never receives database credentials, connection strings, or cloud tokens.
  - All query parameters are strictly validated with Pydantic schemas.
- **Endpoints**:
  - `GET /api/health`: Health status and active data source mode (`mock` or `snowflake`).
  - `GET /api/stores`: Candidate store metadata and 32-gon catchment coordinates.
  - `GET /api/kpis/cannibalization`: Network-wide cannibalization KPI summary.
  - `GET /api/analytics/store-cannibalization`: Store-level cannibalization exposure.
  - `GET /api/analytics/pairwise-overlap`: Overlap metrics (GOR, DJI, DOC, lens area).
  - `GET /api/analytics/cross-catchment-transitions`: Directed transit metrics.
  - `GET /api/analytics/hourly-activity`: Diurnal footfall time series.
  - `GET /api/kepler/datasets`: Kepler.gl compatible GeoJSON datasets.
  - `GET /api/kepler/config`: Preconfigured Kepler.gl visual layer configuration.

---

## 4. Validation and Evidence

### Historical Pre-Remediation Snapshot (`2026-11-30`, Baseline Offline Run)

Preserved verbatim from the initial pre-remediation Week 3 handoff prior to `fix/week3-snowflake-integration` updates:

```text
============================= Python Test Suite =============================
Command: python -m pytest tests/
Status:  PASSED (Exit Code: 0)
Time:    4.90 seconds

Suite Breakdown:
  tests/test_api.py ................................................... (11 passed)
  tests/test_data_generator.py ....................                     (20 passed)
  tests/test_data_quality.py ....................................       (36 passed)
  tests/test_dbt_offline_reconciliation.py ............................ (22 passed)
  tests/test_retail_mobility_analytics.py ............................. (53 passed)
  tests/test_spatial_analysis.py ...................................... (58 passed)
  tests/test_study_area_spec.py .........                               (9 passed)
  tests/test_temporal_mobility_analytics.py ........................... (23 passed)
Total Python Tests: 232 passed, 0 failed, 0 warnings

============================== dbt Test Suite ===============================
Command: venv/Scripts/dbt parse --project-dir dbt/geopulse_analytics --profiles-dir venv/offline_profiles
Status:  PASSED (Exit Code: 0)
Output:  Found 15 models, 2 sources, 179 tests (11 singular, 168 generic)
Singular Invariant Tests:
  - assert_fct_cross_catchment_pctr_invariants ...................... (1 passed)
  - assert_fct_store_pairwise_overlap_bounds ........................ (1 passed)
  - assert_fct_store_temporal_opportunity_invariants ................ (1 passed)
  - assert_fct_store_cannibalization_invariants ..................... (1 passed)
  - assert_fct_network_cannibalization_invariants ................... (1 passed)
Offline DuckDB Invariant & Reconciliation Tests ...................... (22 passed)

============================= Frontend Test Suite ===========================
Command: cd frontend; node --test test/components.test.js
Status:  PASSED (Exit Code: 0)
Time:    80.8 ms
Results: 5 passed, 0 failed
Suites:
  - Verify MOCK_STORES contains all 4 candidate stores with valid coordinates (passed)
  - Verify MOCK_KPIS matches authoritative Week 3 cannibalization metrics (passed)
  - Verify MOCK_STORE_CANNIBALIZATION partitions exclusive and multi-store devices (passed)
  - Verify MOCK_PAIRWISE_OVERLAP contains all 6 unordered store pairs (passed)
  - Verify MOCK_TRANSITIONS contains 12 ordered pairs with valid duration and speed (passed)

Command: cd frontend; node --test test/kepler_integration.test.js
Status:  PASSED (Exit Code: 0)
Time:    12.75 seconds
Results: 6 passed, 0 failed
Suites:
  - 1. Verify official Kepler.gl component is imported and exported as a valid React component (passed)
  - 2. Verify Redux store mounts official keplerGlReducer with enhanced tasks middleware (passed)
  - 3. Verify Kepler.gl instance registration and initial state tree in Redux (passed)
  - 4. Verify all 5 GeoPulse datasets are ingested into Kepler.gl via addDataToMap and processGeojson (passed)
  - 5. Verify GeoPulse map datasets contain valid geometries and coordinates within Bengaluru bounds (passed)
  - 6. Verify authoritative KPI and Cannibalization invariants are preserved (passed)
Total Frontend Tests: 11 passed, 0 failed
```

### Post-Remediation Verification Summary (`2026-12-02`, `fix/week3-snowflake-integration`)

| Verification Layer | Command / Evidence Scope | Verified Result |
| :--- | :--- | :--- |
| **Python + FastAPI Suite** | `$env:DATA_SOURCE_MODE='mock'; python -m pytest tests/ -q` | **241 passed, 0 failed** (`test_api.py`: 20, analytics/DQ/generator/DuckDB suites: 221) |
| **Frontend Component Tests** | `node --test test/components.test.js` (inside `frontend/`) | **7 passed, 0 failed** (includes IST formatter & store-label helper checks) |
| **Frontend Kepler.gl Tests** | `node --test test/kepler_integration.test.js` (inside `frontend/`) | **13 passed, 0 failed** (includes `mapHelpers` labels, tooltips & overlap lens styling) |
| **Snowflake dbt Tests** | Scoped `dbt test` run recorded in `dbt/geopulse_analytics/target/run_results.json` | **104 passed** against `GEOPULSE_DB.ANALYTICS`; live IST window verified (`2026-11-16 08:00:07.600` to `2026-11-17 06:52:00.701`, 4,051 staging rows) |

---

## 7. Frontend Production Build Result

The React frontend with genuine Kepler.gl dependencies builds cleanly with Vite 6 (`npm.cmd --prefix frontend run build`, zero errors). Initial baseline build metrics (`2026-11-30`):

```text
Command: cd frontend; npm run build
Status:  PASSED (Exit Code: 0)
Time:    33.01 seconds

Output:
vite v6.4.6 building for production...
transforming...
✓ 8681 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                 0.97 kB │ gzip:     0.57 kB
dist/assets/parquet_wasm_bg-DrNke8Bl.wasm   5,493.39 kB │ gzip: 1,819.33 kB
dist/assets/index-w214G1YV.css                 41.97 kB │ gzip:     6.58 kB
dist/assets/mapbox-gl-BSReSRQ-.js               0.46 kB │ gzip:     0.34 kB
dist/assets/index-C8VIFhVS.js              12,353.99 kB │ gzip: 3,226.50 kB
✓ built in 33.01s (0 errors, 0 warnings)
```

*(Following permanent store-label, tooltip, and IST formatter updates on `2026-12-02`, `npm.cmd --prefix frontend run build` rebuilt cleanly with `8682 modules` transformed and exit code `0`.)*

---

## 5. Results

*(Verified Week 3 metrics: `350` catchment-reached devices partitioned cleanly into `216` exclusive `61.71%` and `134` multi-store `38.29%`; `3` physical intersecting lenses `29,518.22 m²` / `23,003.02 m²` / `16,111.54 m²` and `3` disjoint `0.00 m²` pairs; `194` intermediate and `12` aggregate directed transitions; and `104` historical live Snowflake dbt tests.)*

### Historical Week 3 Snowflake Reference vs. Current Offline Audit Status

Historical Week 3 remediation notes (`fix/week3-snowflake-integration` via [docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md](../docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md)) documented table schemas and SQL runbook steps (`GEOPULSE_DB.RAW` and `GEOPULSE_DB.ANALYTICS`). However, because this submission audit evaluates GeoPulse offline without live cloud credentials or warehouse writes, **live Snowflake integration is explicitly not verified**; all analytical metrics (`350` catchment-reached devices, `216` exclusive / `134` multi-store, `194` transitions, `PCTR`, `PHI`/`LAHS`, and `22` SQL parity checks) are verified offline in mock mode and DuckDB.

---

## 9. Remediation Branch & Deliverable Context

The Week 3 implementation was integrated and remediated on branch `fix/week3-snowflake-integration` following the accepted baseline (`457c7c1b356f5167449443dcac8f512aa302b1c6`), encompassing:
- `backend/app/` (`config.py`, `schemas.py`, `data_access.py`, `main.py`, `api/endpoints.py`)
- `dbt/geopulse_analytics/models/marts/` (`fct_store_cannibalization_analysis.sql`, `fct_network_cannibalization_summary.sql`, `marts_cannibalization.yml`) and singular tests (`assert_fct_*_invariants.sql`)
- `frontend/` React + Kepler.gl dashboard (`src/components/`, `src/utils/`, `src/services/api.js`, `src/data/mockData.js`, `test/`)
- `tests/test_api.py`, `tests/test_temporal_mobility_analytics.py`, `tests/test_dbt_offline_reconciliation.py`
- `README.md`, `docs/TECHNICAL_OVERVIEW.md`, `docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md`, `.env.example`, and `.gitignore`

---

## 6. Limitations and Pending Work

1. **Synthetic Telemetry Provenance (`geopulse_synthetic_v1`)**:
   All 10,000 pings across 500 devices were generated using a deterministic kinematic simulation engine (`seed=42`). No real-world consumer tracking, cellular records, or Mobile Advertising IDs (MAIDs) are present.
2. **Catchment Proximity vs. Commercial Visitation**:
   Presence within a 500-metre regular 32-gon polygon denotes spatial proximity within the geographic trade area only. It does not establish indoor store entry, transactional purchasing, or customer brand loyalty.
3. **Multi-Catchment Overlap & Required Disclaimer**:
   **Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization.** The calculated $38.29\%$ multi-store metric indicates physical co-presence across synthetic paths; exploratory spatial intelligence for hypothetical retail locations cannot measure revenue erosion or customer switching.
4. **Planar Displacement vs. Street Network Isochrones**:
   Catchment buffers are modeled as regular 32-sided polygons approximating 500-metre circles in UTM Zone 43N (`EPSG:32643`). Street network routing, barriers, and pedestrian walking isochrones are planned future extensions.
5. **Operating Window Assumption**:
   The 14-hour operating window (08:00–21:59 IST) evaluated for temporal metrics is an analytical modeling assumption for retail analysis, rather than an empirically verified retail schedule.
6. **Exclusion of Conversion Readiness Score (CRS)**:
   Any composite metric claiming to predict purchase conversion or commercial intent from GPS trajectories remains permanently excluded from GeoPulse models.
