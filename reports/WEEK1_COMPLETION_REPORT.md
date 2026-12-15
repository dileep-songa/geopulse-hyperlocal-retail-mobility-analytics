# GeoPulse — Week 1 Completion Report: Foundation, Synthetic Telemetry Engine & Spatial Data Engineering Preparation

**Project**: GeoPulse — Hyper-Local Retail Mobility Analytics<br/>
**Document**: Week 1 Consolidated Completion & Milestone Closeout Report<br/>
**Phase**: Week 1 (Days 1–4)<br/>
**Date**: November 2026<br/>
**Author / Engineering Lead**: Dileep Songa<br/>
**Repository**: `https://github.com/dileep-songa/geopulse-hyperlocal-retail-mobility-analytics`<br/>
**Target Milestone**: Week 1 Closeout — Data Foundation & Spatial / Snowflake Preparation<br/>
**Overall Status**: **OFFLINE-VERIFIED (`65` Unit Tests Passed; Live Snowflake Loading Not Verified)**

---

## 1. Objective

The objective of **Week 1** was to establish a reproducible, schema-enforced data engineering foundation for **GeoPulse: Hyper-Local Retail Mobility Analytics**: defining geographic and schema contracts, implementing a deterministic synthetic GPS mobility generator (`10,000` pings, `500` devices, `seed=42`), engineering an independent data quality validation engine, and authoring Snowflake DDL/connectivity scripts (`sql/snowflake/`) for raw and spatial staging schemas (`GEOPULSE_DB.RAW` and `GEOPULSE_DB.STAGING`). Live Snowflake loading is explicitly noted as **not verified** in the current offline submission pass.

### 1.1 Business Use Case & Scope Boundaries

Physical retail network evaluation relies on understanding intra-day corridor movement (`08:00–22:00 IST`), dwell dynamics, and catchment overlap across candidate locations. Because static census profiles lack intra-day resolution, POS logs exclude non-transacting corridor traffic, and commercial MAID feeds carry privacy/licensing liabilities, GeoPulse builds an open, synthetic telemetry testbed across the Indiranagar commercial corridor ($[77.6250, 77.6550]^\circ\text{E}, [12.9650, 12.9900]^\circ\text{N}$):
- **Synthetic Simulation Testbed:** All telemetry, coordinates, dwell periods, and device identifiers are **100% synthetically simulated** (`geopulse_synthetic_v1`, `seed=42`). They do not represent actual individuals, human customers, MAIDs, or carrier logs.
- **Architectural Scope:** Week 1 delivers the Python telemetry generator, independent data quality validator, and Snowflake DDL/connectivity preparation (`sql/snowflake/`). Downstream spatial joins (Week 2), overlap/PCTR analytics + FastAPI/Kepler.gl UI (Week 3), and Airflow orchestration framework + offline bootstrap (Week 4) build on this baseline. **Live Snowflake data loading and warehouse table verification are not verified in this review.**

---

## 2. Work Completed

All Week 1 milestones (Day 1 through Day 4) were completed and reconciled:

| Benchmark / Metric | Verified Value | Validation Status |
| :--- | :--- | :--- |
| **Total Synthetic Observations** | `10,000` mobility pings | Exact match to target specification |
| **Unique Synthetic Devices** | `500` simulated devices | Persistent trajectories across observation steps |
| **Unique Observation IDs (`ping_id`)** | `10,000` RFC 4122 UUIDv4 | Zero duplicate keys / collisions |
| **Canonical CSV Schema** | `8` strictly typed columns | Conforms to `docs/DATA_DICTIONARY.md` contract |
| **Random PRNG Seed** | `42` | Deterministic generation under configured seed |
| **Canonical Dataset Checksum** | `a5070e6a0d94ba6ddc23151564c42d1365d0453cde83c55513f4cda14a124aa8` | Verified via SHA-256 streaming hash |
| **Automated Test Suite** | `65 passed in 0.967s` | 100% pass rate across all 3 Week 1 test suites |
| **Raw Snowflake DDL (`RAW_MOBILITY_PINGS`)** | Schema + `COPY INTO` script (`sql/snowflake/001_*.sql`) | Authored & reviewed; **live Snowflake loading not verified** |
| **Spatial Snowflake DDL (`STG_SPATIAL_MOBILITY_PINGS`)** | `ST_MAKEPOINT(lon, lat)` `GEOGRAPHY` script (`sql/snowflake/002_*.sql`) | Authored & reviewed; **live Snowflake execution not verified** |
| **Coordinate Reference System (CRS)** | WGS 84 (`EPSG:4326`) | Geodetic ellipsoidal coordinates |
| **Data Lineage & Provenance** | `geopulse_synthetic_v1` (100% Synthetic) | Zero real consumer PII; zero third-party telemetry |

