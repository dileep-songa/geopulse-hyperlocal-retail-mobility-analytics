# GeoPulse: Project Charter

## 1. Project Information

| Field | Detail |
| :--- | :--- |
| **Project Name** | GeoPulse: Hyper-Local Retail Mobility Analytics |
| **Domain** | Retail Strategy, Geospatial Engineering, and Urban Mobility Analytics |
| **Repository** | `https://github.com/dileep-songa/geopulse-hyperlocal-retail-mobility-analytics` |
| **Author / Lead** | Dileep Songa (Internship Project) |
| **Project Stage** | **Offline-validated analytical pipeline (Weeks 1–4); live Snowflake, Docker/Airflow & live Spark JVM runs not verified** |
| **Target Audience** | Data Engineering Evaluators, Geospatial Architects, Retail Analytics Leads |

> [!NOTE]
> **Historical Baseline & Current Implementation Note**
> Sections 4–8 and 10 reflect GeoPulse's Week 1–4 deliverables while distinguishing offline-validated analytical artifacts from unverified cloud/container runtimes. All analytics represent exploratory spatial intelligence for hypothetical retail locations using deterministic synthetic telemetry (`geopulse_synthetic_v1`, `seed=42`). **Live Snowflake integration, Docker/Airflow execution, and live Spark JVM integration tests are not verified in the current validation pass.**

---

## 2. Problem Statement

Retail store network planning and commercial corridor optimization require granular, timely insights into human mobility. Understanding how consumers move through physical spaces—which retail corridors they frequent, how long they linger, and where store catchment zones overlap—is vital for competitive survival.

Historically, organizations have relied on:
- **Static Decennial Census Data**: Reliable for broad demographics, but completely disconnected from intra-day, weekday/weekend, or seasonal foot traffic patterns.
- **Internal Point-of-Sale (POS) Logs**: Reflect completed in-store transactions at open sites, without capturing corridor pass-by patterns around candidate locations.
- **Commercial Aggregated GPS Telemetry**: High licensing costs and privacy/consent restrictions make commercial feeds unsuitable for reproducible open academic engineering portfolios.

Multi-unit retail planning evaluates corridor exposure and spatial catchment overlap across candidate locations without open, reproducible engineering frameworks that separate synthetic spatial proximity from real commercial outcomes.

---

## 3. Proposed Solution

**GeoPulse** is an end-to-end geospatial intelligence platform powered by mathematically modeled, synthetic mobile mobility observations. The platform simulates realistic urban pedestrian and vehicular trajectories, processes spatial interactions at scale, and loads the data into a modern cloud data warehouse for analytical modeling and spatial visualization.

By coupling synthetic data simulation with modern data engineering tooling:
1. **Privacy-Conscious Architecture**: Completely eliminates real-world consumer tracking and PII handling by relying exclusively on synthetic trajectory simulation. (Note: While this synthetic architecture eliminates personal data collection by design, it represents an engineering choice rather than an automatic legal compliance guarantee or formal statutory certification).
2. **Open Architectural Pattern**: Demonstrates a complete reference architecture connecting distributed spatial computing (Apache Sedona / PySpark), cloud data warehousing (Snowflake), transformation and data testing (dbt), and geospatial visualization (Kepler.gl / React).
3. **Exploratory Spatial Intelligence**: Computes hypothetical candidate store catchment zones, synthetic dwell ratios, H3 temporal profiles, and cross-catchment trajectory overlap for exploratory evaluation using simulated telemetry.

---

## 4. Objectives

### 4.1 Completed Engineering & Analytical Objectives (Weeks 1 & 2)

- **Deterministic Synthetic Telemetry Engine (Week 1)**:
  - Generates 10,000 synthetic GPS observations for 500 simulated devices within Indiranagar, Bengaluru ($[77.6250, 77.6550]^\circ\text{E}, [12.9650, 12.9900]^\circ\text{N}$) with velocity-bounded kinematics, diurnal curves, and dwell anchoring under deterministic seed `42`.
- **Independent Data Quality Validation Engine (Week 1)**:
  - Strict canonical schema enforcement (8 columns), geodetic boundary assertions, velocity anomaly detection, and identifier uniqueness. Verified via 36 unit tests.
- **Warehouse Architecture & Offline dbt Validation (Weeks 1–2)**:
  - Authored Snowflake DDL (`GEOPULSE_DB.RAW`, `STAGING`, `ANALYTICS`) and 6 core dbt models (`stg_store_catchment_memberships`, `int_store_memberships_overlap_tagged`, `fct_hourly_store_activity`, `fct_store_time_of_day_activity`, `fct_daily_store_summary`, `fct_store_overlap_summary`) preserving exact `4,051`-row grain; live Snowflake loading/execution is not verified in the current submission pass.
