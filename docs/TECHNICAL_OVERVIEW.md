# GeoPulse: Technical Architecture and System Overview

This document provides the technical design, architectural patterns, data modeling specifications, and implementation roadmap for **GeoPulse: Hyper-Local Retail Mobility Analytics**.

---

## 1. System Architecture and Component Overview

The GeoPulse platform processes synthetic mobility telemetry through a modern, decoupled geospatial data engineering and analytical modeling stack:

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

    subgraph S3 ["3. Python Temporal Reference Engine (Implemented — Week 3)"]
        RD --> TME["Temporal Mobility Analytics Engine<br/><code>src/temporal_mobility_analytics.py</code>"]
        SCM --> TME
        TME --> PY_OUT["Canonical Metric Baselines<br/>(GOR, DJI, DOC, PCTR, PHI, LAHS,<br/>Store & Network Cannibalization)"]
    end

    subgraph S4 ["4. Cloud Data Warehousing: Snowflake & dbt (Implemented — Weeks 1, 2 & 3)"]
        SCM --> SF_RAW["Raw Landing Schema: GEOPULSE_DB.RAW<br/>RAW_MOBILITY_PINGS (10,000 rows)<br/>RAW_STORE_CATCHMENT_MEMBERSHIPS (4,051 rows)"]
        RD --> SF_RAW
        SF_RAW --> DBT_STG["dbt Staging Views<br/>stg_mobility_pings (10,000 rows)<br/>stg_store_catchment_memberships (4,051 rows)"]
        DBT_STG --> DBT_INT["dbt Intermediate Views<br/>int_store_spatial_states (60,000 rows)<br/>int_store_pairwise_device_transitions (194 rows)<br/>int_store_memberships_overlap_tagged (4,051 rows)"]
        DBT_INT --> DBT_M1["fct_store_pairwise_overlap (6 rows)"]
        DBT_INT --> DBT_M2["fct_store_pairwise_hourly_overlap (84 rows)"]
        DBT_INT --> DBT_M3["fct_store_cross_catchment_transitions (12 rows)"]
        DBT_INT --> DBT_M4["fct_store_temporal_opportunity (4 rows)"]
        DBT_INT --> DBT_M5["fct_store_cannibalization_analysis (4 rows)"]
        DBT_INT --> DBT_M6["fct_network_cannibalization_summary (1 row)"]
        DBT_INT --> DBT_W2["Week 2 Retail Marts<br/>(fct_hourly, fct_time_of_day, fct_daily, fct_overlap)"]
    end

    subgraph S5 ["5. Offline SQL Reconciliation Engine (Implemented — Week 3)"]
        DBT_M1 --> DUCK["In-Memory DuckDB Test Suite<br/><code>tests/test_dbt_offline_reconciliation.py</code><br/>22 tests passing (100% parity with Python)"]
        DBT_M5 --> DUCK
        DBT_M6 --> DUCK
        PY_OUT -.-> DUCK
    end

    subgraph S6 ["6. Application & 3D Visualization Layer (Implemented — Weeks 3 & 4)"]
        DBT_M5 --> BE["FastAPI Analytics Backend<br/><code>backend/app/</code><br/>DataAccessLayer: Mock & Snowflake Live (OAUTH_AUTHORIZATION_CODE)<br/>+ /api/analytics/h3-hourly (Mock / Local CSV Reference)"]
        DBT_M6 --> BE
        DBT_M1 --> BE
        H3_PY["Week 4 Uber H3 Engine<br/><code>src/h3_aggregation.py</code> (Res 9 & 10)<br/><code>src/h3_spark_aggregation.py</code> (4 GiB Guard)"] --> BE
        BE --> FE["React + Kepler.gl v3.2.6 UI<br/><code>frontend/</code><br/>5 GeoJSON Layers + Native 3D hexagonId + 24h IST Slider + SVG H3 Fallback"]
    end

    subgraph S7 ["7. Orchestration & Future Extensions (Week 4+)"]
        H3_PY -. "Daily DAG (0 2 * * * IST)<br/>Offline AST/Stub Verified" .-> AF["Airflow Container Stack & DAG<br/><code>airflow/</code> (LocalExecutor + Dual Venvs)<br/><i>Live Docker Run Pending</i>"]
        AF -. "Week 1–3 dbt Targets<br/>(No Automated H3 Snowflake Loader)" .-> SF_RAW
        DBT_M3 -.-> OSM["OpenStreetMap Network Routing & H3 Snowflake Ingestion<br/><i>Planned — Future</i>"]
    end
