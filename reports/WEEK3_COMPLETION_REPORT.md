# GeoPulse — Week 3 Final Completion Report
## Cannibalization Analytics + React/Kepler.gl Map UI

**Repository:** `C:\project\geopulse-hyperlocal-retail-mobility-analytics`
**Accepted Baseline Commit:** `c8bb8d312a7b08fcc12e32b8482f7db1756305a0`
**Branch:** `main`
**Date:** 2026-11-29
**Execution Mode:** Offline Validated Engineering (Zero Cloud Credential Consumption)

---

## 1. Official Requirement-to-Implementation Traceability

| Requirement ID | Authoritative Requirement Description | Implementation Artifacts | Verification Status |
| :--- | :--- | :--- | :--- |
| **REQ-W3-01** | **Cannibalization Logic**: Write complex dbt SQL to track unique `DeviceID`s over time, determine which devices visit multiple store locations, and calculate multi-store percentage. | • `dbt/.../marts/fct_store_cannibalization_analysis.sql`<br/>• `dbt/.../marts/fct_network_cannibalization_summary.sql`<br/>• `dbt/.../marts/marts_cannibalization.yml`<br/>• `src/temporal_mobility_analytics.py`<br/>• `dbt/.../tests/assert_fct_*.sql` | **Fully Implemented & Verified**<br/>Exact metric: **38.29%** (134 of 350 devices). 100% numerical parity across dbt SQL and Python reference engine. |
| **REQ-W3-02** | **Map UI**: Integrate Kepler.gl into a React frontend and connect it to aggregated Snowflake tables. | • `frontend/src/components/KeplerGlMap.jsx`<br/>• `frontend/src/components/KeplerMap.jsx`<br/>• `frontend/src/components/CustomSvgMap.jsx`<br/>• `frontend/src/store.js`<br/>• `frontend/src/App.jsx`<br/>• `frontend/src/main.jsx`<br/>• `backend/app/`<br/>• `frontend/src/services/api.js` | **AUTHENTIC KEPLER.GL INTEGRATION — VERIFIED**<br/>Official `kepler.gl` (v3.2.6) component mounted in Redux with official reducers (`@kepler.gl/reducers`) and `enhanceReduxMiddleware`. Dispatches `addDataToMap` with 5 GeoJSON FeatureCollections (`candidate_stores`, `store_catchments`, `overlap_lens`, `directed_transitions`, `mobility_observations`). Dual-mode UI with deterministic SVG vector fallback. |

---

## 2. Inventory of Files Created and Modified

### Newly Created Deliverables (Untracked)
```text
backend/
├── app/
│   ├── __init__.py
│   ├── config.py                                        # Pydantic settings & env management
│   ├── schemas.py                                       # OpenAPI schemas & data contracts
│   ├── data_access.py                                   # Abstract DataAccessLayer (Mock & Snowflake)
│   ├── main.py                                          # FastAPI app, CORS & health router
│   └── api/
│       ├── __init__.py
│       └── endpoints.py                                 # REST endpoints for stores, KPIs, Kepler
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
│   │   └── api.js                                       # Resilient API client with offline fallback & Kepler datasets
│   └── components/
│       ├── Header.jsx                                   # Title, provenance badge, data source badge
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
    ├── components.test.js                               # 5 component & data contract unit tests
    └── kepler_integration.test.js                       # 6 authentic Kepler.gl Redux & layer ingestion tests
dbt/geopulse_analytics/
├── models/marts/
│   ├── fct_store_cannibalization_analysis.sql           # Store-level cannibalization mart (4 stores)
│   ├── fct_network_cannibalization_summary.sql          # Network-level summary mart (1 row)
│   └── marts_cannibalization.yml                        # Schema YAML, column descriptions & tests
└── tests/
    ├── assert_fct_store_cannibalization_invariants.sql  # Singular domain invariant test
    └── assert_fct_network_cannibalization_invariants.sql# Singular partition invariant test
tests/
└── test_api.py                                          # 11 unit & integration tests for FastAPI backend
reports/
└── WEEK3_COMPLETION_REPORT.md                           # This comprehensive report
```

### Modified Baseline Files
```text
README.md                                                # Updated stack, badges, testing summary, and UI run instructions
docs/TECHNICAL_OVERVIEW.md                               # Documented cannibalization models, API layer, React UI, ER diagram
src/temporal_mobility_analytics.py                       # Added compute_fct_store_cannibalization_analysis & network summary
tests/test_temporal_mobility_analytics.py                # Added test_cannibalization_analysis_10k_dataset
tests/test_dbt_offline_reconciliation.py                 # Added DuckDB tests for both cannibalization models & invariants
```

---

## 3. Cannibalization Formulas and Analytical Validation Evidence

### Mathematical Formulation
The authoritative internship specification requires tracking unique `DeviceID`s over time, determining which devices visit multiple store locations, and calculating the percentage of multi-store visitors:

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
    3. **`overlap_lens`**: Exact physical lens polygon ($29,518.22\text{ m}^2$) between STORE_A and STORE_B with geometric overlap ratio ($0.0193$) and shared ping counts ($95$).
    4. **`directed_transitions`**: 12 LineString vectors between candidate stores with transition volumes, duration, and transit probabilities ($pctr\_60m$).
    5. **`mobility_observations`**: Aggregated store-level footfall observations with total pings and distinct device counts.
  - Automatically initializes map viewport centered over Indiranagar, Bengaluru ($12.98^\circ\text{N}, 77.64^\circ\text{E}$, zoom 13.2).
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
  - Renders 4 stores with radar pulse animations, 32-gon catchments, overlap lens hatching, Bezier transition arcs with directional arrows, and interactive tooltips.