- **Offline Testing Baseline**:
  - `163` Python unit/integration tests and DuckDB parity checks establish analytical pipeline correctness offline; `100K-ping` single-node PySpark/Sedona benchmark (`24.002 s`) completed in the Mid-Project Review.

### 4.2 Completed Subsequent Scope & Remaining Future Objectives (Weeks 3–4 & Beyond)

- **Temporal Analytics, Pairwise Overlap, FastAPI & Kepler.gl UI (Implemented & Verified — Week 3)**:
  - Implemented `src/temporal_mobility_analytics.py` (Sutherland-Hodgman polygon intersection, PCTR transitions, PHI/LAHS temporal opportunity, store/network multi-catchment summaries), expanded `dbt/geopulse_analytics/` to 15 models, built the dual-mode FastAPI service (`backend/app/`), and integrated official Kepler.gl (`@kepler.gl/components@3.2.6`) in React (`frontend/`).
- **Uber H3 Spatio-Temporal Aggregation & Airflow Container Scaffold (Implemented & Offline-Verified — Week 4)**:
  - Implemented dual-resolution H3 aggregation (resolutions 9 and 10, `21,624` canonical rows) in Python (`src/h3_aggregation.py`) and PySpark (`src/h3_spark_aggregation.py`), `/api/analytics/h3-hourly`, 3D Kepler `hexagonId` visualization with 24h IST scrubbing & SVG fallback, Analytics Insights charts, and the `airflow/` Docker Compose + `geopulse_daily_pipeline` DAG scaffold (live Docker/Snowflake orchestration pending).
- **Pedestrian-Network Isochrone & Live H3 Cloud Ingestion (Planned / Future Work)**:
  - Incorporate OpenStreetMap / OSRM street-network walking isochrones, automated H3-to-Snowflake ingestion with H3 dbt marts, noninteractive least-privilege dbt Snowflake auth for scheduled Airflow runs, and GitHub Actions CI.

---

## 5. Functional Scope

### 5.1 Completed Scope (Weeks 1 & 2)
- **Synthetic Mobility Simulation**:
  - Deterministic Python simulation engine (`src/data_generator.py`) generating 10,000 pings across 500 devices.
  - Configurable bounding box over Indiranagar, Bengaluru ($[77.6250, 77.6550]^\circ\text{E}, [12.9650, 12.9900]^\circ\text{N}$).
  - Velocity-bounded kinematics (walking 0.8–1.6 m/s, transit 3.5–14.0 m/s, dwell $\le 0.30$ m/s), dwell anchoring, and predictive boundary reflection.
- **Data Quality & Validation**:
  - Independent validation module (`src/data_quality.py`) with 36 automated unit tests.
  - Strict 8-column schema conformance, UUIDv4 uniqueness, coordinate range bounds, and temporal sequence validation.
- **Spatial Data Engineering**:
  - Planar coordinate projection from WGS 84 (`EPSG:4326`) to UTM Zone 43N (`EPSG:32643`).
  - Metric 500-metre circular buffer generation (32-sided regular polygon) around 4 candidate store centroids.
  - Point-in-polygon containment joins and Euclidean distance calculations via Apache Sedona/PySpark.
- **Cloud Warehousing & dbt ELT Modeling**:
  - Snowflake database, stage, and table provisioning (`GEOPULSE_DB`).
  - Staging view (`stg_store_catchment_memberships`) with IST timestamp conversion and diurnal classification.
  - Intermediate view (`int_store_memberships_overlap_tagged`) with independent ping- and device-overlap tagging.
  - Four commercial retail marts (`fct_hourly_store_activity`, `fct_store_time_of_day_activity`, `fct_daily_store_summary`, `fct_store_overlap_summary`).
  - 65 dbt tests enforcing schema integrity, referential constraints, and reconciliation invariants.

### 5.2 Delivered Weeks 3–4 & Pending Future Scope
- **Delivered Offline-Verified (Weeks 3–4):** Python temporal reference engine (`src/temporal_mobility_analytics.py`), 15 dbt models + DuckDB parity suite, FastAPI REST API (`mock` and `snowflake` OAuth DAL + `/api/analytics/h3-hourly`), React + Kepler.gl v3.2.6 3D `hexagonId` & SVG fallback dashboard, H3 res 9/10 Python & PySpark aggregation, and authored Airflow container scaffold + DAG.
- **Pending / Future Scope:** Automated H3-to-Snowflake loader & H3 dbt marts, live Docker Compose Airflow runtime with noninteractive least-privilege dbt role, OpenStreetMap/OSRM walking isochrones, and GitHub Actions CI.

### 5.3 Out-of-Scope (All Phases)
- Ingestion of real-world consumer cellular telemetry, Call Detail Records (CDRs), or real Mobile Advertising IDs (MAIDs).
- Integration with live commercial point-of-sale (POS) transactional hardware or enterprise ERP backends.
- Real-time sub-second streaming inference (the project focuses on high-throughput micro-batch and scheduled analytical pipelines).
- Proprietary commercial street-network licensing.