```

---

## 2. Component Technical Deep-Dives

### 2.1 Synthetic Mobility Generation (Implemented — Week 1)
The synthetic mobility generator produces deterministic, realistic urban movement trajectories without relying on real-world telemetry or handling personal data:

- **Engine Architecture (`src/data_generator.py`)**:
  - Implemented entirely with Python standard-library modules (`math`, `random`, `datetime`, `uuid`, `csv`), requiring zero external runtime dependencies.
  - **Temporal Budgeting & Activity Windows**: Enforces diurnal activity windows in local Indian Standard Time (`Asia/Kolkata`): Morning (08:00–11:00), Midday (11:30–15:30), Evening (17:00–21:30), and Night (22:00–07:00 crossing midnight). Trajectory timestamps are pre-budgeted so zero observations spill into excluded non-activity gaps.
  - **Physical Kinematics**: Enforces strict velocity-bounded movement: walking ($0.8\text{--}1.6\text{ m/s}$), vehicular transit ($3.5\text{--}14.0\text{ m/s}$), and stationary dwell ($\le 0.30\text{ m/s}$).
  - **Dwell Anchoring & Sensor Noise**: Anchors devices at commercial points of interest with realistic GPS positional uncertainty ($2.0\text{--}35.0\text{ m}$) and localized jitter displacement ($0.5\text{--}3.0\text{ m}$).
  - **Predictive Inward Boundary Steering**: Heading vectors are predictively reflected inward before displacement when nearing bounding perimeters, preserving exact physical step distance and speed without coordinate truncation or abrupt teleportation.
  - **Canonical Schema Contract**: Produces canonical CSV records with 8 strictly typed fields: `ping_id`, `device_id`, `event_timestamp` (ISO-8601 UTC with `Z`), `latitude` (6 decimals), `longitude` (6 decimals), `accuracy_meters`, `movement_mode`, and `data_provenance` (`geopulse_synthetic_v1`).
  - **Deterministic Seed**: Seed `42` ensures bitwise-reproducible CSV outputs (`data/raw/synthetic_mobility_pings.csv`, SHA-256: `33d75eaecff3e00cf76d6fc48b046a6fec836cbb692bbda3589b2ceee28cfb75`).

### 2.2 Distributed Spatial Processing & Retail Analytics (Implemented — Week 2)
Spatial buffering and geometric point-in-polygon containment joins are executed using Apache Sedona and PySpark:

- **Planar Coordinate Projection (`src/spatial_analysis.py`)**:
  - Geographic coordinates in WGS 84 (`EPSG:4326`) express positions on an ellipsoidal surface in angular degrees.
  - Coordinates are projected to Universal Transverse Mercator (UTM) Zone 43N (`EPSG:32643`), providing a conformal Cartesian coordinate plane measured in metres (Eastings and Northings) with minimal local distortion for Bengaluru.
- **Metric Planar Buffer Generation**:
  - A planar buffer with radius $r = 500.0\text{ m}$ is constructed around each candidate store point using `ST_Buffer`.
  - Apache Sedona approximates circular buffers using 8 segments per quadrant, creating a 32-sided regular polygon ($N = 32$). The theoretical area of this regular polygon is:
    $$A_{32} = 16 \cdot (500)^2 \cdot \sin\left(\frac{\pi}{16}\right) \approx 780,361.29\text{ m}^2$$
  - This area differs from a theoretical circle ($\pi r^2 \approx 785,398.16\text{ m}^2$) by only $0.64\%$. Geometry validity is verified using `ST_IsValid(catchment_geom)`.
- **Spatial Intersection & Proximity Joins**:
  - Membership is evaluated via `ST_Intersects(ping_geom_proj, catchment_geom)`.
  - For every matched observation, Euclidean planar distance to the store centroid is computed: `ROUND(ST_Distance(ping_geom_proj, store_geom_proj), 2)`.
  - Results: **4,051 matched membership records** across 3,956 unique observations and 350 distinct devices (`data/processed/week2_verification/store_catchment_memberships/`).
- **Retail Mobility Analytics (`src/retail_mobility_analytics.py`)**:
  - Converts timestamps to Indian Standard Time (`Asia/Kolkata`, UTC+05:30) and evaluates four retail dayparts:
    - Morning: 06:00–11:59 IST
    - Afternoon: 12:00–16:59 IST
    - Evening: 17:00–21:59 IST
    - Night: 22:00–05:59 IST
  - Computes baseline CSV datasets under `data/processed/week2_retail_analytics/` across 81 store-hours, 16 store-diurnals, 8 store-days, and 4 store overlap summaries.

### 2.3 Snowflake Cloud Data Warehousing Preparation (Implemented — Weeks 1, 2 & 3)
Snowflake serves as the centralized cloud analytical data warehouse:

- **Warehouse Architecture**:
  - Database: `GEOPULSE_DB`
  - Warehouse: `COMPUTE_WH`
  - Schemas: `RAW` (landing tables `RAW_MOBILITY_PINGS`, `RAW_STORE_CATCHMENT_MEMBERSHIPS`) and `ANALYTICS` (deployed dbt target schema for staging views, intermediate views, and mart tables; prepared DDL scripts in `sql/snowflake/` and runbook templates also illustrate `STAGING`/`MARTS` naming).
- **Week 1 Ingestion Foundation**:
  - `RAW_MOBILITY_PINGS`: Ingestion table for 10,000 raw observations.
  - `STG_SPATIAL_MOBILITY_PINGS`: Enriches raw pings with native Snowflake `GEOGRAPHY` point objects using `ST_MAKEPOINT(longitude, latitude)`.
- **Week 2 Catchment Membership Storage**:
  - `RAW_STORE_CATCHMENT_MEMBERSHIPS`: Lands 4,051 spatial membership records in `GEOPULSE_DB.RAW` matching the 11-column landing schema.
- **Week 3 Production Deployment Runbook**:
  - Fully documented in [WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md](WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md), including complete Snowsight worksheet setup scripts, PUT/COPY INTO commands, dbt profile configuration, and post-deployment reconciliation queries.

### 2.4 dbt ELT Dimensional Modeling (Week 2 Baseline Marts)
The initial dbt transformation layer structured raw catchment memberships into baseline retail marts:
- Staging view: `stg_store_catchment_memberships` (4,051 rows).
- Intermediate view: `int_store_memberships_overlap_tagged` (4,051 rows, ping/device multi-catchment tagging with 0 Cartesian fan-out).
- Mart tables in `GEOPULSE_DB.ANALYTICS`: `fct_hourly_store_activity` (81 rows), `fct_store_time_of_day_activity` (16 rows), `fct_daily_store_summary` (8 rows), `fct_store_overlap_summary` (4 rows).
- Cross-platform parity: Verified 100% exact numerical match (`max_abs_diff = 0.0`) between Snowflake dbt tables and PySpark baseline CSVs.

### 2.5 Week 3 Deterministic Temporal Mobility Analytics & Trajectory Sequencing Engine
In Week 3, the project advanced from static spatial containment to **dynamic temporal mobility sequencing and trajectory analysis**:

- **Python Analytical Reference Engine (`src/temporal_mobility_analytics.py`)**:
  - Implements standard-library algorithms for geodetic-to-planar projection (UTM Zone 43N), regular 32-gon polygon generation, Sutherland-Hodgman polygon clipping, and trajectory state extraction.
  - Serves as the independent reference implementation and ground truth for dbt SQL models.
- **Full Trajectory Preservation (`stg_mobility_pings.sql`, `int_store_spatial_states.sql`)**:
  - Rather than filtering down to catchment pings, `stg_mobility_pings` stages all 10,000 source observations.
  - `int_store_spatial_states` cross-joins all 10,000 pings against the 6 canonical unordered store pairs (`store_id_a < store_id_b`), creating an exact **60,000-row cross-product grid**.
  - Classifies every ping into one of four mutually exclusive states relative to the pair: `ORIGIN_ONLY` (6,641), `DEST_ONLY` (5,322), `SHARED_PAIR` (95), and `OUTSIDE_PAIR` (47,942). Observations in non-pair stores are classified as `OUTSIDE_PAIR`, preserving trajectory continuity.
- **Trajectory Sequencing & Anomaly Rejection (`int_store_pairwise_device_transitions.sql`)**:
  - Evaluates transitions across all 12 directed store pairs (`origin != destination`).
  - **Two-Tier Kinematic Filtering**:
    - Rejects simultaneous pings with coordinate conflicts ($v = \infty$ teleportation).
    - Flags step velocities exceeding $15.0\text{ m/s}$ ($54\text{ km/h}$) as observation anomalies.
    - **Anomaly Hard Breaks**: Anomaly events increment an `anomaly_segment` counter (`SUM(is_anomaly) OVER (...)`). Lookahead transitions via `LEAD(...) IGNORE NULLS` require `departure.anomaly_segment = arrival.anomaly_segment`, preventing false trajectory bridging across anomalous jumps.
  - **Endpoint Conditions**: Departure must be the last consecutive `ORIGIN_ONLY` ping; arrival must be the earliest eligible `DEST_ONLY` ping within 60 minutes.
  - **Transit Speed Filter**: Inter-catchment straight-line displacement velocity must not exceed $15.0\text{ m/s}$.
  - **Yield**: Extracts exactly **194 intermediate event-level directed transitions** in `int_store_pairwise_device_transitions`, which downstream mart `fct_store_cross_catchment_transitions` aggregates into **12 ordered store-pair rows** (`4 × 3` pairs).

### 2.6 Week 3 dbt Analytical Marts & Six Canonical Metrics

The production marts layer materializes four core tables evaluating six canonical retail metrics:

#### 1. Geometric Overlap Ratio (GOR)
$$\text{GOR}(A, B) = \frac{\text{Area}(\text{Catchment } A \cap \text{Catchment } B)}{\text{Area}(\text{Catchment } A \cup \text{Catchment } B)}$$
- Evaluates exact regular 32-gon intersection area divided by union area ($2 \times 780,361.29 - \text{lens}$).
- Canonical values: `STORE_A–B`: **0.0193** ($29,518.22\text{ m}^2$), `STORE_B–D`: **0.0150** ($23,003.02\text{ m}^2$), `STORE_B–C`: **0.0104** ($16,111.54\text{ m}^2$), disjoint pairs: **0.0000**.
- Materialized in `fct_store_pairwise_overlap` (6 rows).

#### 2. Device Jaccard Index (DJI)
$$\text{DJI}(A, B) = \frac{|D_A \cap D_B|}{|D_A \cup D_B|}$$
- Ratio of shared unique devices observed in both catchments to the union of devices observed across either catchment. Bounded in $[0.0000, 1.0000]$.

#### 3. Device Overlap Coefficient (DOC)
$$\text{DOC}(A, B) = \frac{|D_A \cap D_B|}{\min(|D_A|, |D_B|)}$$
- Symmetric Szymkiewicz-Simpson coefficient measuring the proportion of the smaller catchment's device audience shared with the larger store.

#### 4. Pairwise Catchment Transition Rate (PCTR)
$$\text{PCTR}_{\le \tau}(A \to B) = \frac{\text{Distinct devices observed in } A \text{ completing a valid transition to } B \text{ within } \tau \text{ minutes}}{\text{All distinct devices observed in origin catchment } A}$$
- **Windows ($\tau$)**: 15 minutes, 30 minutes, 60 minutes.
- **Contract Numerator**: Distinct qualifying devices (`COUNT(DISTINCT device_id)`), not event counts.
- **Contract Denominator**: Total distinct devices observed anywhere in origin catchment. Returns `NULL` if denominator is zero (`NULLIF(total_origin_devices, 0)`).
- **Monotonicity Invariant**: Strictly enforced: $0 \le U_{15\text{m}} \le U_{30\text{m}} \le U_{60\text{m}} \le N_{\text{orig}}$ and $0.0000 \le \text{PCTR}_{15\text{m}} \le \text{PCTR}_{30\text{m}} \le \text{PCTR}_{60\text{m}} \le 1.0000$.
- Materialized in `fct_store_cross_catchment_transitions` (12 rows).

#### 5. Peak Hour Index (PHI)
$$\text{PHI}(s) = \frac{\max_{h \in [8, 21]} \text{Ping Volume}(s, h)}{\text{Median}_{h \in [8, 21]} \text{Ping Volume}(s, h)}$$
- Evaluated across 14 operating hours (08:00–21:59 IST).
- Earliest hour tie-breaking: `MIN(hour_of_day)` where volume equals peak.
- Zero-median safety: Returns `NULL` if median volume is zero, with `has_zero_median_activity = TRUE`.
- Materialized in `fct_store_temporal_opportunity` (4 rows).

#### 6. Low-Activity Hour Share (LAHS)
$$\text{LAHS}(s) = \frac{\sum_{h=8}^{21} \mathbb{I}(\text{Ping Volume}(s, h) < 0.50 \times \text{Median}(s))}{14}$$
- Fraction of operating hours with ping volume strictly below 50% of the store median volume.
- **Analytical Assumption**: The 14-hour operating window (08:00–21:59 IST) is an analytical modeling assumption for retail analysis, rather than an empirically validated store schedule.

### 2.7 Cannibalization & Multi-Store Mobility Modeling (Implemented — Week 3)
To address the official internship requirement of tracking unique `DeviceID`s over time, determining which devices visit multiple store locations, and computing the network and store-level cannibalization percentages, GeoPulse provides production dbt models and an independent Python reference engine:

#### 1. Network Cannibalization Summary (`fct_network_cannibalization_summary`)
Quantifies the overall multi-store visitation behavior across the entire candidate retail network:
$$\text{multi\_store\_device\_percentage} = 100 \times \frac{\text{distinct\_devices\_visiting\_2\_or\_more\_stores}}{\text{distinct\_devices\_observed\_in\_any\_store}}$$
- **Exact Universe (10,000 pings, seed 42)**:
  - Distinct devices observed across any candidate store: **350 devices**
  - Distinct devices visiting strictly 1 store (single-store exclusive): **216 devices** ($61.71\%$)
  - Distinct devices visiting $\ge 2$ distinct stores (multi-store cannibalized): **134 devices** ($38.29\%$)
  - Invariant partition exactness: $216 + 134 = 350$ ($100.00\%$)
  - Distinct 2-store devices: **111** ($31.71\%$), 3-store: **22** ($6.29\%$), 4-store: **1** ($0.29\%$)
- Invariant tests: `assert_fct_network_cannibalization_invariants.sql` asserts partition sum equality and bounds $[0.0, 100.0]$.

#### 2. Store Cannibalization Analysis (`fct_store_cannibalization_analysis`)
Evaluates the exposure of each candidate store's audience to competitor locations:
$$\text{multi\_store\_visit\_percentage} = 100 \times \frac{\text{multi\_store\_devices}}{\text{total\_store\_devices}}$$
$$\text{exclusive\_device\_percentage} = 100 \times \frac{\text{exclusive\_devices}}{\text{total\_store\_devices}}$$
- **Store-Level Metrics**:
  - `STORE_A`: 146 total devices, 81 exclusive ($55.48\%$), 65 multi-store ($44.52\%$), 81 single-store exclusive, 46 visit 2 stores, 18 visit 3 stores, 1 visits 4 stores.
  - `STORE_B`: 146 total devices, 37 exclusive ($25.34\%$), 109 multi-store ($74.66\%$), 37 single-store exclusive, 86 visit 2 stores, 22 visit 3 stores, 1 visits 4 stores.
  - `STORE_C`: 127 total devices, 57 exclusive ($44.88\%$), 70 multi-store ($55.12\%$), 57 single-store exclusive, 50 visit 2 stores, 19 visit 3 stores, 1 visits 4 stores.
  - `STORE_D`: 105 total devices, 41 exclusive ($39.05\%$), 64 multi-store ($60.95\%$), 41 single-store exclusive, 40 visit 2 stores, 23 visit 3 stores, 1 visits 4 stores.
- Invariant tests: `assert_fct_store_cannibalization_invariants.sql` verifies device partitions, percentage bounds, and cross-metric integrity.

### 2.8 Secure FastAPI Analytics Backend & Data Access Layer (Implemented — Week 3)
To bridge Snowflake analytical marts with the interactive web frontend securely without exposing database credentials to the client browser, GeoPulse implements a high-performance Python FastAPI service (`backend/app/`):
- **Controlled Data Access Layer (`backend/app/data_access.py`)**: Abstract base class `DataAccessLayer` defines the contract for stores, KPIs, cannibalization, overlap matrices, cross-catchment transitions, hourly activity, and Kepler GeoJSON datasets.
  - `MockDataAccessLayer`: Offline provider serving verified canonical Week 3 metrics alongside store coordinates and hourly CSV fixtures from `data/`.
  - `SnowflakeDataAccessLayer`: Production provider utilizing `snowflake-connector-python` (`OAUTH_AUTHORIZATION_CODE` by default, read-only role `GEOPULSE_READ_ONLY`, `client_store_temporary_credential=False`) with connection reuse and structured parameterized queries.
- **Security & Secret Isolation**: Cloud credentials (`SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER`, `SNOWFLAKE_PASSWORD`, `SNOWFLAKE_WAREHOUSE`, `SNOWFLAKE_DATABASE`, `SNOWFLAKE_SCHEMA`) reside strictly server-side in environment variables or `.env` files. The frontend receives zero credentials or raw connection strings.
- **Validation & Endpoints (`backend/app/api/endpoints.py`)**: All query parameters validated with Pydantic schemas. Includes endpoints:
  - `GET /api/health`: Service health and active data provider status.
  - `GET /api/stores`: Candidate store metadata and geographic coordinates.
  - `GET /api/kpis/cannibalization`: Network-wide cannibalization KPI summary (350 devices, 134 multi-store, 38.29%).
  - `GET /api/analytics/store-cannibalization`: Store-level cannibalization breakdowns.
  - `GET /api/analytics/pairwise-overlap`: GOR, DJI, DOC, and lens ping counts.
  - `GET /api/analytics/cross-catchment-transitions`: Directed transitions and PCTR rates.
  - `GET /api/analytics/hourly-activity`: Hourly footfall time series.
  - `GET /api/analytics/h3-hourly`: Week 4 Uber H3 Res 9/10 hourly density & movement activity (`21,624` canonical reference rows / local CSVs in `mock` mode; returns HTTP `404` under `snowflake` mode as H3 Snowflake tables are not deployed).
  - `GET /api/kepler/datasets`: Kepler.gl compatible GeoJSON and table datasets.
  - `GET /api/kepler/config`: Preconfigured Kepler.gl visual layer configuration.

### 2.9 Authentic Kepler.gl Geospatial Map UI (Implemented — Weeks 3–4)
A modern, responsive React 18 and Redux application (`frontend/`) visualizes hyper-local mobility dynamics, 500m catchments, spatial overlap, and directed transitions using authentic Kepler.gl:
- **Official Kepler.gl Component (`frontend/src/components/KeplerGlMap.jsx`)**:
  - Genuine Kepler.gl component (`KeplerGl` via `@kepler.gl/components@3.2.6`) mounted inside Redux.
  - Redux store (`frontend/src/store.js`) configured with official `keplerGlReducer` (`@kepler.gl/reducers`) and `enhanceReduxMiddleware`.
  - Dispatches `wrapTo('geopulse_map', addDataToMap(...))` on mount (and `replaceDataInMap(...)` on filter changes) with 5 structured GeoJSON FeatureCollections (`candidate_stores`, `store_catchments`, `overlap_lens`, `directed_transitions`, and `mobility_observations`).
  - Renders hardware-accelerated WebGL / deck.gl geospatial layers over a token-free **Carto DarkMatter** basemap (`no_map` offline fallback) with `© CARTO` / `© OpenStreetMap contributors` attribution centered over Indiranagar, Bengaluru ($12.979^\circ\text{N}, 77.640^\circ\text{E}$, zoom `13.4`), with permanent `PointLayer` store labels (`STORE_A`–`STORE_D` and store names) and curated hover tooltips.
- **Dual-Mode Container (`frontend/src/components/KeplerMap.jsx`)**:
  - Live mode switcher allowing immediate toggle between the official Kepler.gl WebGL canvas and a deterministic planar vector topology fallback (`CustomSvgMap.jsx`).
- **Deterministic SVG Vector Topology Fallback (`frontend/src/components/CustomSvgMap.jsx`)**:
  - Visualization approximation viewport covering Indiranagar, Bengaluru ($12.965\text{--}12.992^\circ\text{N}$, $77.625\text{--}77.655^\circ\text{E}$) for headless or non-GPU environments (authoritative metric geometry remains in the backend/PySpark/dbt EPSG:32643 pipeline).
  - 4 candidate stores rendered with distinct color-coded pins, non-overlapping permanent pill labels (`STORE_B` positioned below pin opposite `STORE_D`), pulse halos, and structured hover tooltips (visitor count and catchment radius where available).
  - 500-metre regular 32-gon catchment buffers rendered with semi-transparent fills and crisp borders.
  - All 3 intersecting physical overlap lenses rendered (`STORE_A–B`: $29,518.22\text{ m}^2$, `STORE_B–D`: $23,003.02\text{ m}^2$, `STORE_B–C`: $16,111.54\text{ m}^2$).
  - Directed cross-catchment transition arcs rendered with directional arrowheads and proportional stroke weights.
  - Interactive map controls (pan, zoom $\pm$, reset view) and floating layer visibility legend.
- **Analytical KPI Banner (`frontend/src/components/KPIBanner.jsx`)**: Displays total observed devices (350), multi-store devices (134, 38.29%), single-store devices (216, 61.71%), and dynamically formatted IST observation window (`16 Nov 2026, 8:00 AM – 17 Nov 2026, 6:52 AM IST` via `frontend/src/utils/formatters.js`).
- **Multi-Store Cannibalization Breakdown (`frontend/src/components/StoreTable.jsx`)**: Interactive table showing device counts, exclusive vs. multi-store visits, and visual multi-store percentage progress bars.
- **Pairwise Overlap Matrix (`frontend/src/components/OverlapMatrix.jsx`)**: Detailed table comparing GOR, DJI, DOC, PCTR, and lens area across all store pairs.
- **Directed Transitions Feed (`frontend/src/components/TransitionsPanel.jsx`)**: Ordered cross-catchment transit metrics (`median_transit_minutes`, kinematic speed, 15m/30m/60m PCTR).
- **Resilient UI Architecture**: Includes `ErrorBoundary.jsx`, `LoadingSpinner.jsx`, and `api.js` client that surfaces backend/Snowflake unavailability explicitly via `/api/health` and HTTP error states rather than silently masking failures with mock data.

#### Exclusion of Conversion Readiness Score (CRS)
The unapproved composite metric "Conversion Readiness Score" (CRS) is **permanently excluded** from all models and documentation. Without transactional point-of-sale data, asserting commercial purchase intent from synthetic GPS telemetry is scientifically indefensible.

### 2.10 In-Memory DuckDB Offline SQL Reconciliation Engine
To enable robust continuous integration without requiring remote Snowflake cloud credentials or incurring credit consumption, GeoPulse features an offline SQL reconciliation suite (`tests/test_dbt_offline_reconciliation.py`):
- Executes the exact Snowflake-dialect SQL logic of all staging, intermediate, and mart models inside an in-memory DuckDB database against canonical CSV inputs.
- Validates 22 distinct regression assertions covering row counts, 60,000 spatial states, 194 directed transitions, metric parity, cannibalization partition invariants, zero-denominator NULL handling, zero-median PHI safety, and singular test failure behavior.

### 2.11 Week 4 Uber H3 Engine, 3D Explorer & Containerized Airflow Orchestration
GeoPulse Week 4 extends catchment-buffer analytics onto uniform hexagonal spatial grids and containerized scheduling:
- **Phase 1A.1 H3 Reference Engine (`src/h3_aggregation.py`):** Maps valid WGS 84 GPS pings onto Uber H3 cells at resolutions **9 (`~174 m`)** and **10 (`~66 m`)** over dense `24`-hour `Asia/Kolkata` grids (`21,624` canonical rows across `901` cell-dates: `4,117` observed and `17,507` `no_observation` windows with `None`/`NULL` movement ratios distinct from `unserved`).
- **Phase 1B PySpark H3 Pipeline (`src/h3_spark_aggregation.py`):** Hybrid PySpark + scalar H3 UDF engine protected by a mandatory `4 GiB` available RAM preflight guard, Java 11 pinning, and `windows-hadoop-shim.jar`. (`11` offline safeguard/parity tests + `14` column-mutation subtests pass in `.venv`; `2` live JVM integration tests under `TestLiveSparkParityIntegration` remain skipped without `RUN_SPARK_TESTS=1`.)
- **Interactive 3D H3 & 24-Hour IST Explorer (`frontend/src/components/H3TimeControls.jsx`, `KeplerGlMap.jsx`, `CustomSvgMap.jsx`):** Adds Kepler.gl native 3D `hexagonId` extrusions (`h3_3d_layer`, `elevationScale` synced across Res 9/10), keyboard-accessible `00:00–23:00 IST` timeline slider with Play/Pause/Reset and `no_observation` banners, plus synchronized `h3-js@3.7.2` SVG polygon tooltips rendered above catchment fills.
- **Phase 2A/2B Containerized Airflow Stack (`airflow/`):** Defines `apache/airflow:2.11.2-python3.12` + `postgres:16-alpine` (`LocalExecutor`) with OpenJDK 11 and isolated Spark and dbt (`dbt-core==1.12.7`, `dbt-snowflake==1.12.5`) virtualenvs. Daily DAG `geopulse_daily_pipeline` (`0 2 * * *` IST) enforces `/proc/meminfo` + cgroup v1/v2 `>= 4 GiB` checks, date-partitioned non-overwriting Spark CSV output (`run_date={{ ds }}`), and `dbt debug -> dbt run -> dbt test` against existing Week 1–3 Snowflake tables (`4` offline AST/stub tests pass; live container run not executed; `.env.airflow.example` defaults `GEOPULSE_READ_ONLY`, so unattended `dbt run` requires a validated noninteractive auth method and dedicated least-privilege transformation role rather than interactive OAuth or `ACCOUNTADMIN`).

### 2.12 Planned Future Extensions (Not Started)
The following components represent future research and engineering extensions:
- **Automated H3-to-Snowflake Ingestion & dbt H3 Marts:** Stage/COPY INTO loader and Snowflake dbt models bridging local PySpark H3 output into `GEOPULSE_DB.ANALYTICS`.
- **Street-Network Routing & Isochrones:** OpenStreetMap (OSM) pedestrian street-network routing via OSRM/NetworkX to replace planar Euclidean buffers with walking-time isochrones.

---

## 3. Data Entities and Schemas

```mermaid
erDiagram
    RAW_MOBILITY_PINGS ||--o{ RAW_STORE_CATCHMENT_MEMBERSHIPS : matches
    RAW_MOBILITY_PINGS ||--|| STG_MOBILITY_PINGS : stages
    RAW_STORE_CATCHMENT_MEMBERSHIPS ||--|| STG_STORE_CATCHMENT_MEMBERSHIPS : stages
    STG_MOBILITY_PINGS ||--o{ INT_STORE_SPATIAL_STATES : classifies
    STG_STORE_CATCHMENT_MEMBERSHIPS ||--o{ INT_STORE_SPATIAL_STATES : joins
    STG_MOBILITY_PINGS ||--o{ INT_STORE_PAIRWISE_DEVICE_TRANSITIONS : sequences
    STG_STORE_CATCHMENT_MEMBERSHIPS ||--o{ INT_STORE_PAIRWISE_DEVICE_TRANSITIONS : joins

    INT_STORE_SPATIAL_STATES ||--o{ FCT_STORE_PAIRWISE_OVERLAP : aggregates
    INT_STORE_PAIRWISE_DEVICE_TRANSITIONS ||--o{ FCT_STORE_PAIRWISE_OVERLAP : provides_pctr
    INT_STORE_SPATIAL_STATES ||--o{ FCT_STORE_PAIRWISE_HOURLY_OVERLAP : aggregates
    INT_STORE_PAIRWISE_DEVICE_TRANSITIONS ||--o{ FCT_STORE_CROSS_CATCHMENT_TRANSITIONS : aggregates
    STG_STORE_CATCHMENT_MEMBERSHIPS ||--o{ FCT_STORE_TEMPORAL_OPPORTUNITY : aggregates
    STG_STORE_CATCHMENT_MEMBERSHIPS ||--o{ FCT_STORE_CANNIBALIZATION_ANALYSIS : aggregates
    STG_STORE_CATCHMENT_MEMBERSHIPS ||--o{ FCT_NETWORK_CANNIBALIZATION_SUMMARY : aggregates

    RAW_MOBILITY_PINGS {
        varchar ping_id PK
        varchar device_id
        timestamp_tz event_timestamp
        number latitude
        number longitude
        number accuracy_meters
        varchar movement_mode
        varchar data_provenance
    }

    STG_MOBILITY_PINGS {
        varchar ping_id PK
        varchar device_id
        timestamp_tz event_timestamp
        timestamp_ntz event_timestamp_ist
        date calendar_date
        int hour_of_day
        varchar time_of_day
        number latitude
        number longitude
    }

    INT_STORE_SPATIAL_STATES {
        varchar ping_id PK
        varchar store_id_a PK
        varchar store_id_b PK
        varchar pairwise_state
        int in_store_a
        int in_store_b
    }

    INT_STORE_PAIRWISE_DEVICE_TRANSITIONS {
        varchar transition_id PK
        varchar device_id
        varchar origin_store_id
        varchar destination_store_id
        timestamp_tz exit_timestamp
        timestamp_tz entry_timestamp
        number duration_minutes
        number displacement_distance_m
        number transit_speed_mps
    }

    FCT_STORE_PAIRWISE_OVERLAP {
        varchar store_id_a PK
        varchar store_id_b PK
        number geometric_overlap_ratio
        number device_jaccard_index
        number overlap_coefficient
        int total_shared_lens_pings
    }

    FCT_STORE_PAIRWISE_HOURLY_OVERLAP {
        varchar store_id_a PK
        varchar store_id_b PK
        int hour_of_day PK
        int shared_device_count
        int shared_ping_volume
        number hourly_diurnal_share
    }

    FCT_STORE_CROSS_CATCHMENT_TRANSITIONS {
        varchar origin_store_id PK
        varchar destination_store_id PK
        int total_origin_devices
        int total_transition_events
        number pctr_15m
        number pctr_30m
        number pctr_60m
    }

    FCT_STORE_TEMPORAL_OPPORTUNITY {
        varchar store_id PK
        int operating_volume
        varchar peak_hour_window
        int peak_hour_volume
        number median_operating_hourly_volume
        number peak_hour_index
        number low_activity_hour_share
    }

    FCT_STORE_CANNIBALIZATION_ANALYSIS {
        varchar store_id PK
        int distinct_devices_store
        int exclusive_devices_store
        int multi_store_devices_store
        number store_multi_visit_percentage
        int distinct_devices_observed_in_any_store
        int distinct_devices_visiting_2_or_more_stores
        number network_multi_store_device_percentage
    }

    FCT_NETWORK_CANNIBALIZATION_SUMMARY {
        varchar study_area_id PK
        int distinct_devices_observed_in_any_store
        int distinct_devices_visiting_single_store
        int distinct_devices_visiting_2_or_more_stores
        number multi_store_device_percentage
        number single_store_device_percentage
        timestamp_ntz observation_window_start_ist
        timestamp_ntz observation_window_end_ist
    }
```

---

## 4. Implementation Status: Implemented vs. Planned Components

| Architectural Component | Subsystem / Asset | Status | Notes |
| :--- | :--- | :---: | :--- |
| **Repository Foundation** | Git configuration, `.gitignore`, `.gitattributes`, `.editorconfig` | **Implemented** | Universal standards, LF normalization, clean git tracking setup. |
| **Governance & Documentation** | `PROJECT_CHARTER.md`, `TECHNICAL_OVERVIEW.md`, `README.md`, `DATA_DICTIONARY.md` | **Implemented** | Complete scope, data contracts, and architectural specs. |
| **Synthetic Mobility Engine (Week 1)** | Python trajectory generator, kinematic simulation, boundary steering | **Implemented** | Engine in `src/data_generator.py`, test suite in `tests/test_data_generator.py`, 10,000 observations generated. |
| **Data Quality Validation (Week 1)** | Independent validation engine, strict CSV parsing, geodetic & temporal audits | **Implemented** | Module in `src/data_quality.py`, 36 unit tests in `tests/test_data_quality.py`. |
| **Snowflake Spatial Foundation (Week 1)** | Snowflake DDL definitions, WGS 84 spatial point modeling, GEOGRAPHY enrichment | **Implemented** | DDL in `sql/snowflake/`, `RAW_MOBILITY_PINGS` and `STG_SPATIAL_MOBILITY_PINGS`. |
| **Distributed Spatial Computing (Week 2)** | Apache Sedona / PySpark planar projection (UTM 43N), 500m buffering, point-in-polygon join | **Implemented** | Module in `src/spatial_analysis.py`, 58 tests in `tests/test_spatial_analysis.py`, 4,051 memberships matched. |
| **Retail Mobility Analytics (Week 2)** | PySpark analytical engine calculating hourly activity, diurnal patterns, daily summaries, overlap | **Implemented** | Module in `src/retail_mobility_analytics.py`, 53 tests in `tests/test_retail_mobility_analytics.py`. |
| **100K Local Spark Spatial Benchmark** | Apache Sedona spatial containment benchmark on PySpark `local[2]` | **Implemented** | Documented in `reports/MID_PROJECT_TECHNICAL_REVIEW.md`, 24.002s wall-clock, 43,283 memberships. |
| **Windows Hadoop Pure-Java Shim** | Filesystem shim bypassing Windows native C++ dependencies | **Implemented** | In `tools/shims/WindowsLocalFileSystem.java`, 7/7 test stages passing. |
| **Temporal Mobility Analytics Engine (Week 3)** | Deterministic Python reference engine, 32-gon polygon clipping, trajectory kinematics | **Implemented** | In `src/temporal_mobility_analytics.py`, 23 unit tests passing in `tests/test_temporal_mobility_analytics.py`. |
| **dbt Staging & Trajectory Models (Week 3)** | Staging 10K pings, 60K spatial state grid, 194 directed trajectory transitions | **Implemented** | In `dbt/geopulse_analytics/models/` (`stg_mobility_pings`, `int_store_spatial_states`, `int_store_pairwise_device_transitions`). |
| **dbt Analytical Production Marts (Week 3)** | Production marts: `fct_store_pairwise_overlap`, `fct_store_pairwise_hourly_overlap`, `fct_store_cross_catchment_transitions`, `fct_store_temporal_opportunity`, `fct_store_cannibalization_analysis`, `fct_network_cannibalization_summary` | **Implemented** | In `dbt/geopulse_analytics/models/marts/`. Complete SQL models, schema YAMLs, and domain invariant tests. |
| **Offline SQL Reconciliation (Week 3)** | In-memory DuckDB test harness verifying Snowflake SQL models against Python engine | **Implemented** | In `tests/test_dbt_offline_reconciliation.py`, 22 tests passing (100% numerical parity). |
| **Cannibalization Analytics (Week 3)** | Multi-store tracking, 38.29% cannibalization percentage, network & store-level marts | **Implemented** | Official Requirement 1. Implemented in dbt + Python reference with invariant tests. |
| **FastAPI Analytics Backend (Weeks 3–4)** | High-performance Python API service with Mock & Snowflake data access layers + `/api/analytics/h3-hourly` | **Implemented** | In `backend/app/`, `20` API/OAuth tests (`test_api.py`) + `6` HTTP/parity tests (`test_h3_api.py`). Live Snowflake H3 returns `404` pending H3 warehouse tables. |
| **Authentic Kepler.gl 3D Map UI (Weeks 3–4)** | Official Kepler.gl (`3.2.6`) component in Redux, `hexagonId` 3D layer, 24h IST slider, SVG `h3-js` fallback | **Implemented (Offline-Verified)** | In `frontend/`, `25` unit, CSS-audit & integration tests passing + Vite build clean. Live browser WebGL visual QA pending enabled Chrome remote debugging. |
| **Week 4 H3 Reference & PySpark Engines** | Uber H3 Res 9/10 grid aggregation (`src/h3_aggregation.py`, `src/h3_spark_aggregation.py`) with `4 GiB` RAM guard | **Implemented (Offline-Verified)** | `9` reference + `11` offline Spark/UDF tests passing; `2` live JVM tests (`TestLiveSparkParityIntegration`) skipped unless `RUN_SPARK_TESTS=1`. |
| **Airflow Container & Daily DAG (Week 4)** | Dual-venv Airflow `2.11.2` + Postgres `16-alpine` container scaffold (`airflow/`) & `geopulse_daily_pipeline` | **Authored (Offline-Verified)** | `4` AST/stub tests pass (`test_airflow_dag_integrity.py`); live Docker image build & scheduled execution not yet run. |
| **Dependency Manifests (P1 Hygiene)** | Tracked `requirements-spatial.txt`, `requirements-backend.txt`, `requirements-dev.txt`, `frontend/package.json` (`h3-js` + `test`) | **Implemented** | Covers split spatial, backend, and offline test environments without altering existing `.venv*`. |
| **Snowflake Production Runbook (Week 3)** | Comprehensive deployment runbook, prerequisites matrix, worksheet scripts | **Implemented** | In `docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md`. |
| **Historical Baseline Manifest** | 70-file SHA256 integrity manifest sealing pre-Week 3 baseline | **Implemented** | In `reports/.pre_week3_baseline_manifest.json`, verified 100% match. |
| **H3 Snowflake Ingestion & Osm/Isochrones (Future)** | Automated H3 Snowflake loader/dbt marts & OpenStreetMap street-network walking isochrones | *Planned (Future Extension — Not Started)* | Downstream warehouse integration & network routing extensions. |

---

## 5. Security, Credential Management & Quality Assurance

- **Zero Hardcoded Secrets**: All cloud infrastructure endpoints and authentication credentials reside strictly outside version control in environment variables (`SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER`, `SNOWFLAKE_PASSWORD`, etc.), local profile configurations (`~/.dbt/profiles.yml`), and tracked zero-secret templates (`.env.example`, `airflow/profiles/profiles.yml.example`), protected by root and project `.gitignore` rules (including `.venv*/`).
- **Data Quality Gates**: Every transformation pipeline incorporates assertions verifying geometry validity (`ST_ISVALID`), non-null spatial coordinates, composite key uniqueness, `no_observation` vs. `unserved` separation, and contract invariants.
- **Deterministic Testing (Deduplicated Counts)**: Automated offline checks comprise **`271` unique passing Python tests** (`251` pytest under `DATA_SOURCE_MODE=mock` ignoring H3 modules + `9` H3 reference + `11` offline PySpark H3 tests, with `4` Airflow tests deduplicated across both runners; `2` live Spark JVM tests skipped unless `RUN_SPARK_TESTS=1`), **`25` frontend Node tests** (`8` component/CSS-audit + `13` Kepler integration + `4` H3 3D/slider) plus a clean Vite production build, and **`104` historical live Snowflake dbt tests** recorded in `dbt/geopulse_analytics/target/run_results.json` (`2026-11-30T16:10:01Z`, excluding unimplemented H3 warehouse models).
- **Governance & Privacy**: The platform operates entirely on synthetic data (`geopulse_synthetic_v1`), eliminating personal data collection by design while demonstrating end-to-end data engineering practices.
