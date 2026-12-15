# GeoPulse: Hyper-Local Retail Mobility Analytics

[![Domain](https://img.shields.io/badge/Domain-Spatial%20Engineering%20%26%20Retail%20Analytics-blue.svg)](#project-overview--business-problem)
[![Release](https://img.shields.io/badge/Status-Offline%20Validated%20(Live%20Runtime%20Pending)-blue.svg)](#known-limitations--scope-separation-weeks-14)
[![Tests](https://img.shields.io/badge/Tests-272%20Python%20Offline%20%7C%2029%20UI%20%7C%20Clean%20Bootstrap-success.svg)](#testing-and-validation)
[![Data Provenance](https://img.shields.io/badge/Data-100%25%20Synthetic%20(geopulse__synthetic__v1)-purple.svg)](#data-provenance--synthetic-data-disclaimer)

Deterministic spatial engineering, Snowflake/dbt mobility modeling, Apache Airflow + PySpark H3 orchestration, and an interactive 3D Kepler.gl & FastAPI analytics platform for evaluating hypothetical retail site overlap in Indiranagar, Bengaluru.

---

## Table of Contents

1. [Project Overview & Business Problem](#project-overview--business-problem)
2. [Use Case: Specialty Coffee Site Selection in Indiranagar](#use-case-specialty-coffee-site-selection-in-indiranagar)
3. [Project Objectives & Capabilities](#project-objectives--capabilities)
4. [System Architecture](#system-architecture)
5. [Technology Stack](#technology-stack)
6. [Data Pipeline End-to-End](#data-pipeline-end-to-end)
7. [Analytical Methodology & Design Decisions](#analytical-methodology--design-decisions)
8. [Dashboard Visualization Overview](#dashboard-visualization-overview)
9. [Verified Results & Reference Metrics](#verified-results--reference-metrics)
10. [Installation & Execution (Windows)](#installation--execution-windows)
11. [Testing and Validation](#testing-and-validation)
12. [Data Provenance & Synthetic Data Disclaimer](#data-provenance--synthetic-data-disclaimer)
13. [Known Limitations & Scope Separation (Weeks 1–4)](#known-limitations--scope-separation-weeks-14)
14. [Repository Structure & Development Notes](#repository-structure--development-notes)
15. [License](#license)

---

## Project Overview & Business Problem

Physical retail expansion decisions rely heavily on understanding how prospective store catchments overlap and how pedestrian or vehicular trajectories move across commercial corridors. Conventional evaluation inputs carry well-known gaps:

1. **Static Demographics:** Census figures capture residential density rather than intra-day corridor movement (`08:00–22:00 IST`).
2. **POS Blindspots:** Existing point-of-sale data records only completed in-store transactions at open sites and reveals nothing about cross-corridor exposure between candidate locations.
3. **Privacy & Licensing Constraints:** Commercial Mobile Advertising ID (MAID) feeds carry cost, consent, and regulatory complexity that make them unsuitable for reproducible open engineering portfolios.

**GeoPulse** pairs a deterministic, seed-locked synthetic GPS telemetry generator (`geopulse_synthetic_v1`, seed `42`) with Apache Sedona planar geometry, Snowflake/dbt dimensional modeling, in-memory DuckDB SQL parity verification, a dual-mode FastAPI service, and an official Kepler.gl v3.2.6 React dashboard. Throughout the pipeline, GeoPulse strictly distinguishes **observed spatial co-presence of synthetic devices** from **actual human footfall, commercial customers, or revenue impact**.

---

## Use Case: Specialty Coffee Site Selection in Indiranagar

GeoPulse models an expansion evaluation for four hypothetical candidate storefront sites in the **Indiranagar commercial corridor, Bengaluru** (`[12.965, 12.990]°N`, `[77.625, 77.655]°E`):

| Store ID | Candidate Store Name | Coordinates (WGS 84) | Catchment Buffer |
| :--- | :--- | :---: | :---: |
| `STORE_A` | GeoPulse Coffee A | `12.9760°N, 77.6320°E` | `500 m` regular 32-gon |
| `STORE_B` | GeoPulse Coffee B | `12.9780°N, 77.6400°E` | `500 m` regular 32-gon |
| `STORE_C` | GeoPulse Coffee C | `12.9810°N, 77.6480°E` | `500 m` regular 32-gon |
| `STORE_D` | GeoPulse Coffee D | `12.9860°N, 77.6380°E` | `500 m` regular 32-gon |

Using `10,000` simulated pings across `500` synthetic devices (`16 Nov 2026, 8:00 AM – 17 Nov 2026, 6:52 AM IST`), the platform measures geometric lens intersections, multi-catchment device exposure, cross-catchment transition timing/speeds, and diurnal hourly peaks.

---

## Project Objectives & Capabilities

- **Reproducible Synthetic Telemetry (`src/data_generator.py`, `src/data_quality.py`):** Seed-deterministic GPS generation with diurnal time budgeting, inward boundary reflection, and velocity-clamped movement modes (`pedestrian_walking`, `stationary_dwell`, `vehicular_transit`).
- **Metric Spatial Join Pipeline (`src/spatial_analysis.py`, `src/retail_mobility_analytics.py`):** Projects WGS 84 points into **UTM Zone 43N (`EPSG:32643`)** using PySpark & Apache Sedona, constructs regular 32-gon `500 m` buffers (`780,361.29 m²`), and joins `4,051` catchment memberships.
- **Independent Python Reference Engine (`src/temporal_mobility_analytics.py`):** Pure-Python implementation of UTM projection, Sutherland-Hodgman polygon clipping, anomaly segmentation, pairwise overlap, PCTR transitions, PHI/LAHS temporal profiling, and multi-store exposure accounting.
- **Warehouse ELT & Offline SQL Parity (`dbt/geopulse_analytics/`, `tests/test_dbt_offline_reconciliation.py`):** Snowflake-dialect dbt staging, intermediate, and analytical mart models validated offline via `dbt parse` / `dbt compile` and in-memory DuckDB parity (`22` reconciliation tests). Live Snowflake execution is not verified in the current validation pass.
- **Controlled Offline-Default REST API (`backend/app/`):** FastAPI service defaulting to deterministic mock-mode data access (`DATA_SOURCE_MODE=mock`) alongside a `snowflake` OAuth adapter (`role=GEOPULSE_READ_ONLY`, explicit failure surfacing without silent fallback) and `/api/analytics/h3-hourly`.
- **Uber H3 Spatio-Temporal Aggregation (`src/h3_aggregation.py`, `src/h3_spark_aggregation.py`):** Maps GPS pings onto discrete H3 hexagonal grids at resolutions **9 (`~174 m`)** and **10 (`~66 m`)** across dense `24`-hour IST grids (`21,624` canonical rows: `4,117` observed, `17,507` `no_observation` with `NULL` movement ratios), backed by both a Python reference engine and a PySpark engine guarded by a `4 GiB` host RAM preflight check.
- **Airflow Orchestration Framework Developed (`airflow/`, Live Execution Pending):** Dual-venv container scaffold (`apache/airflow:2.11.2-python3.12`, PostgreSQL 16, `LocalExecutor`, OpenJDK 11) defining `geopulse_daily_pipeline` (`preflight_check -> pyspark_h3_daily -> dbt_debug -> dbt_run -> dbt_test`). Verified offline via AST/stub tests (`4/4` passed); Docker/Airflow runtime execution is not validated live.
- **Interactive 3D H3 & Catchment UI (`frontend/`):** React 18 + Redux dashboard mounting official Kepler.gl (`@kepler.gl/components@3.2.6`) on Carto DarkMatter (with `© CARTO` / `© OpenStreetMap contributors` attribution) with a native **3D `hexagonId` extrusion layer**, interactive **24-hour IST slider (`00:00–23:00`)** with resolution `9`/`10` & date switching, synchronized SVG H3 polygon fallback (`h3-js@3.7.2`), permanent store labels, and structured hover tooltips.

---

## System Architecture

```mermaid
flowchart TD
    subgraph L1 ["1. Synthetic Telemetry & QA (Week 1)"]
        GEN["src/data_generator.py<br/>(Seed 42 Kinematics & Diurnal Budgets)"] --> CSV["data/raw/synthetic_mobility_pings.csv<br/>(10,000 Pings | 500 Devices | UTC ISO-8601)"]
        CSV --> QA["src/data_quality.py<br/>(Schema, BBox & Velocity Checks)"]
    end

    subgraph L2 ["2. Distributed Spatial Joins (Week 2)"]
        CSV --> SEDONA["src/spatial_analysis.py<br/>(PySpark 3.5 + Apache Sedona 1.9.1)"]
        STORES["data/reference/synthetic_store_locations.csv<br/>(4 Candidate Stores, EPSG:4326)"] --> SEDONA
        SEDONA --> UTM["UTM 43N Projection (EPSG:32643)<br/>500m 32-gon Buffers + ST_Intersects"]
        UTM --> MEM["Catchment Memberships (4,051 Rows)"]
    end

    subgraph L3 ["3. Warehouse ELT: Snowflake & dbt (Weeks 2–3)"]
        CSV --> RAW["GEOPULSE_DB.RAW<br/>raw_mobility_pings | raw_store_catchment_memberships"]
        MEM --> RAW
        RAW --> STG["Staging Views (GEOPULSE_DB.ANALYTICS)<br/>stg_mobility_pings | stg_store_catchment_memberships"]
        STG --> INT["Intermediate Views<br/>int_store_spatial_states (60,000)<br/>int_store_pairwise_device_transitions (194)<br/>int_store_memberships_overlap_tagged (4,051)"]
        INT --> MARTS["Analytical Marts (dbt SQL Models)<br/>fct_network_cannibalization_summary | fct_store_cannibalization_analysis<br/>fct_store_pairwise_overlap | fct_store_pairwise_hourly_overlap<br/>fct_store_cross_catchment_transitions | fct_store_temporal_opportunity"]
    end

    subgraph L4 ["4. Independent Parity & Offline Verification"]
        CSV --> PY["src/temporal_mobility_analytics.py<br/>(Reference Engine)"]
        MEM --> PY
        MARTS --> DUCK["tests/test_dbt_offline_reconciliation.py<br/>(In-Memory DuckDB Parity)"]
        PY -.-> DUCK
    end

    subgraph L5 ["5. Serving & 3D Geospatial Map UI (Weeks 3–4)"]
        MARTS --> API["FastAPI Backend (backend/app/)<br/>DataAccessLayer: Snowflake OAuth Live | Mock + /api/analytics/h3-hourly"]
        H3REF["Week 4 H3 Res 9/10 Engine<br/>(src/h3_aggregation.py & h3_spark_aggregation.py)"] --> API
        API --> UI["React 18 + Redux + Kepler.gl v3.2.6<br/>(3D H3 hexagonId + 24h IST Slider + SVG H3 Fallback)"]
    end

    subgraph L6 ["6. Authored Orchestration Scaffold & Future Extensions (Pending Live Run)"]
        H3SPARK["airflow/dags/geopulse_daily_pipeline.py<br/>preflight -> pyspark_h3_daily -> dbt_debug/run/test"] -. "Authored scaffold: local H3 CSV<br/>& existing Week 1–3 Snowflake marts (pending)" .-> MARTS
        MARTS -. "Future" .-> OSM["OSM / OSRM Walking Isochrones & H3 Snowflake Ingestion"]
    end
```

---

## Technology Stack

| Layer | Technologies | Implemented Purpose |
| :--- | :--- | :--- |
| **Simulation & QA** | Python 3.12 (Standard Library) | Trajectory simulation (`seed=42`), schema validation, kinematic clamping, reference analytical engine |
| **Spatial Processing** | PySpark 3.5, Apache Sedona 1.9.1, OpenJDK 11, pure-Java Windows Hadoop shim | `EPSG:4326` -> `EPSG:32643` projection, 32-gon buffering, spatial containment joins (`tools/shims/`) |
| **Warehouse & ELT** | Snowflake (`GEOPULSE_DB`), dbt Core 1.12.7 / `dbt-snowflake` 1.12.5 *(container)*; local Windows `venv/` uses `dbt-snowflake` 1.8.4 | Raw tables (`RAW`), staging/intermediate views & 10 analytical marts (`ANALYTICS`), singular invariant tests |
| **Offline SQL Parity** | DuckDB (in-memory), `pytest`, Python `unittest` | Executing Snowflake-dialect dbt SQL locally against CSV fixtures to verify 1:1 Python parity |
| **Backend Service** | FastAPI, Pydantic / `pydantic-settings`, `snowflake-connector-python`, Uvicorn | REST API (`/api/*`), dual `MockDataAccessLayer` / `SnowflakeDataAccessLayer`, OAuth serialization |
| **Orchestration (Week 4 Scaffold)** | Apache Airflow `2.11.2`, PostgreSQL `16-alpine`, `LocalExecutor`, dual Docker venvs | Daily DAG (`0 2 * * *`) **scaffold (live Docker run pending)**: memory/path preflight, Spark H3 (`PySpark 3.5.9`, `H3 4.5.1`), `dbt-core 1.12.7` / `dbt-snowflake 1.12.5` |
| **Frontend UI** | React 18, Redux, `@kepler.gl/components@3.2.6` (deck.gl / WebGL), `mapbox-gl@1.13.1`, `h3-js@3.7.2`, Vite 6, Lucide React | 3D H3 `hexagonId` layer + 5 GeoJSON layers, 24h IST slider/playback, Carto DarkMatter basemap, SVG H3 fallback |

---

## Data Pipeline End-to-End

1. **Raw Telemetry Generation (`10,000` rows):** `src/data_generator.py` generates `10,000` UTC ISO-8601 GPS pings across `500` synthetic devices (`2026-11-16T02:30:07.600Z` to `2026-11-17T01:22:00.701Z`), strictly validated by `src/data_quality.py`.
2. **Spatial Buffer Join (`4,051` memberships):** `src/spatial_analysis.py` projects points into UTM 43N (`EPSG:32643`) and evaluates `ST_Intersects` against 500 m regular 32-gon catchments around the 4 candidate stores, matching `4,051` `(ping_id, store_id)` records across `3,956` unique pings and `350` unique devices.
3. **dbt Warehouse Staging (`GEOPULSE_DB.ANALYTICS`):** `stg_mobility_pings` and `stg_store_catchment_memberships` cast UTC `TIMESTAMP_TZ` to local `Asia/Kolkata` (`TIMESTAMP_NTZ`: `2026-11-16 08:00:07.600` to `2026-11-17 06:52:00.701`) and derive `calendar_date`, `hour_of_day`, and diurnal dayparts (`morning`, `afternoon`, `evening`, `night`).
4. **Trajectory & State Modeling:**
   - `int_store_spatial_states`: Preserves the full `10,000`-ping universe across all `6` unordered store pairs (`60,000` rows: `ORIGIN_ONLY`, `DEST_ONLY`, `SHARED_PAIR`, `OUTSIDE_PAIR`).
   - `int_store_pairwise_device_transitions`: Extracts `194` valid directed transitions across `12` ordered pairs using `LEAD(...) IGNORE NULLS` with anomaly hard breaks (`> 15.0 m/s` or simultaneous coordinate conflicts).
5. **Analytical Marts & API Serving:** Offline-validated dbt models and canonical mock-mode endpoints expose exploratory spatial overlap, hourly profiles, transitions, and H3 telemetry over `/api/*` to the React/Kepler.gl frontend.

---

## Analytical Methodology & Design Decisions

### 1. 500 m Catchment Buffers (Planar Metric Geometry)
All buffers are built in **UTM Zone 43N (`EPSG:32643`)** rather than angular degrees (`EPSG:4326`), matching Apache Sedona's 8-segments-per-quadrant 32-sided regular polygon (`N = 32`, `33`-vertex closed ring):

$$A_{32} = 16 \cdot r^2 \cdot \sin\left(\frac{\pi}{16}\right) \approx 780,361.29\text{ m}^2 \quad (r = 500.0\text{ m})$$

### 2. Spatial Intersections (Sutherland-Hodgman Clipping)
Physical intersection lenses between overlapping catchment 32-gons are computed via exact UTM 43N Sutherland-Hodgman convex polygon clipping (`src/temporal_mobility_analytics.py`) and reprojected to WGS 84 GeoJSON polygons for Kepler.gl visualization. Three candidate store pairs physically intersect (`STORE_A–STORE_B`, `STORE_B–STORE_D`, `STORE_B–STORE_C`); the remaining three pairs are physically disjoint (`0.00 m²`).

### 3. Unique Device Visitation & Multi-Store Exposure
Each device observed inside at least one catchment (`350` devices) is partitioned cleanly into **single-store exclusive devices** (`216`, `61.71%`) vs. **multi-store exposed devices** observed across $\ge 2$ distinct catchments (`134`, `38.29%`). All denominators use `NULLIF(..., 0)` so undefined ratios remain `NULL` / JSON `null` instead of coercing to zero.

### 4. Pairwise Store Overlap (`GOR`, `DJI`, `DOC`, Active-Hour Overlap)
- **Geometric Overlap Ratio (`GOR`):** $\text{Area}(A \cap B) / \text{Area}(A \cup B)$.
- **Device Jaccard Index (`DJI`):** $|D_A \cap D_B| / |D_A \cup D_B|$.
- **Device Overlap Coefficient (`DOC`):** $|D_A \cap D_B| / \min(|D_A|, |D_B|)$.
- **Same-Hour Shared Devices:** Evaluates shared devices present in both stores `a` and `b` within the **same operating hour** (`08:00–21:59 IST`), averaged over active shared hours (`mean_hourly_shared_devices`) and peaked via `MAX` (`peak_hourly_shared_devices`).

### 5. Temporal Transitions (`PCTR`, Median Duration, Speed)
Directed migrations $A \to B$ require departure from the last consecutive `ORIGIN_ONLY` observation and arrival at the earliest eligible `DEST_ONLY` observation within `60` minutes without intervening anomaly breaks (`step speed > 15.0 m/s` or simultaneous teleportation). **Pairwise Catchment Transition Rate (`PCTR`)** evaluates distinct qualifying origin devices across `15 m`, `30 m`, and `60 m` windows (`0 <= U_15m <= U_30m <= U_60m <= N_orig`). Transit duration reports exact `median_transit_minutes` (never mislabeled as mean).

### 6. Temporal Opportunity (`PHI`, `LAHS`) & Scientific Guardrails
**Peak Hour Index (`PHI`)** compares peak hourly pings to the 14-hour median (`08:00–21:59 IST`, earliest-hour tie breaking, zero-median `NULL` guard); **Low-Activity Hour Share (`LAHS`)** measures the fraction of operating hours strictly below `50%` of the store median. Composite "Conversion Readiness Score" (`CRS`) metrics remain permanently excluded due to the absence of POS transaction data.

### 7. Week 4 Uber H3 Spatio-Temporal Aggregation & Airflow Orchestration
- **Dual-Resolution H3 Indexing (`src/h3_aggregation.py`, `src/h3_spark_aggregation.py`):** Projects valid synthetic GPS pings onto deterministic Uber H3 hexagons at **Resolution 9 (`~174 m` edge)** and **Resolution 10 (`~66 m` edge)** over dense `24`-hour IST windows (`2026-11-16` and `2026-11-17`). Canonical 10K output yields **`21,624` dense rows** (`3,912` Res 9 across `163` cell-dates + `17,712` Res 10 across `738` cell-dates; `4,117` active hour-cell observations; `17,507` `no_observation` windows).
- **`no_observation` vs. `unserved` Semantics:** Missing telemetry hours/cells are explicitly tagged `observed_catchment_status_in_hour = 'no_observation'` with zero pings and SQL `NULL` / JSON `null` movement ratios (`non_vehicular_share`, `stationary_dwell_ratio`). Observed pings outside all `500 m` store catchments are distinctly tagged `unserved` so missing data is never confused with zero market demand.
- **Airflow Orchestration Scaffold & Snowflake Auth/Role Boundary (`airflow/`):** Containerized `apache/airflow:2.11.2-python3.12` + `postgres:16-alpine` (`LocalExecutor`, OpenJDK 11) with isolated Spark and dbt (`dbt-core==1.12.7`, `dbt-snowflake==1.12.5`) virtual environments defines `geopulse_daily_pipeline` (`0 2 * * *`): `preflight_check -> pyspark_h3_daily -> dbt_debug -> dbt_run -> dbt_test`. Both `src/h3_spark_aggregation.py` and the DAG enforce a non-negotiable **`4 GiB` available memory safeguard** prior to launching PySpark. Because no automated H3-to-Snowflake table loader or H3 dbt marts exist, `pyspark_h3_daily` writes **local CSV** outputs only (`data/processed/week4_h3_spark/run_date={{ ds }}`), while `dbt_run`/`dbt_test` target existing Week 1–3 Snowflake models. **Important Safety Boundary:** `.env.airflow.example` defaults `SNOWFLAKE_ROLE=GEOPULSE_READ_ONLY` so no template grants write privileges by default; consequently `dbt_run` (model DDL) requires a separate, least-privilege dbt transformation role (never `ACCOUNTADMIN`) and a validated noninteractive authentication method rather than the app's interactive `OAUTH_AUTHORIZATION_CODE` browser flow. Live Docker/Snowflake orchestration has **not** been executed.

---

## Dashboard Visualization Overview

![GeoPulse Spatial Intelligence Dashboard (1440×900)](reports/visual_qa/01_main_dashboard_1440x900.png)

**Verified Visual QA Evidence (`1440×900`, `100%` zoom):**
- **Main Dashboard Overview:** [01_main_dashboard_1440x900.png](reports/visual_qa/01_main_dashboard_1440x900.png)
- **Official Kepler.gl 3D H3 & Overlap Lens View:** [02_kepler_map_1440x900.png](reports/visual_qa/02_kepler_map_1440x900.png)
- **Corridor Mobility & Overlap Insights:** [03_corridor_insights_1440x900.png](reports/visual_qa/03_corridor_insights_1440x900.png)
- **Store Breakdown & Overlap Matrix:** [04_store_table_overlap_1440x900.png](reports/visual_qa/04_store_table_overlap_1440x900.png)
- **Directed Transitions & Footer Disclaimer:** [05_transitions_table_footer_1440x900.png](reports/visual_qa/05_transitions_table_footer_1440x900.png)
- **SVG Vector Topology Fallback:** [06_svg_topology_fallback_1440x900.png](reports/visual_qa/06_svg_topology_fallback_1440x900.png)

![GeoPulse Kepler.gl 3D H3 and Overlap Lens View (1440×900)](reports/visual_qa/02_kepler_map_1440x900.png)

The React frontend ([frontend/](frontend/)) exposes two switchable geospatial engines sharing unified store filters, layer checkboxes, an interactive **24-hour IST slider & playback bar** ([H3TimeControls.jsx](frontend/src/components/H3TimeControls.jsx)), corridor insights ([AnalyticsInsights.jsx](frontend/src/components/AnalyticsInsights.jsx)), feature inspection ([MapFeatureInspector.jsx](frontend/src/components/MapFeatureInspector.jsx)), and dynamic IST window formatting:

- **Official Kepler.gl v3.2.6 Engine ([KeplerGlMap.jsx](frontend/src/components/KeplerGlMap.jsx), lazy-loaded via `React.Suspense`):** Renders the **3D `hexagonId` H3 layer** (`h3_3d_layer`, extruded by `total_pings` over a teal-to-amber-to-red sequential ramp with concise hover telemetry and `45°` 3D camera pitch) alongside `candidate_stores` (`PointLayer` with high-contrast dark pill labels for `STORE_A`–`STORE_D` and store names), `store_catchments` (`500 m` 32-gons), `overlap_lens` (`3` high-contrast orchid-magenta intersecting lenses), `directed_transitions` (`12` directional corridors), and `mobility_observations` over a token-free **Carto DarkMatter** basemap (falling back transparently to Kepler's built-in `no_map` offline style if tiles cannot load). Selecting a store focuses secondary layers while retaining store markers/labels for arc-endpoint context.
- **24-Hour IST Explorer & Playback ([H3TimeControls.jsx](frontend/src/components/H3TimeControls.jsx)):** Supports switching H3 resolution (`9` / `10`), switching local date (`2026-11-16` / `2026-11-17`), keyboard-accessible scrubbing across `00:00–23:00 IST`, `900 ms` Play/Pause animation, Prev/Next/Reset controls, an optional toggle to display `no_observation` footprint polygons, and honest empty-hour status banners (`16:00 IST` on `2026-11-16` and `07:00–23:00 IST` on `2026-11-17` report `0` pings and `No observation` rather than synthetic interpolation).
- **SVG Topology Fallback ([CustomSvgMap.jsx](frontend/src/components/CustomSvgMap.jsx)):** Planar projection canvas rendering real `h3-js@3.7.2` H3 hex boundaries (`h3ToGeoBoundary`), anti-overlap pill labels (`STORE_B` offset below its marker opposite `STORE_D`), compact layer legend, zoom/pan controls, dynamic overlap lenses, and tooltips displaying observed store device counts, catchment radii (`500 m`), and cell-level movement ratios.

---

## Verified Results & Reference Metrics

### Canonical 10,000-Ping Dataset (`geopulse_synthetic_v1`, Seed `42`)

| Metric Scope | Entity | Verified Values |
| :--- | :--- | :--- |
| **Network Summary** (`fct_network_cannibalization_summary`) | Study Area (`GEOPULSE_STUDY_AREA`) | `350` distinct devices in catchments · `216` single-store (`61.71%`) · `134` multi-store (`38.29%`) · Window: `16 Nov 2026, 8:00 AM – 17 Nov 2026, 6:52 AM IST` |
| **Store Breakdown** (`fct_store_cannibalization_analysis`) | `STORE_A` / `STORE_B` / `STORE_C` / `STORE_D` | Devices: `146` / `146` / `127` / `105` · Multi-store %: `44.52%` / `74.66%` / `55.12%` / `60.95%` |
| **Intersecting Pair** (`fct_store_pairwise_overlap`) | `STORE_A – STORE_B` | Lens Area `29,518.22 m²` · GOR `0.0193` · Shared Devices `56` · DJI `0.2373` · DOC `0.3836` · Shared Lens Pings `60` · Mean/Peak Hourly Shared `4.33` / `9` |
| **Intersecting Pair** (`fct_store_pairwise_overlap`) | `STORE_B – STORE_D` | Lens Area `23,003.02 m²` · GOR `0.0150` · Shared Devices `40` · DJI `0.1896` · DOC `0.3810` · Shared Lens Pings `19` · Mean/Peak Hourly Shared `3.18` / `6` |
| **Intersecting Pair** (`fct_store_pairwise_overlap`) | `STORE_B – STORE_C` | Lens Area `16,111.54 m²` · GOR `0.0104` · Shared Devices `50` · DJI `0.2242` · DOC `0.3937` · Shared Lens Pings `16` · Mean/Peak Hourly Shared `4.30` / `7` |
| **Disjoint Pairs** (`fct_store_pairwise_overlap`) | `A–C` / `A–D` / `C–D` | Lens Area `0.00 m²` · GOR `0.0000` · Shared Lens Pings `0` · Shared Devices `17` / `20` / `19` (non-concurrent corridor visits) |
| **Cross-Catchment Transitions** (`194` total across `12` pairs) | Top pair (`STORE_B -> STORE_A`) | `26` transitions · `PCTR_60m = 0.1781` · Median transit `0.96 min` (`STORE_A -> STORE_B`: `23` transitions, `PCTR_60m = 0.1575`, median transit `0.82 min`) |
| **Temporal Opportunity** (`08:00–21:59 IST`) | `STORE_A`..`STORE_D` | PHI: `2.43` / `2.06` / `1.67` / `2.71` · LAHS: `0.2857` / `0.3571` / `0.2857` / `0.2857` |

### 100K Local Workstation Spatial Benchmark (`Run 1` — Explicitly Scoped)

Executed `2026-11-25` via `scripts/benchmark_100k.py` ([MID_PROJECT_TECHNICAL_REVIEW.md](reports/archive/MID_PROJECT_TECHNICAL_REVIEW.md)):

- **Workload & Runtime:** `100,000` synthetic pings (`5,000` devices, seed `42`) processed on a **single-node local workstation** using PySpark `3.5.9` + Apache Sedona `1.9.1` (`local[2]`, Java 11, `1,536 MB` heap, custom pure-Java Hadoop shim `tools/shims/`).
- **Measured Output:** Total wall-clock time **`24.002 s`** (`12.701 s` pipeline execution); matched **`43,283` catchment memberships** across **`42,105` distinct matched pings** and **`3,631` distinct matched devices** (`Peak Java Worker RSS: 894.09 MB`).
- **Scope Boundary:** This benchmark measured local spatial containment join throughput only (`store_catchments`, `store_catchment_memberships`, `store_catchment_summary`); it did **not** load 100K data into Snowflake, execute 100K dbt marts, or validate distributed multi-node / million-record clusters.

---

## Installation & Execution (Windows)

### Prerequisites
- **Python 3.12+** — reproducible manifests provided in [requirements-backend.txt](requirements-backend.txt) (FastAPI + Snowflake DAL), [requirements-spatial.txt](requirements-spatial.txt) (PySpark `3.5.9` + Sedona `1.9.1` + H3 `4.5.1`), and [requirements-dev.txt](requirements-dev.txt) (unified offline `pytest` runner combining backend, DuckDB parity, HTTP `TestClient`, and spatial/H3 suites)
- **Node.js 20+ / npm** (for React + Vite frontend; `h3-js@3.7.2` and `mapbox-gl@1.13.1` declared directly in [frontend/package.json](frontend/package.json))
- *(Optional for live cloud mode)* Snowflake account access + `dbt-snowflake` in a separate dbt environment (`venv/` uses `1.8.4` locally on Windows; `airflow/Dockerfile` uses `dbt-core==1.12.7` + `dbt-snowflake==1.12.5`)
- *(Optional for containerized scheduling)* Docker Desktop + `>= 4.00 GiB` free Linux/WSL2 RAM headroom

### 1. Python & Environment Configuration
Create a Python 3.12 virtual environment for backend/testing and copy [.env.example](.env.example) to `.env`. By default, `DATA_SOURCE_MODE=mock` runs completely offline without cloud credentials:

```powershell
python -m venv .venv-unified
.\.venv-unified\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv-unified\Scripts\python.exe scripts/bootstrap_offline_fixtures.py
```

*(Note: `scripts/bootstrap_offline_fixtures.py` deterministically regenerates the gitignored `data/raw/synthetic_mobility_pings.csv`, Week 2 `data/processed/*` catchment/membership/hourly CSVs, and `tools/shims/windows-hadoop-shim.jar` on Windows so offline `pytest` and mock backend endpoints work cleanly on a fresh checkout. Pass `--engine spark` to execute the PySpark/Sedona Week 2 pipeline when Java 11+, cached Sedona JARs, and sufficient RAM are available.)*

*(For lightweight backend serving only without Spark/DuckDB test tools, install `-r requirements-backend.txt` instead.)*

To connect to live Snowflake instead, set `DATA_SOURCE_MODE=snowflake` along with `SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER`, `SNOWFLAKE_AUTHENTICATOR`, `SNOWFLAKE_ROLE`, `SNOWFLAKE_WAREHOUSE`, `SNOWFLAKE_DATABASE`, and `SNOWFLAKE_SCHEMA` inside `.env`.

### 2. Install Frontend Dependencies

```powershell
npm.cmd --prefix frontend install
```

### 3. Start Backend API (`127.0.0.1:8000`)

```powershell
.\.venv-unified\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

- OpenAPI Docs: `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/api/health`

### 4. Start Frontend Dashboard (`localhost:3000`)

In a second terminal (`frontend/vite.config.js` configures port `3000` and proxies `/api` requests to `http://127.0.0.1:8000`):

```powershell
npm.cmd --prefix frontend run dev
```

Open **`http://localhost:3000/`** in your browser. Note that if the backend is unreachable or Snowflake authentication fails, the dashboard displays an honest error state instead of silently masquerading mock fixtures as live data.

### 5. Optional Containerized Airflow Stack (Authored Scaffold — Not Executed Live)

To prepare the Week 4 Airflow Compose stack ([airflow/docker-compose.yml](airflow/docker-compose.yml)) for local review, copy the two zero-secret templates to their gitignored targets before running Docker:

```powershell
Copy-Item .env.airflow.example .env.airflow
Copy-Item airflow/profiles/profiles.yml.example airflow/profiles/profiles.yml
docker compose -f airflow/docker-compose.yml up --build
```

*(Note: `.env.airflow.example` defaults to `GEOPULSE_READ_ONLY`, which cannot execute `dbt_run` model DDL; unattended scheduled dbt transformations also require a validated noninteractive Snowflake authentication method and a dedicated least-privilege transformation role rather than the backend app's interactive `OAUTH_AUTHORIZATION_CODE` browser flow or `ACCOUNTADMIN`.)*

*(For Snowflake DDL setup and dbt deployment steps, see [docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md](docs/WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md).)*

---

## Testing and Validation

### 1. Unified Offline Python Suite (`272` passed, `2` Spark JVM skipped; `274` total collected)

*(Note: `test_health_endpoint` isolates offline mock mode inside `tests/test_api.py`; setting `DATA_SOURCE_MODE=mock` in PowerShell ensures any local Snowflake settings in `.env` do not alter other suite behavior. `tests/test_h3_api.py` uses Starlette/AnyIO `TestClient` loopback `socketpair()`, so it requires host socket access rather than a loopback-restricted terminal sandbox.)*

```powershell
.\.venv-unified\Scripts\python.exe scripts/bootstrap_offline_fixtures.py
$env:DATA_SOURCE_MODE = 'mock'
.\.venv-unified\Scripts\python.exe -m pip check
.\.venv-unified\Scripts\python.exe -m pytest tests/ -v
```

| Test Suite | Passed | Scope |
| :--- | :---: | :--- |
| `tests/test_study_area_spec.py` | 9 | Bounding box, WGS 84 / UTM contracts, schema constants |
| `tests/test_data_generator.py` | 20 | Kinematic speeds, diurnal windows, seed `42` determinism |
| `tests/test_data_quality.py` | 36 | CSV contract enforcement, duplicate/boundary/velocity checks |
| `tests/test_spatial_analysis.py` | 58 | Planar UTM projection, 32-gon buffering, Sedona membership parity |
| `tests/test_retail_mobility_analytics.py` | 53 | IST dayparts & Week 2 PySpark aggregations |
| `tests/test_temporal_mobility_analytics.py` | 23 | Polygon clipping, `194` intermediate transition events, cannibalization, hourly parity |
| `tests/test_dbt_offline_reconciliation.py` | 22 | In-memory DuckDB parity for all Snowflake dbt marts (`12` aggregate transition pairs) & invariants |
| `tests/test_api.py` | 21 | FastAPI endpoints, Pydantic contracts, mock DAL caching & OAuth/Snowflake DAL mocking |
| `tests/test_h3_api.py` | 6 | `/api/analytics/h3-hourly` HTTP `TestClient` serialization/filters/`400`/`404`/`422` & 21,624×19 Phase 1A.1 parity |
| `tests/test_airflow_dag_integrity.py` | 4 | Offline AST, Airflow `LocalExecutor` topology, cgroup/meminfo preflight, zero secret literals |
| `tests/test_h3_aggregation.py` | 9 | H3 res 9/10 grid determinism, 10K canonical reconciliation, `no_observation` vs `unserved` |
| `tests/test_h3_spark_aggregation.py` | 11 *(+2 skipped; 14 subtests)* | PySpark H3 schema/parity/preflight checks (`TestLiveSparkParityIntegration` skipped unless `RUN_SPARK_TESTS=1`) |
| **Unified Offline Total** | **272** | **0 failures (`274` collected incl. `2` skipped live Spark tests)** |

- **Live Spark Parity Evidence & Guardrails:** When executed with `RUN_SPARK_TESTS=1` (Java 11 + `tools/shims/windows-hadoop-shim.jar`), `test_spark_10k_canonical_parity_with_phase1a1` **passed** (`21,624` H3 hourly rows + `10,000` ping assignments reconciled against Phase 1A.1). The edge-case test (`test_spark_optional_provenance_empty_input_invalid_and_duplicates`) requires `>= 4.00 GiB` free RAM at session launch (recommended `>= 6.00 GiB` workstation headroom) and remains pending when free host RAM drops below threshold.

### 2. Frontend Unit, Kepler.gl Integration & Production Build

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
```

- `npm.cmd --prefix frontend test`: **29/29 passed** (`components.test.js` `11` incl. provenance guard, CSS cascade & accessibility audit; `kepler_integration.test.js` `14` incl. overlap lens, contrast labels & concise tooltips; `h3_layer_and_slider.test.js` `4` via `node --test`)
- `npm.cmd --prefix frontend run build`: **Exit code `0`** (Vite `v6.4.6` production bundle in `frontend/dist/` with lazy `KeplerGlMap` code-split chunk)

### 3. Offline dbt & Warehouse Scope

- **Offline SQL & Parse Verification:** `dbt parse --project-dir dbt/geopulse_analytics --profiles-dir airflow/profiles --no-version-check` exits `0` (`1` generic-test deprecation notice on `intermediate_week3.yml` preserved for dbt `1.8.4` compatibility), and all SQL logic is reconciled offline against Python via DuckDB (`22` tests in `tests/test_dbt_offline_reconciliation.py`).
- **Live Cloud Scope Boundary:** Live Snowflake integration and loading are **not verified** in the current validation pass (local `dbt/geopulse_analytics/target/run_results.json` reflects `193` offline `dbt compile` results from `2026-12-07`; automated H3-to-Snowflake ingestion and H3 dbt marts remain pending).

### 4. Final Validation Summary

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

*(Note: `272 passed, 2 skipped` represents `266` general offline Python tests + `6` H3 API `TestClient` tests; `2` live Spark JVM tests in `TestLiveSparkParityIntegration` were skipped because `RUN_SPARK_TESTS != 1`. Explicit non-validated scope: **Live Snowflake integration not verified · Docker/Airflow execution not verified · Live Spark JVM integration tests not executed**.)*

### 5. Milestone Completion Reports

- **Week 1 — Data Generation & Foundations:** [WEEK1_COMPLETION_REPORT.md](reports/WEEK1_COMPLETION_REPORT.md)
- **Week 2 — Spatial Engineering & Analytics:** [WEEK2_COMPLETION_REPORT.md](reports/WEEK2_COMPLETION_REPORT.md)
- **Mid-Project Review (100K-Ping Benchmark):** [MID_PROJECT_TECHNICAL_REVIEW.md](reports/archive/MID_PROJECT_TECHNICAL_REVIEW.md)
- **Week 3 — Mobility Analytics & Dashboard:** [WEEK3_COMPLETION_REPORT.md](reports/WEEK3_COMPLETION_REPORT.md)
- **Week 4 — Automation & Final Refinement:** [WEEK4_COMPLETION_REPORT.md](reports/WEEK4_COMPLETION_REPORT.md)
- **Historical Archive:** [reports/archive/](reports/archive/)

---

## Data Provenance & Synthetic Data Disclaimer

> [!IMPORTANT]
> **Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization.**
>
> All GPS pings, UUID identifiers, candidate store coordinates (`STORE_A`–`STORE_D`), and derived mobility metrics in GeoPulse are **100% synthetically simulated** (`geopulse_synthetic_v1`, `seed=42`). No consumer GPS feeds, telecom records, or Mobile Advertising IDs (MAIDs) are collected, stored, or processed. Candidate store overlap and cross-catchment transitions provide exploratory spatial intelligence for hypothetical retail locations—they do **not** measure actual customer visits, purchasing behavior, brand switching, or revenue loss.

---

## Known Limitations & Scope Separation (Weeks 1–4)

### Technical Limitations
1. **Planar Radius vs. Pedestrian Routing:** Catchments use `500 m` straight-line Euclidean buffers (`EPSG:32643`) rather than street-network walking distance or barrier-aware travel times.
2. **Spatial Proximity vs. Store Visit:** Presence within a `500 m` polygon or active H3 cell does not distinguish indoor retail entry from passersby on adjacent roads.
3. **Modeled Operating Window & Partial Day Telemetry:** Hourly opportunity (`PHI`/`LAHS`) assumes `08:00–21:59 IST`, whereas the `geopulse_synthetic_v1` dataset spans `22h 52m` (`16 Nov 2026, 8:00 AM – 17 Nov 2026, 6:52 AM IST`). Hours outside observed pings (e.g., `16 Nov 00:00–07:00`, `16:00` IST and `17 Nov 07:00–23:00` IST) carry explicit `no_observation` status and `NULL` ratios rather than synthetic interpolation.
4. **No Point-of-Sale Data:** Revenue, basket value, and conversion scoring (`CRS`) remain excluded.
5. **Workstation, CI & Runtime Validation Boundaries:** The 100K-ping benchmark evaluated single-node PySpark `local[2]` containment joins (`store_catchments`, `store_catchment_memberships`, `store_catchment_summary`) and did not benchmark millions of records. Live Snowflake integration, Airflow container execution (`GEOPULSE_READ_ONLY` template role cannot run DDL; unattended auth differs from interactive OAuth), and automated H3-to-Snowflake ingestion/dbt marts are **not verified** in this offline submission (`SnowflakeDataAccessLayer.get_h3_hourly_activity` returns HTTP `404`), and live Spark JVM H3 tests remain skipped when `RUN_SPARK_TESTS != 1`.

### Scope Separation
- **Offline-Validated Analytical Pipeline (Weeks 1–4):** Deterministic telemetry generation (`seed=42`) & QA, pure-Java Windows Hadoop shim, Python/Sedona `500 m` catchment joins (`4,051` memberships), 100K-ping local benchmark, Python reference temporal & H3 Res 9/10 engines, PySpark H3 engine (`4 GiB` RAM gate), Airflow orchestration framework & daily DAG (`4` offline AST/stub tests), DuckDB dbt SQL parity (`22` tests) & `dbt parse`, FastAPI mock-mode backend + `/api/analytics/h3-hourly`, React/Kepler.gl 3D dashboard, and deterministic clean-checkout bootstrap (`scripts/bootstrap_offline_fixtures.py`).
- **Not Verified / Pending Runtime Scope:** Live Snowflake integration & warehouse loading verification, Docker/Airflow runtime execution, live Spark JVM integration tests, automated H3-to-Snowflake ingestion & H3 dbt marts, GitHub Actions CI, and OpenStreetMap / OSRM walking-network isochrones.

---

## Repository Structure & Development Notes

```text
geopulse-hyperlocal-retail-mobility-analytics/
├── .env.example                            # Backend/Snowflake env template (no real credentials)
├── .env.airflow.example                    # Airflow Compose container env template (no real credentials)
├── .editorconfig                           # Shared formatting rules
├── .gitattributes                          # LF line-ending normalization
├── .gitignore                              # Excludes .env, .env.*, .venv*, node_modules, dist, data/raw|processed, logs, target
├── README.md                               # Project documentation & Week 4 release overview
├── requirements-spatial.txt                # Windows PySpark/Sedona/H3 (.venv) dependency manifest
├── requirements-backend.txt                # FastAPI & Snowflake backend runtime dependencies
├── requirements-dev.txt                    # Unified offline dev & pytest runner dependencies
├── airflow/
│   ├── Dockerfile                          # airflow:2.11.2-python3.12 + OpenJDK 11 + isolated Spark & dbt venvs
│   ├── docker-compose.yml                  # postgres:16-alpine + LocalExecutor init/webserver/scheduler
│   ├── .dockerignore                       # Container build context hygiene
│   ├── dags/geopulse_daily_pipeline.py     # Daily H3 PySpark -> dbt DAG with 4 GiB preflight check
│   └── profiles/profiles.yml.example       # Zero-secret dbt Snowflake env_var() profile template
├── backend/
│   └── app/
│       ├── api/endpoints.py                # FastAPI /api/* routes including /api/analytics/h3-hourly
│       ├── config.py                       # Pydantic settings & Snowflake OAuth config
│       ├── data/h3_hourly_canonical_10k.json # Compact canonical Phase 1A.1 H3 reference (21,624 rows expanded)
│       ├── data_access.py                  # MockDataAccessLayer & SnowflakeDataAccessLayer
│       ├── main.py                         # FastAPI app, CORS & /api/health
│       └── schemas.py                      # API response Pydantic models
├── data/
│   ├── reference/synthetic_store_locations.csv # Canonical 4 store coordinates
│   ├── raw/                                # Local generated CSVs (gitignored except .gitkeep)
│   └── processed/                          # Local Spark outputs (gitignored except .gitkeep)
├── dbt/
│   └── geopulse_analytics/
│       ├── dbt_project.yml                 # dbt project configuration
│       ├── README.md                       # dbt module notes
│       ├── models/                         # staging, intermediate & marts SQL + schema YAMLs
│       └── tests/                          # Singular SQL domain invariant tests
├── docs/
│   ├── DATA_DICTIONARY.md                  # Data contracts, bounds & kinematic rules
│   ├── PROJECT_CHARTER.md                  # Scope & governance
│   ├── TECHNICAL_OVERVIEW.md               # Architecture, ER diagram & formulas
│   └── WEEK3_SNOWFLAKE_DEPLOYMENT_RUNBOOK.md # Snowflake DDL, COPY INTO & deployment guide
├── frontend/
│   ├── index.html                          # Web app shell
│   ├── package.json                        # React 18, Redux, @kepler.gl/* 3.2.6, mapbox-gl 1.13.1, h3-js 3.7.2, Vite 6
│   ├── vite.config.js                      # Port 3000 + /api proxy to 127.0.0.1:8000
│   ├── src/
│   │   ├── App.jsx                         # Root dashboard, error handling & footer
│   │   ├── store.js                        # Redux store with keplerGlReducer & Carto style
│   │   ├── index.css                       # Dark-theme typography & utility styles
│   │   ├── components/                     # Header, KPIBanner, FilterBar, H3TimeControls, KeplerMap, KeplerGlMap, CustomSvgMap, AnalyticsInsights, MapFeatureInspector, StoreTable, OverlapMatrix, TransitionsPanel
│   │   ├── data/mockData.js                # Canonical frontend reference fixtures
│   │   ├── services/api.js                 # Typed fetch wrapper for /api/*
│   │   └── utils/                          # analyticsHelpers.js, h3Helpers.js, mapHelpers.js & formatters.js
│   └── test/
│       ├── components.test.js              # Component, branding, accessibility, provenance, CSS & formatter tests (11 tests)
│       ├── kepler_integration.test.js      # Kepler.gl Redux, layers, overlap lens, labels & tooltip tests (14 tests)
│       └── h3_layer_and_slider.test.js     # H3 hexagonId 3D layer, h3-js boundaries & 24h slider tests (4 tests)
├── reports/
│   ├── WEEK1_COMPLETION_REPORT.md          # Week 1 milestone completion report
│   ├── WEEK2_COMPLETION_REPORT.md          # Week 2 milestone completion report
│   ├── WEEK3_COMPLETION_REPORT.md          # Week 3 milestone completion report
│   ├── WEEK4_COMPLETION_REPORT.md          # Week 4 completion report (H3, spatial-temporal UI & Airflow scaffold)
│   ├── visual_qa/                          # Final 6 verified 1440×900 visual QA screenshots (01–06)
│   └── archive/                            # Historical daily reports, mid-project review & pre-Week 3 manifest
├── scripts/
│   ├── bootstrap_offline_fixtures.py       # Fresh-clone offline data & Windows Hadoop shim bootstrap
│   └── benchmark_100k.py                   # Single-node 100K local Spark spatial benchmark
├── sql/snowflake/                          # Base Snowflake DDL templates
├── src/                                    # Core Python simulation, QA, Sedona, temporal & H3 engines
├── tests/                                  # Python unit, API, Airflow & DuckDB SQL parity tests (272 unique offline passes; 2 Spark skipped)
└── tools/shims/                            # Pure-Java Windows Hadoop filesystem shim
```

### Development Notes
- Keep `.env`, `.env.airflow`, `airflow/profiles/profiles.yml`, `.venv*/`, `frontend/dist/`, and `data/raw/`/`data/processed/` files untracked when preparing commits.
- Because `frontend/vite.config.js` aliases `kepler.gl` to `@kepler.gl/components/dist/index.js` and proxies `/api` to port `8000`, run both the backend (`8000`) and Vite (`3000`) during local development.

---

## License

The license for this project has not yet been selected. All rights are reserved until an open-source or permissive software license is formally designated.