---

## 6. Technology Stack & Operational Status

| Layer | Component | Target Tool | Operational Status | Role in GeoPulse |
| :--- | :--- | :--- | :--- | :--- |
| **Language** | Python | 3.12+ | **Implemented (Weeks 1–4)** | Synthetic trajectory generation, data quality validation, temporal reference analytics, H3 res 9/10 engine |
| **Distributed Spatial** | PySpark & Sedona / H3 | Spark 3.5.9 / Sedona 1.9.1 / H3 4.5.1 | **Implemented (Weeks 2 & 4)** | Planar UTM 43N 500m buffer joins (`src/spatial_analysis.py`) and scalar-UDF H3 aggregation (`src/h3_spark_aggregation.py`, `4 GiB` RAM gate) |
| **Data Warehouse** | Snowflake | Standard Edition | **Configured (Live Integration Not Verified)** | Snowflake DDL/connection configuration and offline SQL/dbt dialect targeting; live warehouse loading/execution not verified |
| **Transformation** | dbt | dbt-core 1.12.7 / dbt-snowflake 1.8.4 (local) & 1.12.5 (container) | **Offline-Validated (Weeks 2–3)** | 15 modular models across staging, intermediate, and analytical marts; verified via `dbt parse` and 22 DuckDB SQL parity tests |
| **Presentation** | FastAPI, React & Kepler.gl | FastAPI / React 18 / `@kepler.gl/components@3.2.6` / `h3-js@3.7.2` | **Implemented (Weeks 3–4)** | Dual-mode REST API, GPU-accelerated 3D H3 & overlap dashboard, 24h IST explorer, and SVG fallback |
| **Orchestration** | Apache Airflow | Airflow 2.11.2 / Docker Compose | **Scaffolded (Offline AST/Stub Verified)** | Daily DAG (`geopulse_daily_pipeline`) and dual-venv container scaffold; live Docker/Snowflake run pending |
| **Environment & QA** | Git, pytest, node --test, EditorConfig | Git / GitHub | **Implemented (Offline-Verified; CI Pending)** | Version control, offline Python/DuckDB/HTTP tests, and frontend unit/Kepler integration tests |

---

## 7. Data Governance and Ethics

1. **100% Synthetic Data Policy**:
   - Every coordinate, timestamp, device identifier, and trajectory attribute is generated algorithmically.
   - The dataset contains zero records derived from physical mobile devices, telemetry aggregators, or individual tracking.
2. **Schema Contracts**:
   - Upstream telemetry generators produce strictly typed CSV records adhering to documented schemas (`device_id` as UUID, `event_timestamp` as UTC ISO-8601, `latitude`/`longitude` in WGS 84).
3. **Data Retention & Lifecycle**:
   - Raw simulated telemetry files are reproducible staging assets that can be regenerated on demand via deterministic random seed `42`.
   - Gold analytical marts are materialized in Snowflake and cataloged through dbt models.

---

## 8. Expected Deliverables

| Deliverable | Description | Status |
| :--- | :--- | :--- |
| **1. Synthetic Telemetry Generator Engine** | Python simulation engine generating deterministic mobility data with customizable volumes and urban bounding areas (`src/data_generator.py`). | **Delivered (Week 1)** |
| **2. Data Quality & Validation Engine** | Automated validation module asserting schema compliance, geodetic boundaries, and kinematic velocities (`src/data_quality.py`). | **Delivered (Week 1)** |
| **3. Distributed Spatial Computing Pipeline** | PySpark/Apache Sedona scripts executing planar projection (EPSG:32643) and 500m buffer joins (`src/spatial_analysis.py`). | **Delivered (Week 2)** |
| **4. Retail Mobility Analytics Engine** | PySpark analytical engine calculating hourly activity, diurnal patterns, daily summaries, and overlap distributions (`src/retail_mobility_analytics.py`). | **Delivered (Week 2)** |
| **5. Snowflake DDL & dbt Analytical Marts** | Authored Snowflake DDL, 15 dbt models, offline `dbt parse`, and 22 DuckDB SQL parity tests (`dbt/geopulse_analytics/`). | **Offline-Validated (Live Snowflake Not Verified)** |
| **6. FastAPI & Interactive Kepler.gl Dashboard** | Mock-default FastAPI service (`backend/app/`) and React + Kepler.gl v3.2.6 3D H3 & catchment dashboard (`frontend/`). | **Offline-Validated (Mock Mode)** |
| **7. Airflow Orchestration Framework** | Authored Docker Compose stack, `geopulse_daily_pipeline` DAG (`airflow/`), and `scripts/bootstrap_offline_fixtures.py`; live Docker/Airflow not verified. | **Framework Developed (Live Run Pending)** |
| **8. Milestone Reports & Documentation** | Weekly completion reports (`reports/WEEK1_COMPLETION_REPORT.md`–`WEEK4_COMPLETION_REPORT.md`), data contracts, runbook, and visual QA evidence. | **Delivered (Weeks 1–4)** |