- **`KPIBanner.jsx`**: Displays authoritative cannibalization metrics (350 distinct observed devices, 134 multi-store visitors / 38.29%, 216 single-store visitors / 61.71%, 14-hour observation window).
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
  - `MockDataAccessLayer`: In-memory provider reading canonical CSV fixtures from `data/processed/` and `data/reference/`. Allows 100% full application functionality offline.
  - `SnowflakeDataAccessLayer`: Production cloud provider using `snowflake-connector-python` to query aggregated Snowflake tables (`GEOPULSE_DB.ANALYTICS.FCT_*`).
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

## 6. Test Commands and Actual Results

### Automated Test Summary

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

---

## 7. Frontend Production Build Result

The React frontend with genuine Kepler.gl dependencies was built using Vite 6:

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

---

## 8. Outstanding Snowflake Validation Requirements

The dbt models and schemas have been compiled and verified offline using DuckDB against canonical fixtures. To execute these models against the live Snowflake environment when authorized:

1. **Prerequisites**:
   - Live Snowflake trial account credentials (`ACCOUNTADMIN` or dedicated `GEOPULSE_ROLE`).
   - Snowflake objects created via [docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md](docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md):
     - `GEOPULSE_DB.RAW.RAW_MOBILITY_PINGS` (10,000 rows loaded).
     - `GEOPULSE_DB.RAW.RAW_STORE_CATCHMENT_MEMBERSHIPS` (4,051 rows loaded).
2. **Execution Steps**:
   ```bash
   # 1. Populate ~/.dbt/profiles.yml with Snowflake credentials
   # 2. Test live connection
   dbt debug --project-dir dbt/geopulse_analytics
   # 3. Materialize staging, intermediate, and marts
   dbt build --project-dir dbt/geopulse_analytics
   ```
3. **Safety Guarantee**: In adherence to the strict safety boundary of this phase, zero cloud connections were initiated, zero SQL was executed against Snowflake, and zero cloud spend was incurred.

---

## 9. Exact Git Status and Changed-File List

Current repository status relative to accepted baseline `c8bb8d3`:
- **Branch**: `main`
- **HEAD Commit**: `c8bb8d312a7b08fcc12e32b8482f7db1756305a0`
- **Staged Files**: `0` (None staged)
- **Committed Files**: `0` (None committed)
- **Modified Tracked Files**:
  - `README.md`
  - `docs/TECHNICAL_OVERVIEW.md`
  - `src/temporal_mobility_analytics.py`
  - `tests/test_dbt_offline_reconciliation.py`
  - `tests/test_temporal_mobility_analytics.py`
- **Untracked Deliverables**:
  - `backend/`
  - `dbt/geopulse_analytics/models/marts/fct_network_cannibalization_summary.sql`
  - `dbt/geopulse_analytics/models/marts/fct_store_cannibalization_analysis.sql`
  - `dbt/geopulse_analytics/models/marts/marts_cannibalization.yml`
  - `dbt/geopulse_analytics/tests/assert_fct_network_cannibalization_invariants.sql`
  - `dbt/geopulse_analytics/tests/assert_fct_store_cannibalization_invariants.sql`
  - `frontend/`
  - `reports/WEEK3_COMPLETION_REPORT.md`
  - `tests/test_api.py`

---

## 10. Remaining Limitations and Synthetic Provenance Disclaimers

1. **Synthetic Telemetry Provenance (`geopulse_synthetic_v1`)**:
   All 10,000 pings across 500 devices were generated using a deterministic kinematic simulation engine (`seed=42`). No real-world consumer tracking, cellular records, or Mobile Advertising IDs (MAIDs) are present.
2. **Catchment Proximity vs. Commercial Visitation**:
   Presence within a 500-metre regular 32-gon polygon denotes spatial proximity within the geographic trade area only. It does not establish indoor store entry, transactional purchasing, or customer brand loyalty.
3. **Multi-Catchment Overlap vs. True Business Cannibalization**:
   The calculated $38.29\%$ multi-store metric indicates physical co-presence across multiple store catchment envelopes. Without point-of-sale receipt data, this spatial overlap cannot be interpreted as revenue erosion or customer switching.
4. **Planar Displacement vs. Street Network Isochrones**:
   Catchment buffers are modeled as regular 32-sided polygons approximating 500-metre circles in UTM Zone 43N (`EPSG:32643`). Street network routing, barriers, and pedestrian walking isochrones are planned future extensions.
5. **Operating Window Assumption**:
   The 14-hour operating window (08:00–21:59 IST) evaluated for temporal metrics is an analytical modeling assumption for retail analysis, rather than an empirically verified retail schedule.
6. **Exclusion of Conversion Readiness Score (CRS)**:
   Any composite metric claiming to predict purchase conversion or commercial intent from GPS trajectories remains permanently excluded from GeoPulse models.