```mermaid
flowchart LR
    D1["Day 1: Specification<br/>- Study Area Spec<br/>- 8-Field CSV Contract<br/>- src/config.py"] --> D2["Day 2: Generation<br/>- Kinematic Engine<br/>- Deterministic PRNG<br/>- src/data_generator.py"]
    D2 --> D3["Day 3: Validation<br/>- Independent Quality Engine<br/>- Strict CSV Parser<br/>- src/data_quality.py"]
    D3 --> D4["Day 4: Snowflake Spatial<br/>- Database & Schemas<br/>- COPY INTO Loading<br/>- ST_MAKEPOINT(lon, lat)"]
```

- **Day 1 (Specification & Contracts):** Formalized the Indiranagar corridor bounding box and centroid (`77.640000°E, 12.977500°N`) in `src/config.py`, published `docs/DATA_DICTIONARY.md` / `docs/PROJECT_CHARTER.md` / `docs/TECHNICAL_OVERVIEW.md`, and added `tests/test_study_area_spec.py` (`9` unit tests).
- **Day 2 (Deterministic Generation):** Implemented `src/data_generator.py` using Python stdlib (`seed=42`, diurnal IST budgeting, inward boundary steering, bounded speeds), produced `data/raw/synthetic_mobility_pings.csv`, and added `tests/test_data_generator.py` (`20` tests; archived log: [WEEK1_DAY2_GENERATION_REPORT.md](archive/WEEK1_DAY2_GENERATION_REPORT.md)).
- **Day 3 (Independent Quality Engine):** Implemented `src/data_quality.py` (`csv.reader(strict=True)`, finite-float checks, strict UTC ISO-8601 parsing, Haversine kinematic checks, 7-transition state matrix) and `tests/test_data_quality.py` (`36` tests; archived log: [WEEK1_DAY3_DATA_QUALITY_VALIDATION_REPORT.md](archive/WEEK1_DAY3_DATA_QUALITY_VALIDATION_REPORT.md)).
- **Day 4 (Snowflake DDL & Spatial Staging Scripts):** Authored `GEOPULSE_DB` (`RAW`, `STAGING`, `ANALYTICS`), `RAW_MOBILITY_PINGS` (`COPY INTO`), and `STG_SPATIAL_MOBILITY_PINGS` (`LOCATION GEOGRAPHY NOT NULL`) SQL scripts in `sql/snowflake/001_*.sql` and `002_*.sql` (archived design log: [WEEK1_DAY4_SPATIAL_ENGINEERING_REPORT.md](archive/WEEK1_DAY4_SPATIAL_ENGINEERING_REPORT.md)); **live Snowflake loading is not verified**.

---

## 3. Technical Implementation

The canonical synthetic dataset (`data/raw/synthetic_mobility_pings.csv`) conforms strictly to the 8-column data contract:

### 4.1 Schema Definition and Physical Types