---

## 9. Project Limitations and Analytical Assumptions

- **Synthetic Trajectory Heuristics**: The generator models agent motion via velocity-bounded random walks with dwell anchoring and predictive boundary steering; it does not simulate physical road-network turn restrictions or multi-agent traffic congestion.
- **Predictive Boundary Steering**: Boundary reflection is an algorithmic simulation rule to keep generated agents within the study envelope, not physical vehicular navigation.
- **Synthetic Baseline vs. Real Demand**: No observed human footfall or real-world consumer transactions are measured; all outputs represent synthetic simulations for engineering evaluation.
- **Spatial Proximity vs. Store Visits**: Catchment membership denotes geometric presence within a 500-metre planar radius, not physical commercial entry, verified dwell, or retail purchases.
- **Catchment Overlap Disclaimer**: Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization. Multi-catchment observations reflect shared geometric proximity across synthetic paths, not customer switching or revenue loss.
- **Planar Buffer Approximation**: Catchments are planar circular buffers in UTM Zone 43N (`EPSG:32643`), not street-network walking isochrones or building-constrained footprints.

---

## 10. Incremental Development Methodology & Current Milestones

```mermaid
flowchart TD
    W0["Phase 0: Repository Initialization<br/>(Git, Governance, Architecture Setup)<br/><b>[Complete]</b>"] --> W1["Week 1: Synthetic Telemetry & Warehouse Foundation<br/>(Kinematics, Schema Validation, Snowflake Setup)<br/><b>[Complete]</b>"]
    W1 --> W2["Week 2: Spatial Catchments & dbt ELT Marts<br/>(Sedona Buffering, PySpark Analytics, dbt Marts)<br/><b>[Complete]</b>"]
    W2 --> W3["Week 3: Temporal Analytics, API & Kepler.gl Dashboard<br/>(DuckDB Parity, FastAPI, React + Kepler.gl)<br/><b>[Complete]</b>"]
    W3 --> W4["Week 4: Uber H3 Res 9/10, 3D Explorer & Airflow Scaffold<br/>(Python/Spark H3, 24h IST Slider, Airflow DAG)<br/><b>[Offline-Verified / Live Pending]</b>"]
    W4 --> W5["Future: Live Airflow/Snowflake H3 Ingestion, OSRM Isochrones & CI<br/><b>[Pending]</b>"]
```

### Current Milestone Status Table

| Milestone | Target Scope | Status | Verification & Deliverables |
| :--- | :--- | :---: | :--- |
| **Phase 0** | Repository Initialization & Architecture | **Complete** | Git setup, `.editorconfig`, `.gitignore`, `docs/PROJECT_CHARTER.md`, `docs/TECHNICAL_OVERVIEW.md` |
| **Week 1** | Deterministic Synthetic Telemetry, QA & Snowflake Config | **Offline-Verified (Live Snowflake Pending)** | `10,000` pings, `500` devices, seed `42`, `src/data_generator.py`, `src/data_quality.py`, Snowflake DDL/connectivity config (live loading not verified), `65` Python tests |
| **Week 2** | Spatial Catchments (`500 m`), Analytics & dbt Models | **Offline-Verified (Live Snowflake Pending)** | Sedona/Python `500 m` planar buffers, `4,051` memberships, `3,956` pings, `350` devices, PySpark/dbt SQL marts (`dbt parse` + offline parity), `100K-ping` Mid-Project Review benchmark |
| **Week 3** | Overlap, PCTR Transitions, FastAPI & Kepler.gl Dashboard | **Offline-Verified (Mock Default)** | Device-level overlap, `194` transitions / `PCTR`, `22` DuckDB parity tests, FastAPI (`DATA_SOURCE_MODE=mock` default), React + Kepler.gl v3.2.6 UI |
| **Week 4** | Airflow Framework, H3 UI Polish & Clean-Checkout Bootstrap | **Offline-Verified (Live Runtime Pending)** | `airflow/` DAG framework (`4` offline tests; Docker/Airflow not validated live), H3 Res 9/10 UI polish, `scripts/bootstrap_offline_fixtures.py` (`10` matching SHA-256 CSVs), `272` offline Python passed (`2` Spark skipped), `6` H3 API passed, `28` UI passed, `2` final `1440×900` screenshots |
| **Future Scope** | Live Container Execution, H3 Snowflake Ingestion & OSM Routing | **Not Started** | Docker Compose runtime execution, automated H3 Snowflake landing/dbt models, OpenStreetMap pedestrian walking isochrones |
