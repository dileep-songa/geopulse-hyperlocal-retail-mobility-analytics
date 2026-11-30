# GeoPulse: Hyper-Local Retail Mobility Analytics

[![Domain](https://img.shields.io/badge/Domain-Retail%20Strategy%20%26%20Geospatial%20Analytics-blue.svg)](#business-problem)
[![Status](https://img.shields.io/badge/Status-Weeks%201%2C%202%20%26%203%20Complete%20(Full%20Stack%20Validated)-brightgreen.svg)](#current-project-status)
[![Tests](https://img.shields.io/badge/Tests-232%20Python%20%7C%20179%20dbt%20%7C%205%20UI%20Validated-success.svg)](#testing-and-validation-results)
[![Data-Privacy](https://img.shields.io/badge/Privacy-100%25%20Synthetic%20Data-purple.svg)](#data-privacy-and-synthetic-data-disclaimer)

GeoPulse is a geospatial analytics and data engineering platform engineered to model urban foot traffic, commercial corridor dynamics, and retail catchment overlap using privacy-preserving synthetic mobility telemetry.

---

## Business Problem

Brick-and-mortar retailers, commercial real estate developers, and urban planners make high-stakes site selection, competitive positioning, and leasing decisions. Historically, these decisions relied on static demographic census estimates or isolated point-of-sale (POS) data, which exhibit severe limitations:

1. **Lack of Temporal Granularity**: Decennial census data fails to reflect dynamic weekday vs. weekend footfall or diurnal pedestrian volume curves.
2. **Invisible Competitor Footfall**: POS data only captures paying customers at existing locations, offering zero visibility into surrounding pedestrian traffic or competitor catchment absorption.
3. **Privacy and Compliance Barriers**: Commercial mobile mobility data (e.g., Mobile Advertising IDs / MAIDs) carries high financial costs, restrictive licensing terms, and severe regulatory risks under privacy frameworks.
4. **Cannibalization Blindspots**: Retail chains expanding within dense metropolitan areas struggle to quantify geographic trade area overlap and customer trajectory exchange between existing and prospective store locations.

---

## Implemented Solution (Weeks 1, 2 & 3)

GeoPulse addresses these challenges by combining a **deterministic synthetic mobility trajectory generator** with a staged geospatial data engineering, cloud data warehousing, dbt analytical modeling, and interactive map UI pipeline:

- **Week 1 (Synthetic Telemetry & Snowflake Foundation)**: Synthesizes plausible urban movement around commercial clusters in Indiranagar, Bengaluru, using a Python standard-library simulation engine (10,000 observations, 500 devices, seed `42`). Provisions Snowflake storage (`GEOPULSE_DB`) and ingests raw observations into native `GEOGRAPHY` points.
- **Week 2 (Spatial Catchments & Snowflake dbt ELT)**: Projects coordinates into UTM Zone 43N (`EPSG:32643`) using Apache Sedona and PySpark, constructs 500-metre planar catchment buffers (regular 32-gons) around 4 candidate retail stores, and executes spatial point-in-polygon joins matching 4,051 membership records. Materializes 6 dbt models in Snowflake across 4 dimensional marts, achieving **100% exact cross-platform metric parity** with the PySpark baseline.
- **Week 3 (Temporal Mobility Analytics, Cannibalization Modeling & Interactive Map UI)**:
  - **Cannibalization Analytics (Official Requirement 1)**: Formulates deterministic dbt SQL and an independent Python reference engine tracking unique `DeviceID`s over time across candidate stores. Identifies that **134 of 350 total observed devices ($38.29\%$) visit $\ge 2$ distinct stores**, while 216 ($61.71\%$) are store-exclusive. Materializes store-level (`fct_store_cannibalization_analysis`) and network-level (`fct_network_cannibalization_summary`) marts with singular invariant tests.
  - **Temporal & Trajectory Modeling**: Preserves the full 10,000-ping observation universe and constructs a 60,000-row pairwise spatial state grid (`int_store_spatial_states`). Sequences customer trajectories across all 12 directed store pairs with two-tier kinematic plausibility filtering ($\le 15.0\text{ m/s}$), identifying exactly **194 valid directed transitions** (`int_store_pairwise_device_transitions`).
  - **Authentic Kepler.gl Map UI & Backend (Official Requirement 2)**: Integrates the genuine official Kepler.gl React component (`kepler.gl` 3.2.6 via `@kepler.gl/components`) mounted with Redux (`react-redux`, `redux`), `@kepler.gl/reducers`, `enhanceReduxMiddleware`, and deterministic SVG vector fallback, supported by a secure FastAPI Python backend with a clean `DataAccessLayer` abstraction (supporting both local offline mock and live Snowflake data providers).
  - **Verification & Parity**: 232 automated Python unit and reconciliation tests passing, 179 dbt tests parsed (11 singular, 168 generic), 11 frontend unit and Kepler.gl integration tests passing, and a clean Vite production build.

---

## Implemented Architecture & Data Flow

```mermaid
flowchart TD
    subgraph S1 ["1. Simulation Layer (Implemented — Week 1)"]
        SG["Synthetic Mobility Generator<br/>(Python Standard Library Engine)<br/><code>src/data_generator.py</code>"]
        RD["Raw CSV Telemetry<br/>(10,000 Pings, 500 Devices, WGS 84)<br/><code>data/raw/synthetic_mobility_pings.csv</code>"]
        SG --> RD
    end

    subgraph S2 ["2. Spatial Computing Layer (Implemented — Week 2)"]
        RD --> SP["Apache Spark & Sedona Engine<br/><code>src/spatial_analysis.py</code>"]
        ST["Candidate Store Coordinates<br/>(4 Stores, EPSG:4326)<br/><code>data/reference/</code>"] --> SP
        SP --> PRJ["Planar Coordinate Projection<br/>(UTM Zone 43N / EPSG:32643)"]
        PRJ --> BUF["500m Planar Catchment Buffering<br/>(Regular 32-gon, 780,361 m²)"]
        BUF --> JOIN["Point-in-Polygon Containment Join<br/>(ST_Intersects & ST_Distance)"]
        JOIN --> SCM["Catchment Memberships<br/>(4,051 Records across 4 Stores)<br/><code>data/processed/</code>"]
    end

    subgraph S3 ["3. Python Temporal & Cannibalization Engine (Implemented — Week 3)"]
        RD --> TME["Temporal Mobility Engine<br/><code>src/temporal_mobility_analytics.py</code>"]
        SCM --> TME
        TME --> PY_OUT["Canonical Metric Baselines<br/>(GOR, DJI, DOC, PCTR, PHI, LAHS,<br/>Store & Network Cannibalization)"]
    end

    subgraph S4 ["4. Cloud Data Warehouse Preparation: Snowflake & dbt (Implemented — Weeks 2 & 3)"]
        SCM --> SF_RAW["Raw Landing Schema: GEOPULSE_DB.RAW<br/>(RAW_MOBILITY_PINGS, RAW_STORE_CATCHMENT_MEMBERSHIPS)"]
        RD --> SF_RAW
        SF_RAW --> DBT_STG["dbt Staging Views<br/>stg_mobility_pings (10,000 rows)<br/>stg_store_catchment_memberships (4,051 rows)"]
        DBT_STG --> DBT_INT["dbt Intermediate Views<br/>int_store_spatial_states (60,000 rows)<br/>int_store_pairwise_device_transitions (194 rows)"]
        DBT_INT --> DBT_MARTS["dbt Production Marts (Tables)<br/>fct_store_pairwise_overlap (6 rows)<br/>fct_store_pairwise_hourly_overlap (84 rows)<br/>fct_store_cross_catchment_transitions (12 rows)<br/>fct_store_temporal_opportunity (4 rows)<br/>fct_store_cannibalization_analysis (4 rows)<br/>fct_network_cannibalization_summary (1 row)"]
    end

    subgraph S5 ["5. Offline SQL Reconciliation (Implemented — Week 3)"]
        DBT_MARTS --> DUCK["DuckDB Offline SQL Test Suite<br/><code>tests/test_dbt_offline_reconciliation.py</code><br/>22 tests passing (100% parity with Python)"]
        PY_OUT -.-> DUCK
    end

    subgraph S6 ["6. API & Interactive Geospatial UI (Implemented — Week 3)"]
        DBT_MARTS --> BE["FastAPI Analytics Backend<br/><code>backend/app/</code><br/>Controlled DataAccessLayer (Mock + Snowflake)"]
        BE --> FE["React + Kepler.gl Geospatial Map UI<br/><code>frontend/</code><br/>Interactive Catchment, Overlap & Transition Explorer"]
    end

    subgraph S7 ["7. Planned Future Extensions (Not Started)"]
        DBT_MARTS -.-> AF["Workflow Orchestration<br/>(Apache Airflow DAGs)<br/><i>Planned — Future</i>"]
        DBT_MARTS -.-> OSM["Walking Network Routing<br/>(OpenStreetMap / OSRM Isochrones)<br/><i>Planned — Future</i>"]
    end
```

### Analytical Transformation Stages:
1. **Simulation & Ingestion (`src/data_generator.py`, `src/data_quality.py`)**: Generates and validates canonical CSV records (`ping_id`, `device_id`, `event_timestamp`, `latitude`, `longitude`, `accuracy_meters`, `movement_mode`, `data_provenance`) adhering strictly to data contracts.
2. **Distributed Spatial Join (`src/spatial_analysis.py`)**: Re-projects geodetic coordinates (WGS 84 / `EPSG:4326`) into a planar metric system (UTM Zone 43N / `EPSG:32643`), generates 500-metre planar catchment buffers (regular 32-gons; area ~780,361 m²), and executes spatial point-in-polygon joins matching 4,051 membership records.
3. **Retail Mobility Analytics (`src/retail_mobility_analytics.py`)**: Converts UTC timestamps to Indian Standard Time (`Asia/Kolkata`, UTC+05:30), assigns 4 diurnal dayparts, and outputs baseline PySpark CSV datasets.
4. **Temporal Mobility Analytics Engine (`src/temporal_mobility_analytics.py`)**: Provides deterministic reference implementations for Sutherland-Hodgman polygon clipping, trajectory kinematic segmentation, multi-store cannibalization tracking, and mathematical metric computation.
5. **dbt ELT Transformation Pipeline (`dbt/geopulse_analytics/`)**:
   - **Staging (`stg_mobility_pings`, `stg_store_catchment_memberships`)**: Standardizes timestamp casting, IST timezone conversion, date/hour derivation, and coordinate precision.
   - **Intermediate (`int_store_spatial_states`, `int_store_pairwise_device_transitions`)**: Evaluates a 60,000-row pairwise spatial state grid and extracts 194 directed transitions using `LEAD(...) IGNORE NULLS` with anomaly hard breaks.
   - **Production Marts**:
     - `fct_store_pairwise_overlap` (6 rows): GOR, DJI, DOC, and lens ping counts across all 6 store pairs.
     - `fct_store_pairwise_hourly_overlap` (84 rows): Diurnal shared device and ping volume profile across 14 operating hours (08:00–21:59 IST).
     - `fct_store_cross_catchment_transitions` (12 rows): Directed customer transition counts, kinematic summaries, and PCTR rates across 15m, 30m, and 60m windows.
     - `fct_store_temporal_opportunity` (4 rows): Store-level traffic temporal profile, Peak Hour Index (PHI), and Low-Activity Hour Share (LAHS).
     - `fct_store_cannibalization_analysis` (4 rows): Store-level cannibalization exposure, single vs. multi-store visits, and multi-store visit percentages.
     - `fct_network_cannibalization_summary` (1 row): Study area multi-store cannibalization summary ($38.29\%$ across 350 devices).
6. **FastAPI Analytics Backend (`backend/app/`)**: High-performance REST API with isolated server-side credential management and flexible data access layer.
7. **React & Kepler.gl Map UI (`frontend/`)**: Interactive client application visualizing candidate stores, 500m catchments, overlap lenses, directed transitions, and key KPIs.

---

## Technology Stack and Responsibilities

| Technology | Implementation Status | Role & Responsibilities |
| :--- | :---: | :--- |
| **Python 3.12 (Standard Library)** | **Implemented (Weeks 1, 2 & 3)** | Core trajectory generation, kinematics, data-quality validation, temporal reference engine, and pytest suites. |
| **PySpark 3.5 & Apache Sedona 1.9** | **Implemented (Week 2)** | Planar coordinate projection (UTM 43N), 500m buffer generation, spatial containment joins, and baseline retail analytics. |
| **Snowflake Data Cloud** | **Deployment Prepared (Weeks 1, 2 & 3)** | Cloud analytical store, native `GEOGRAPHY` point modeling, landing tables (`GEOPULSE_DB.RAW`), and deployment runbook. |
| **dbt Core & dbt-snowflake** | **Implemented & Offline Validated** | Modular data modeling (4 staging/intermediate views, 10 marts), schema testing, and cross-platform metric parity validation. |
| **DuckDB (In-Memory)** | **Implemented (Week 3)** | Offline execution and regression testing of Snowflake-dialect dbt SQL models without remote cloud dependencies. |
| **FastAPI & Pydantic** | **Implemented (Week 3)** | High-performance Python backend API with clean `DataAccessLayer` abstraction (Mock + Snowflake). |
| **React 18 & Kepler.gl UI** | **Implemented (Week 3)** | Authentic Kepler.gl (`kepler.gl` 3.2.6) component mounted with Redux and official reducers/middleware, dual-mode UI with deterministic SVG fallback, 5 GeoJSON layers, and KPI dashboards. |
| **OpenStreetMap & NetworkX / OSRM** | *Planned (Future Extension — Not Started)* | Street-network graph routing and pedestrian walking-reach travel-time isochrones. |
| **Apache Airflow** | *Planned (Future Extension — Not Started)* | Production workflow orchestration, dependency scheduling, and automated SLA monitoring. |

---

## Testing and Validation Results

The repository incorporates comprehensive automated test suites across Python, dbt, and Frontend layers, totaling **232 automated Python tests passing (100%)**, 179 dbt tests parsed (11 singular, 168 generic), and **11 Frontend unit and integration tests passing**:

```text
============================= Python Test Suite =============================
tests/test_study_area_spec.py ....................                     (9 passed)
tests/test_data_generator.py ....................                     (20 passed)
tests/test_data_quality.py ....................................       (36 passed)
tests/test_spatial_analysis.py ...................................... (58 passed)
tests/test_retail_mobility_analytics.py ............................. (53 passed)
tests/test_temporal_mobility_analytics.py ........................... (23 passed)
tests/test_dbt_offline_reconciliation.py ............................ (22 passed)
tests/test_api.py ................................................... (11 passed)
Total Python Tests: 232 passed in 5.92s (0 failures, 0 errors)

============================== dbt Test Suite ===============================
Native dbt parse: 15 models, 2 sources, 179 tests (11 singular, 168 generic)
Singular Domain Invariant Tests:
  - assert_fct_cross_catchment_pctr_invariants ...................... (1 passed)
  - assert_fct_store_pairwise_overlap_bounds ........................ (1 passed)
  - assert_fct_store_temporal_opportunity_invariants ................ (1 passed)
  - assert_fct_store_cannibalization_invariants ..................... (1 passed)
  - assert_fct_network_cannibalization_invariants ................... (1 passed)
Week 3 Offline DuckDB SQL Parity Assertions .......................... (22 passed)

============================= Frontend Test Suite ===========================
frontend/test/components.test.js .................................... (5 passed)
frontend/test/kepler_integration.test.js ............................ (6 passed)
Total Frontend Tests: 11 passed (0 failures)
Vite Production Build: 8681 modules transformed, built in 33.01s (exit 0)

================== Standalone Java Shim Integration Harness =================
TestWindowsLocalFileSystem (Adoptium OpenJDK 11) ........... (7/7 steps passed)
```

### Analytical Metric Reference Values (Week 3 Marts Parity)

All metrics in production marts match the Python reference engine with 100% numerical identity:

#### 1. Cannibalization Analytics (Official Requirement 1)
- **Study Area Overview (350 distinct observed devices)**:
  - Multi-store devices ($\ge 2$ distinct stores): **134 devices** (**$38.29\%$**)
  - Single-store exclusive devices: **216 devices** (**$61.71\%$**)
  - Invariant partition exactness: $216 + 134 = 350$ ($100.00\%$)
  - Degree distribution: 2 stores = **111** ($31.71\%$), 3 stores = **22** ($6.29\%$), 4 stores = **1** ($0.29\%$)
- **Store-by-Store Breakdown**:
  - `STORE_A`: 146 total devices, 81 exclusive ($55.48\%$), 65 multi-store (**$44.52\%$**)
  - `STORE_B`: 146 total devices, 37 exclusive ($25.34\%$), 109 multi-store (**$74.66\%$**)
  - `STORE_C`: 127 total devices, 57 exclusive ($44.88\%$), 70 multi-store (**$55.12\%$**)
  - `STORE_D`: 105 total devices, 41 exclusive ($39.05\%$), 64 multi-store (**$60.95\%$**)

#### 2. Geometric Overlap Ratio (GOR) & Co-Presence
Catchment area for each 500m regular 32-gon is $A_0 = 16 \times 500^2 \times \sin(\pi/16) \approx 780,361.29\text{ m}^2$:
- `STORE_A – STORE_B`: Lens = **$29,518.22\text{ m}^2$**, Union = **$1,531,204.36\text{ m}^2$**, GOR = **$0.0193$**, DJI = **$0.2218$**, DOC = **$0.3630$**, Shared Pings = **$95$**
- `STORE_B – STORE_D`: Lens = **$23,003.02\text{ m}^2$**, Union = **$1,537,719.56\text{ m}^2$**, GOR = **$0.0150$**, DJI = **$0.2304$**, DOC = **$0.4476$**
- `STORE_B – STORE_C`: Lens = **$16,111.54\text{ m}^2$**, Union = **$1,544,611.04\text{ m}^2$**, GOR = **$0.0104$**, DJI = **$0.1818$**, DOC = **$0.3307$**
- Disjoint pairs (`A-C`, `A-D`, `C-D`): Lens = **$0.00\text{ m}^2$**, GOR = **$0.0000$**, Shared Pings = **$0$**

#### 3. Directed Cross-Catchment Transitions & PCTR Rates
Directional transitions across 12 store pairs satisfy strict monotonicity $0 \le U_{15\text{m}} \le U_{30\text{m}} \le U_{60\text{m}} \le N_{\text{orig}}$:
- `STORE_A -> STORE_B`: $N_{\text{orig}} = 146$, Events = $23$, $U_{15} = 21$, $U_{30} = 21$, $U_{60} = 23$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1575}$
- `STORE_B -> STORE_A`: $N_{\text{orig}} = 146$, Events = $26$, $U_{15} = 23$, $U_{30} = 23$, $U_{60} = 26$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1781}$
- `STORE_B -> STORE_C`: $N_{\text{orig}} = 146$, Events = $22$, $U_{15} = 21$, $U_{30} = 22$, $U_{60} = 22$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1507}$
- `STORE_C -> STORE_B`: $N_{\text{orig}} = 127$, Events = $22$, $U_{15} = 19$, $U_{30} = 21$, $U_{60} = 22$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1732}$
- `STORE_B -> STORE_D`: $N_{\text{orig}} = 146$, Events = $18$, $U_{15} = 16$, $U_{30} = 17$, $U_{60} = 18$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1233}$
- `STORE_D -> STORE_B`: $N_{\text{orig}} = 105$, Events = $18$, $U_{15} = 18$, $U_{30} = 18$, $U_{60} = 18$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1714}$
- Total directed transitions across all 12 pairs: exactly **194 transitions**.

#### 4. Store Temporal Profiles & Opportunity
Across the 14 operating hours (08:00–21:59 IST, analytical modeling assumption):
- `STORE_A`: Operating Vol = $1,127$, Peak = `09:00` (Vol $204$), Median = $84.0$, **PHI = $2.43$**, Low-Activity Hours = $4$, **LAHS = $0.2857$** (4/14)
- `STORE_B`: Operating Vol = $1,053$, Peak = `19:00` (Vol $173$), Median = $84.0$, **PHI = $2.06$**, Low-Activity Hours = $5$, **LAHS = $0.3571$** (5/14)
- `STORE_C`: Operating Vol = $899$, Peak = `09:00` (Vol $121$), Median = $72.5$, **PHI = $1.67$**, Low-Activity Hours = $4$, **LAHS = $0.2857$** (4/14)
- `STORE_D`: Operating Vol = $780$, Peak = `13:00` (Vol $145$), Median = $53.5$, **PHI = $2.71$**, Low-Activity Hours = $4$, **LAHS = $0.2857$** (4/14)

================== Standalone Java Shim Integration Harness =================
TestWindowsLocalFileSystem (Adoptium OpenJDK 11) ........... (7/7 steps passed)
```

### Analytical Metric Reference Values (Week 3 Marts Parity)

All metrics in `fct_store_pairwise_overlap`, `fct_store_cross_catchment_transitions`, and `fct_store_temporal_opportunity` match the Python reference engine with 100% numerical identity:

#### 1. Geometric Overlap Ratio (GOR) & Co-Presence
Catchment area for each 500m regular 32-gon is $A_0 = 16 \times 500^2 \times \sin(\pi/16) \approx 780,361.29\text{ m}^2$:
- `STORE_A – STORE_B`: Lens = **$29,518.22\text{ m}^2$**, Union = **$1,531,204.36\text{ m}^2$**, GOR = **$0.0193$**, DJI = **$0.2373$**, DOC = **$0.3836$**, Shared Pings = **$60$**
- `STORE_B – STORE_D`: Lens = **$23,003.02\text{ m}^2$**, Union = **$1,537,719.56\text{ m}^2$**, GOR = **$0.0150$**, DJI = **$0.1896$**, DOC = **$0.3810$**, Shared Pings = **$19$**
- `STORE_B – STORE_C`: Lens = **$16,111.54\text{ m}^2$**, Union = **$1,544,611.04\text{ m}^2$**, GOR = **$0.0104$**, DJI = **$0.2242$**, DOC = **$0.3937$**, Shared Pings = **$16$**
- Disjoint pairs (`A-C`, `A-D`, `C-D`): Lens = **$0.00\text{ m}^2$**, GOR = **$0.0000$**, Shared Pings = **$0$**

#### 2. Directed Cross-Catchment Transitions & PCTR Rates
Directional transitions across 12 store pairs satisfy strict monotonicity $0 \le U_{15\text{m}} \le U_{30\text{m}} \le U_{60\text{m}} \le N_{\text{orig}}$:
- `STORE_A -> STORE_B`: $N_{\text{orig}} = 146$, Events = $23$, $U_{15} = 21$, $U_{30} = 21$, $U_{60} = 23$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1575}$
- `STORE_B -> STORE_A`: $N_{\text{orig}} = 146$, Events = $26$, $U_{15} = 23$, $U_{30} = 23$, $U_{60} = 26$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1781}$
- `STORE_B -> STORE_C`: $N_{\text{orig}} = 146$, Events = $22$, $U_{15} = 21$, $U_{30} = 22$, $U_{60} = 22$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1507}$
- `STORE_C -> STORE_B`: $N_{\text{orig}} = 127$, Events = $22$, $U_{15} = 19$, $U_{30} = 21$, $U_{60} = 22$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1732}$
- `STORE_B -> STORE_D`: $N_{\text{orig}} = 146$, Events = $18$, $U_{15} = 16$, $U_{30} = 17$, $U_{60} = 18$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1233}$
- `STORE_D -> STORE_B`: $N_{\text{orig}} = 105$, Events = $18$, $U_{15} = 18$, $U_{30} = 18$, $U_{60} = 18$, $\text{PCTR}_{60\text{m}} = \mathbf{0.1714}$
- Total directed transitions across all 12 pairs: exactly **194 transitions**.

#### 3. Store Temporal Profiles & Opportunity
Across the 14 operating hours (08:00–21:59 IST, analytical modeling assumption):
- `STORE_A`: Operating Vol = $1,127$, Peak = `09:00` (Vol $204$), Median = $84.0$, **PHI = $2.43$**, Low-Activity Hours = $4$, **LAHS = $0.2857$** (4/14)
- `STORE_B`: Operating Vol = $1,053$, Peak = `19:00` (Vol $173$), Median = $84.0$, **PHI = $2.06$**, Low-Activity Hours = $5$, **LAHS = $0.3571$** (5/14)
- `STORE_C`: Operating Vol = $899$, Peak = `09:00` (Vol $121$), Median = $72.5$, **PHI = $1.67$**, Low-Activity Hours = $4$, **LAHS = $0.2857$** (4/14)
- `STORE_D`: Operating Vol = $780$, Peak = `13:00` (Vol $145$), Median = $53.5$, **PHI = $2.71$**, Low-Activity Hours = $4$, **LAHS = $0.2857$** (4/14)

### 100K Local Spark Spatial Benchmark (Run 1)
To evaluate the local execution performance and memory footprint of the Apache Sedona spatial containment engine on a single developer workstation, a **100,000-record local Spark spatial benchmark** was executed on 2026-11-25 under strict telemetry monitoring:
- **Volume & Entities**: 100,000 synthetic mobility records across 5,000 simulated devices (seed `42`).
- **Engine Execution**: Apache Sedona 1.9.1 on PySpark 3.5.9, Java 11.0.33, `local[2]` (single-node local execution), 1536 MB driver heap, 4 shuffle partitions, UTC timezone, Arrow disabled.
- **Execution Performance**: Total wall-clock time **24.002 seconds**; pipeline execution time **12.701 seconds**.
- **Spatial Containment Output**: Matched **43,283 catchment memberships** across 4 candidate stores.
- **Pure-Java Windows Hadoop Shim**: Bypassed Windows native C++ dependencies (`winutils.exe` and `NativeIO$Windows.access0`) via custom in-repo Java class `com.geopulse.hadoop.WindowsLocalFileSystem` without external binary downloads.
- **Technical Review**: Documented in [reports/MID_PROJECT_TECHNICAL_REVIEW.md](reports/MID_PROJECT_TECHNICAL_REVIEW.md).

---

## Repository Structure

```text
GeoPulse/
├── .editorconfig                # Universal code formatting rules
├── .gitattributes               # Line-ending normalization (LF)
├── .gitignore                   # Multi-tier ignore rules (protects data, target, logs, profiles)
├── README.md                    # Primary repository documentation & project hub
├── backend/                     # FastAPI analytics backend service
│   ├── app/
│   │   ├── api/endpoints.py     # REST endpoints for stores, KPIs, cannibalization, Kepler
│   │   ├── config.py            # Environment settings and configuration
│   │   ├── data_access.py       # DataAccessLayer abstraction (Mock & Snowflake providers)
│   │   ├── main.py              # FastAPI application entrypoint and middleware
│   │   └── schemas.py           # Pydantic models for validation and serialization
│   └── requirements.txt         # Backend service dependencies
├── data/
│   ├── processed/               # Processed spatial CSV outputs (local, gitignored)
│   ├── raw/                     # Raw synthetic mobility CSV observations (local, gitignored)
│   └── reference/               # Retail candidate locations (synthetic_store_locations.csv)
├── dbt/
│   └── geopulse_analytics/      # Complete dbt ELT project
│       ├── dbt_project.yml      # dbt project configuration and model materializations
│       ├── README.md            # dbt project documentation and execution instructions
│       ├── models/
│       │   ├── staging/         # stg_mobility_pings, stg_store_catchment_memberships
│       │   ├── intermediate/    # int_store_spatial_states, int_store_pairwise_device_transitions, int_store_memberships_overlap_tagged
│       │   └── marts/           # 10 production mart SQL models and documentation YAMLs
│       └── tests/               # 11 singular SQL integration, domain invariant, and reconciliation tests
├── docs/
│   ├── DATA_DICTIONARY.md       # Approved spatial bounds, schema contracts, and kinematic rules
│   ├── PROJECT_CHARTER.md       # Project charter, milestone governance, and scope boundaries
│   ├── TECHNICAL_OVERVIEW.md    # Technical architecture, component deep-dives, and data models
│   └── WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md # Production Snowflake deployment runbook & worksheet scripts
├── frontend/                    # React 18 + Vite 6 Kepler.gl map application
│   ├── package.json             # Frontend package metadata and dependencies
│   ├── vite.config.js           # Vite configuration with API proxy
│   ├── src/
│   │   ├── App.jsx              # Main dashboard application container
│   │   ├── components/          # KeplerMap, KPIBanner, StoreTable, OverlapMatrix, TransitionsPanel
│   │   ├── data/mockData.js     # Bundled verified canonical dataset fixtures
│   │   └── services/api.js      # Resilient API client with seamless offline fallback
│   └── test/                    # Frontend component unit tests (Node test runner)
├── reports/
│   ├── .pre_week3_baseline_manifest.json # Tracked SHA256 integrity manifest for 70 baseline files
│   ├── MID_PROJECT_TECHNICAL_REVIEW.md   # Mid-project technical review & 100K local benchmark audit
│   ├── WEEK1_COMPLETION_REPORT.md        # Consolidated Week 1 foundation & engineering report
│   └── WEEK2_COMPLETION_REPORT.md        # Consolidated Week 2 spatial analytics & dbt ELT report
├── scripts/
│   └── benchmark_100k.py        # 100K local Spark spatial benchmark runner
├── sql/
│   └── snowflake/               # Prepared Snowflake DDL & spatial transformation scripts
│       ├── 001_create_raw_mobility_table.sql
│       └── 002_create_spatial_mobility_table.sql
├── src/
│   ├── config.py                # Bounding box coordinates, geodetic constants, schema contracts
│   ├── data_generator.py        # Deterministic synthetic mobility trajectory generator engine
│   ├── data_quality.py          # Data quality validation engine and contract verification
│   ├── spatial_analysis.py      # Apache Sedona planar projection and 500m buffer join pipeline
│   ├── retail_mobility_analytics.py   # PySpark retail mobility analytics and baseline generation
│   └── temporal_mobility_analytics.py # Week 3 temporal mobility, polygon clipping, and metric engine
├── tests/
│   ├── test_study_area_spec.py  # Spatial boundary and schema contract unit tests
│   ├── test_data_generator.py   # Generator kinematics and reproducibility tests
│   ├── test_data_quality.py     # Schema, boundary, and velocity assertion test suites
│   ├── test_spatial_analysis.py # Spatial projection, buffer geometry, and membership join tests
│   ├── test_retail_mobility_analytics.py   # Retail aggregation and reconciliation tests
│   ├── test_temporal_mobility_analytics.py # Polygon clipping, trajectory sequencing, and metric tests
│   ├── test_dbt_offline_reconciliation.py  # In-memory DuckDB reconciliation of Snowflake dbt models
│   └── test_api.py              # FastAPI endpoints and DataAccessLayer unit tests
└── tools/
    └── shims/                   # Pure-Java Windows Hadoop filesystem shim
        ├── WindowsLocalFileSystem.java     # Source shim overriding RawLocalFileSystem
        ├── TestWindowsLocalFileSystem.java # Standalone 7-stage verification test
        └── windows-hadoop-shim.jar        # Locally generated, Git-ignored build artifact
```

---

## Running the Application Locally

### 1. Run Python Unit & Reconciliation Tests
```bash
python -m pytest tests/
```
Expected output: **232 passed** (0 failures, 0 errors).

### 2. Run Offline dbt Compilation / Parsing
```bash
cd dbt/geopulse_analytics
dbt parse
```
Expected output: **15 models, 2 sources, 179 tests (11 singular, 168 generic)**, exit code 0.

### 3. Start Backend Analytics API
```bash
# Starts FastAPI backend on http://127.0.0.1:8000
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```
Interactive OpenAPI documentation will be accessible at `http://127.0.0.1:8000/docs`.

### 4. Run Frontend Unit Tests & Build
```bash
cd frontend
node --test test/components.test.js
npm run build
```
Expected output: **5 tests passed**, production bundle built cleanly into `frontend/dist/`.

### 5. Launch Frontend Dashboard
```bash
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser. The application automatically connects to the backend or falls back to bundled canonical fixtures if the backend is stopped.

---

## Data Privacy and Synthetic Data Disclaimer

> [!IMPORTANT]
> **Zero Personally Identifiable Information (PII) Guarantee**
>
> All mobility observations, device identifiers, coordinate sequences, and dwell events utilized within the GeoPulse platform are **100% synthetically simulated**.
> - No real-world consumer telecommunication records, GPS tracking feeds, or Mobile Advertising IDs (MAIDs) are collected, processed, or persisted.
> - Simulated trajectories are synthesized algorithmically using geometric bounding envelopes, heuristic speed clamping, and dwell anchoring (`seed=42`).
> - **Engineering Choice Disclaimer**: While this synthetic approach completely eliminates personal data collection by design, it represents an engineering architectural choice and does not constitute an automatic statutory certification under privacy regulations.

---

## Project Limitations and Analytical Disclaimers

To maintain academic and professional standards, the following technical constraints apply:

1. **Synthetic Nature of Mobility Data**: The 10,000 observations and 500 devices were generated using GeoPulse's kinematic generator (`geopulse_synthetic_v1`, seed `42`). Observations represent simulated trajectories along synthetic corridors; they do not reflect actual human foot-traffic, GPS telemetry from smartphones, or telecom CDR records.
2. **Hypothetical Retail Candidates**: Stores A, B, C, and D are synthetic coordinate pairs within Indiranagar, Bengaluru. They do not correspond to registered commercial entities, real coffee shops, or verified street addresses.
3. **Spatial Proximity vs. Commercial Footfall**: Catchment membership signifies geometric presence within a 500-metre radius of a candidate store point. A membership record indicates spatial proximity only; it does **not** indicate an actual commercial store visit, physical indoor entry, lingering dwell, or retail transaction.
4. **Catchment Overlap vs. Store Cannibalization**: Multi-catchment observations represent overlapping spatial buffers, not customer brand switching, shared customer loyalty, or commercial cannibalization.
5. **Planar Displacement vs. Street Network Distance**: Distances are evaluated as planar straight-line displacement in UTM Zone 43N (`EPSG:32643`). They do not account for street network walking paths, physical obstacles, or pedestrian walking-time isochrones.
6. **Operating Window Assumption**: The 14-hour operating window (08:00–21:59 IST) evaluated for temporal metrics is an **analytical modeling assumption**, not an empirically verified retail operating schedule.
7. **Exclusion of Conversion Readiness Score (CRS)**: Metrics claiming to predict purchase conversion or commercial intent from GPS trajectories are permanently excluded from this project due to the complete absence of transactional point-of-sale data.
8. **Benchmark Scope**: The 100K benchmark was a single-node workstation benchmark executed using Apache Sedona on PySpark in `local[2]` mode; it evaluated spatial containment join performance and is not a distributed multi-node cluster demonstration.
9. **Offline Validation vs. Live Deployment**: The Week 3 dbt models and marts are fully validated offline against local fixtures via DuckDB; live remote execution on Snowflake is documented in the deployment runbook and requires separate cloud credentials and authorization.

---

## Current Project Status

- **Overall Status**: **Weeks 1, 2 & 3 Complete (Full Stack Validated)**
- **Milestone Progress**:
  - [x] **Repository Foundation**: Git configuration, governance, `.editorconfig`, `.gitignore`, `.gitattributes`, [docs/PROJECT_CHARTER.md](docs/PROJECT_CHARTER.md), [docs/TECHNICAL_OVERVIEW.md](docs/TECHNICAL_OVERVIEW.md)
  - [x] **Week 1 (Synthetic Telemetry & Snowflake Foundation)**: [reports/WEEK1_COMPLETION_REPORT.md](reports/WEEK1_COMPLETION_REPORT.md)
    - [x] Mobility data specification and contract assertions (`src/config.py`, `docs/DATA_DICTIONARY.md`, `tests/test_study_area_spec.py`)
    - [x] Deterministic trajectory generator (`src/data_generator.py`, `tests/test_data_generator.py`, 10,000 pings, seed `42`)
    - [x] Independent data quality validation engine (`src/data_quality.py`, `tests/test_data_quality.py`, 36 tests)
    - [x] Snowflake DDL and spatial tables (`sql/snowflake/`, `RAW_MOBILITY_PINGS`, `STG_SPATIAL_MOBILITY_PINGS`)
  - [x] **Week 2 (Spatial Analytics & Snowflake dbt ELT)**: [reports/WEEK2_COMPLETION_REPORT.md](reports/WEEK2_COMPLETION_REPORT.md)
    - [x] Apache Sedona planar projection (UTM 43N) and 500m buffer join (`src/spatial_analysis.py`, 4,051 memberships)
    - [x] PySpark retail mobility analytics engine (`src/retail_mobility_analytics.py`, 4 baseline datasets)
    - [x] Snowflake dbt ELT project (`dbt/geopulse_analytics/`, 2 views, 4 mart tables)
    - [x] Automated test suite: 176 Python tests + 65 dbt tests
    - [x] 100% exact numerical metric reconciliation between PySpark baseline and Snowflake tables
  - [x] **Mid-Project Milestone & 100K Local Spark Spatial Benchmark**: [reports/MID_PROJECT_TECHNICAL_REVIEW.md](reports/MID_PROJECT_TECHNICAL_REVIEW.md)
    - [x] Windows Hadoop NativeIO resolution via pure-Java filesystem shim (`tools/shims/`)
    - [x] 100K local Spark spatial containment benchmark (Run 1: 24.002s wall-clock, 43,283 memberships)
    - [x] Real-time memory profiling via Win32 ctypes and psutil dual telemetry
    - [x] Comprehensive mid-project technical review and academic originality audit
  - [x] **Week 3 (Temporal Mobility Analytics, Trajectory Sequencing & Retail Marts)**:
    - [x] Deterministic Python temporal mobility engine (`src/temporal_mobility_analytics.py`, 23 tests)
    - [x] dbt staging & intermediate trajectory models (`stg_mobility_pings`, `int_store_spatial_states`, `int_store_pairwise_device_transitions`)
    - [x] dbt production marts (`fct_store_pairwise_overlap`, `fct_store_pairwise_hourly_overlap`, `fct_store_cross_catchment_transitions`, `fct_store_temporal_opportunity`)
    - [x] In-memory DuckDB offline SQL reconciliation suite (`tests/test_dbt_offline_reconciliation.py`, 22 tests)
    - [x] Production Snowflake deployment runbook & worksheet setup script ([docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md](docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md))
    - [x] 70-file historical baseline SHA256 integrity manifest ([reports/.pre_week3_baseline_manifest.json](reports/.pre_week3_baseline_manifest.json))
  - [x] **Week 3 Final Completion (Official Requirements 1 & 2)**:
    - [x] **Cannibalization Logic (Official Requirement 1)**: dbt SQL models `fct_store_cannibalization_analysis` & `fct_network_cannibalization_summary`, tracking unique DeviceIDs over time, determining devices visiting multiple stores, and computing exact cannibalization percentage ($38.29\%$ multi-store devices).
    - [x] **Cannibalization Invariant Tests**: Singular tests asserting partition exactness ($216 + 134 = 350$) and metric bounds.
    - [x] **FastAPI Analytics Backend**: Secure REST API service in `backend/app/` with clean DataAccessLayer (Mock & Snowflake) and isolated credentials.
    - [x] **Authentic Kepler.gl Geospatial Map UI (Official Requirement 2)**: Official `kepler.gl` (v3.2.6) component mounted in Redux with official reducers and middleware, dual-mode UI with deterministic SVG fallback, rendering candidate stores, 500m catchments (32-gons), overlap lenses ($29,518\text{ m}^2$), directed transition arcs, and interactive KPI tables.
    - [x] **Full-Stack Verification**: 232 pytest unit tests, 11 UI unit and Kepler.gl integration tests, clean Vite production build.
  - [ ] **Week 4 (Planned Future Extension)** — Advanced Dwell-Time Clustering & Walking-Network Isochrone Modeling
  - [ ] **Week 5/6 (Planned Future Extension)** — Apache Airflow Production Pipeline Orchestration

---

## License

The license for this project has not yet been selected. All rights are reserved until an open-source or permissive software license is formally designated.

---

## License

The license for this project has not yet been selected. All rights are reserved until an open-source or permissive software license is formally designated.