| Column Name | Physical Data Type | Snowflake Type | Nullable | Domain / Value Constraint | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ping_id` | `string` | `VARCHAR(36)` | **No** | Canonical RFC 4122 UUIDv4 | Unique identifier for discrete GPS observation |
| `device_id` | `string` | `VARCHAR(36)` | **No** | Canonical RFC 4122 UUIDv4 | Pseudonymous identifier of simulated mobile agent |
| `event_timestamp` | `string` (ISO-8601) | `TIMESTAMP_TZ` | **No** | `YYYY-MM-DDTHH:MM:SS[.sss]Z` | Observation timestamp in UTC with `Z` suffix |
| `latitude` | `float` (6 decimals) | `NUMBER(9, 6)` | **No** | $[12.965000, 12.990000]^\circ\text{N}$ | Geodetic latitude on WGS 84 ellipsoid |
| `longitude` | `float` (6 decimals) | `NUMBER(9, 6)` | **No** | $[77.625000, 77.655000]^\circ\text{E}$ | Geodetic longitude on WGS 84 ellipsoid |
| `accuracy_meters` | `float` (1 decimal) | `NUMBER(4, 1)` | **No** | $[2.0, 35.0]\text{ m}$ | Simulated horizontal positional uncertainty in meters (configured range [2.0, 35.0] m) |
| `movement_mode` | `string` (enum) | `VARCHAR(30)` | **No** | `pedestrian_walking`, `stationary_dwell`, `vehicular_transit` | Kinematic movement classification at ping time |
| `data_provenance` | `string` (constant) | `VARCHAR(50)` | **No** | `"geopulse_synthetic_v1"` | Constant origin verification metadata tag |

### 4.2 Coordinate Precision vs. Simulated GPS Accuracy

A critical distinction in geospatial data engineering is the difference between numerical coordinate precision and simulated positional uncertainty:
- **Coordinate Precision (`latitude`, `longitude`)**: Formatted to exactly **6 decimal places** ($10^{-6}$ degrees). In Bangalore's latitude (~12.97° N), $0.000001^\circ$ corresponds to approximately $0.111\text{ m}$ (11.1 cm) of linear distance. This precision governs storage representation, ensuring coordinates avoid floating-point truncations or rounding jitter.
- **Simulated Positional Uncertainty (`accuracy_meters`)**: Configured across **$2.0\text{ to }35.0\text{ meters}$**, this attribute reflects simulated horizontal positional uncertainty across varying urban propagation conditions (e.g., open corridor vs. building multipath attenuation). It represents an engineered uncertainty field within its defined numerical range rather than an empirical $1\sigma$ or 68% statistical confidence measurement. Precision describes *how finely coordinates are stored (6 decimal places)*, while accuracy reflects *the simulated physical uncertainty radius surrounding each observation*.

### 4.3 Geographic Bounding Envelope

- **Target Area**: Indiranagar Commercial Corridor, Bengaluru, Karnataka, India.
- **Geographic Extents**:
  - Minimum Longitude: $77.625000^\circ\text{E}$ | Maximum Longitude: $77.655000^\circ\text{E}$ ($\Delta \lambda = 0.0300^\circ \approx 3.25\text{ km}$)
  - Minimum Latitude: $12.965000^\circ\text{N}$ | Maximum Latitude: $12.990000^\circ\text{N}$ ($\Delta \phi = 0.0250^\circ \approx 2.76\text{ km}$)
  - Analytical Bounding Area: Approximately $8.97\text{ km}^2$.
  - Corridor Centroid: $77.640000^\circ\text{E}, 12.977500^\circ\text{N}$ (Intersection of 100 Feet Road and 12th Main Road).

---

### 3.1 Dataset Schema & Geodetic Contracts

The synthetic telemetry engine simulates realistic human mobility patterns through four core algorithmic subsystems:
1. **Agent State Machine & Movement Budgeting**: Initializes 500 agents and generates trajectories across 4 diurnal windows. Trajectory lengths range from 3 to 54 observations per device, averaging exactly 20.0 observations per agent.
2. **Kinematic Velocity & Interval Modeling**:
   - *Pedestrian Walking*: Step deltas $\Delta t \in [15, 60]\text{ s}$, speeds $v \in [0.8, 1.6]\text{ m/s}$.
   - *Vehicular Transit*: Step deltas $\Delta t \in [10, 60]\text{ s}$, speeds $v \in [3.5, 14.0]\text{ m/s}$ (approx. $12.6\text{--}50.4\text{ km/h}$, realistic for dense urban Bangalore arterials).
   - *Stationary Dwell*: Step deltas $\Delta t \in [60, 300]\text{ s}$, apparent jitter speed $v \le 0.30\text{ m/s}$ around simulated retail POI anchors.
3. **Diurnal Activity Windows (IST)**:
   - Morning Commute (08:00 – 11:00 IST): 3,014 pings ($30.14\%$)
   - Midday Work / Retail (11:30 – 15:30 IST): 2,849 pings ($28.49\%$)
   - Evening Social Peak (17:00 – 21:30 IST): 3,631 pings ($36.31\%$)
   - Nighttime Low (22:00 – 07:00 IST, crossing midnight): 506 pings ($5.06\%$)
   - Excluded Gap Periods (11:00–11:30, 15:30–17:00, 21:30–22:00): 0 pings ($0.00\%$, zero spillover)
4. **Predictive Inward Boundary Steering**: Rather than clipping coordinates at perimeter boundaries (which creates artificial edge clustering), the generator computes the next step position vectorially. If a step would breach the bounding box, the heading is reflectively rotated inward before displacement, preserving natural path continuity and speed.

### 5.2 Independent Validation Engine (`src/data_quality.py`)

To ensure uncompromised quality assurance, validation is performed by an independent module that shares zero state or logic with the generator:
- **Streaming Ingestion**: Reads source files in 64 KB buffers, computing the SHA-256 checksum during ingestion.
- **Fail-Fast Structural Gate**: Employs `csv.reader(strict=True)` to catch unclosed quotes, irregular column counts, blank rows, and malformed UTF-8 before evaluating data content.
- **Strict Coordinate & Temporal Parsing**: Validates strict 6-decimal string representations, checks global geodetic limits ($[-90, 90]^\circ, [-180, 180]^\circ$), enforces timezone-aware UTC ISO-8601 formatting (`YYYY-MM-DDTHH:MM:SS[.sss]Z`), and verifies calendar window membership.
- **Pairwise Kinematic Evaluation**: Reconstructs sequential trajectory pairs per device ($N-1$ pairs) in CSV order without pre-sorting. Computes great-circle distance via the spherical Haversine formula and checks apparent velocity and maximum step displacement ($\le 850\text{ m}$).
- **State Transition Matrix**: Enforces approved transition modes:
  $$\text{Allowed Transitions} = \{\text{walk} \to \text{walk}, \text{dwell} \to \text{dwell}, \text{veh} \to \text{veh}, \text{walk} \to \text{dwell}, \text{veh} \to \text{dwell}, \text{dwell} \to \text{walk}, \text{dwell} \to \text{veh}\}$$
  Direct transitions between walking and vehicular transit without an intermediate dwell stop are strictly rejected.

---

## 6. Snowflake Data Engineering Implementation

In Week 1 Day 4, GeoPulse authored Snowflake DDL and spatial staging SQL templates alongside environment connectivity templates (`.env.example`), preparing raw and `GEOGRAPHY` point schemas. **Note:** Live Snowflake loading and cloud table population are not verified in this academic review pass.

```mermaid
flowchart TD
    subgraph Snowflake_Architecture["Snowflake Data Engineering Architecture"]
        direction TB
        CSV["Staged CSV Telemetry<br/>(@GEOPULSE_DB.RAW.MOBILITY_RAW_STAGE)"] -->|COPY INTO| RAW["GEOPULSE_DB.RAW.RAW_MOBILITY_PINGS<br/>- Canonical 8 fields<br/>- Scalar NUMBER(9,6) lat/lon<br/>- Ingestion audit columns<br/>- Primary Key (ping_id)"]
        RAW -->|Transformation DML| STG["GEOPULSE_DB.STAGING.STG_SPATIAL_MOBILITY_PINGS<br/>- LOCATION GEOGRAPHY NOT NULL<br/>- ST_MAKEPOINT(longitude, latitude)<br/>- Preserved scalar lat/lon<br/>- Primary Key (ping_id)"]
    end
```

### 6.1 Database, Schemas, and Raw Landing Table (`RAW_MOBILITY_PINGS`)

Authored in `sql/snowflake/001_create_raw_mobility_table.sql`:
- **Database & Schemas**: Defines `GEOPULSE_DB` along with schemas `RAW` (landing), `STAGING` (spatial enrichment), and `ANALYTICS` (downstream consumption).
- **Ingestion Script**: Defines CSV file format `GEOPULSE_DB.RAW.CSV_MOBILITY_PINGS_FORMAT`, internal stage `GEOPULSE_DB.RAW.MOBILITY_RAW_STAGE`, and `COPY INTO GEOPULSE_DB.RAW.RAW_MOBILITY_PINGS` template.
- **Raw Table Schema**: Mirrors the canonical 8-field CSV contract with exact types (`VARCHAR(36)`, `TIMESTAMP_TZ`, `NUMBER(9,6)`, `NUMBER(4,1)`), plus ingestion audit columns (`_ingested_at`, `_staged_file_name`, `_staged_file_row_number`).

### 6.2 Spatially Enriched Table (`STG_SPATIAL_MOBILITY_PINGS`)

Authored in `sql/snowflake/002_create_spatial_mobility_table.sql`:
- **Native `GEOGRAPHY` Data Type**: Stores geodetic coordinates as native spherical features on the WGS 84 ellipsoid (`EPSG:4326`) in column `LOCATION GEOGRAPHY NOT NULL`.
- **Primary Key Declaration**: Declares primary key on `ping_id` (`CONSTRAINT pk_spatial_mobility_pings PRIMARY KEY (ping_id)`).
- **Spatial Point Constructor Order**: Passes **Longitude ($X$) first, Latitude ($Y$) second**:
  ```sql
  ST_MAKEPOINT(raw.longitude, raw.latitude) AS LOCATION
  ```
- **Dual Representation Rationale**: Retains both exact scalar coordinates (`latitude`, `longitude` as `NUMBER(9,6)`) for range scans and `LOCATION GEOGRAPHY` for spatial functions (`ST_DISTANCE`, `ST_CONTAINS`, `ST_DWITHIN`).
- **Operational Verification Status**: DDL scripts (`001_*.sql`, `002_*.sql`) and `CLUSTER BY (DATE(event_timestamp), movement_mode)` remain prepared specifications; **live Snowflake loading and clustering execution are not verified**.

### 6.3 Snowflake Constraint Semantics & Upstream Assurance

An essential architectural nuance documented in the SQL definitions is Snowflake's constraint handling:
- **Enforced Constraints**: Snowflake strictly enforces `NOT NULL` constraints upon ingestion. Any row with a null value in a required field is rejected.
- **Informational Constraints**: `PRIMARY KEY` and `UNIQUE` constraints in Snowflake are **informational only** (`RELY`/`NORELY`). They are maintained as metadata for the cost-based query optimizer (enabling join elimination), but are **not enforced** by the database engine during `COPY INTO` or `INSERT` operations.
- **Upstream Guarantee**: Uniqueness of `ping_id` is certified upstream by GeoPulse's Python validation engine (`src/data_quality.py`) prior to staging, guaranteeing relational integrity without requiring database-level constraint enforcement.

---

## 4. Validation and Evidence

```powershell
python -m unittest discover -s tests -v
# Ran 65 tests in 0.967s (OK)
```

| Test Module | Test Class | Test Count | Scope & Covered Assertions |
| :--- | :--- | :---: | :--- |
| `tests/test_study_area_spec.py` | `TestStudyAreaSpecification`, `TestSyntheticGPSSchemaContract` | **9** | Bounding box containment, coordinate limits, centroid calculation, canonical schema & provenance |
| `tests/test_data_generator.py` | `TestSyntheticGPSGenerator` | **20** | Seed `42` determinism, UUID uniqueness, ISO-8601 UTC format, diurnal windows, velocities, inward steering |
| `tests/test_data_quality.py` | `TestDataQualityValidator` | **36** | Strict CSV parsing, NaN/Inf rejection, calendar exclusion, chronology, state transition matrix |

### 4.1 Local Synthetic Dataset Profile & Snowflake Prep Boundary

| Verification Metric | Target Specification | Measured / Documented Value | Status |
| :--- | :--- | :--- | :--- |
| **Canonical Synthetic Pings (`data/raw/`)** | `10,000` | `10,000` rows (`seed=42`, SHA-256 `a5070e6a...`) | Offline-Verified |
| **Unique Devices / Ping IDs** | `500` / `10,000` | `500` / `10,000` (zero collisions) | Offline-Verified |
| **Mode Split (Raw Synthetic File)** | Inside Indiranagar BBox | `4,289` Walk · `3,928` Dwell · `1,783` Transit (`src/data_generator.py`) | Offline-Verified |
| **Snowflake `COPY INTO` & `STG_SPATIAL` Execution** | Live warehouse population | Authored SQL in `sql/snowflake/` (`001`, `002`) | **Live Loading Not Verified** |

---

## 5. Results

- **Archive Structure Note:** Historical Week 1 daily audit reports (`WEEK1_DAY2_GENERATION_REPORT.md`, `WEEK1_DAY3_DATA_QUALITY_VALIDATION_REPORT.md`, `WEEK1_DAY4_SPATIAL_ENGINEERING_REPORT.md`) are archived under [reports/archive/](archive/).
- **Deliverable Paths Preserved:** `src/config.py`, `src/data_generator.py`, `src/data_quality.py`, `sql/snowflake/001_create_raw_mobility_table.sql`, `sql/snowflake/002_create_spatial_mobility_table.sql`, and all `65` Week 1 unit tests (`0.967s` baseline).

---

## 6. Limitations and Pending Work

1. **Synthetic Data Provenance (`geopulse_synthetic_v1`):** Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization. All observations, coordinates, and device UUIDs are synthetically generated (`seed=42`) and do not represent real-world visitors, customers, or mobile ad IDs.
2. **Simplified Kinematics & Noise:** Agents move along straight vectors with predictive boundary reflection rather than street-network graphs, with uniform `[2.0, 35.0] m` radial uncertainty.
3. **Live Snowflake Loading Not Verified:** `sql/snowflake/001_create_raw_mobility_table.sql` and `002_create_spatial_mobility_table.sql` prepare the Snowflake tables, stage, and clustering syntax offline; live cloud loading and warehouse verification are **not verified** in the current validation pass.
4. **Subsequent Phases:** Spatial joins & retail analytics (Week 2), overlap/PCTR marts, FastAPI mock-mode backend & Kepler.gl UI (Week 3), and Airflow orchestration framework + offline bootstrap (Week 4) are documented in `WEEK2_COMPLETION_REPORT.md`–`WEEK4_COMPLETION_REPORT.md`.
