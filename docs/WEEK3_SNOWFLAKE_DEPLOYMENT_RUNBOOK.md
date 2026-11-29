# GeoPulse — Week 3 Snowflake Deployment Runbook
**Temporal Mobility, Catchment Overlap & Cross-Store Transition Analytics**

- **Document Version**: 1.1.0
- **Status**: Production Deployment Runbook (Offline Validated / Pre-Deployment Gate)
- **Target Platform**: Snowflake Data Cloud
- **Orchestrator**: dbt Core (`dbt-snowflake` adapter)
- **Verified Codebase Commit**: `cd433d536dbb6bdef88ac6d8677cb895d6214109` (`feat(week3): add retail overlap and temporal opportunity marts`)
- **Historical Baseline Git Commit**: `270541aa6b332e57a79d2e6f9aa0c52cd69448ef`
- **Study Area**: Indiranagar Commercial Corridor, Bengaluru (EPSG:4326 geodetic / EPSG:32643 metric projection)

---

## 1. Executive Summary & Architecture Overview

This runbook establishes the technical procedure for deploying and executing the Week 3 GeoPulse analytical data pipeline on Snowflake. The pipeline ingests 10,000 raw synthetic GPS mobility observations alongside 4,051 canonical Week 2 spatial catchment memberships, evaluates pairwise spatial states across all 6 candidate retail store pairs, reconstructs continuous device trajectories, rejects kinematic anomalies, and materializes four production analytical marts.

### Pipeline Model Architecture & Execution Lineage

```mermaid
flowchart TD
    subgraph Layer_Raw ["1. Raw Landing Schema: GEOPULSE_DB.RAW"]
        RAW_PINGS["raw_mobility_pings<br/>(10,000 rows, 8 columns + 3 audit)"]
        RAW_MEMBERS["raw_store_catchment_memberships<br/>(4,051 rows, 8 columns + 3 audit)"]
    end

    subgraph Layer_Staging ["2. Staging Layer: GEOPULSE_DB.STAGING (Views)"]
        STG_PINGS["stg_mobility_pings<br/>Grain: ping_id (10,000 rows)<br/>Converts UTC to Asia/Kolkata IST"]
        STG_MEMBERS["stg_store_catchment_memberships<br/>Grain: (ping_id, store_id) (4,051 rows)<br/>Preserves Week 2 Sedona 32-gon joins"]
    end

    subgraph Layer_Intermediate ["3. Intermediate Layer: GEOPULSE_DB.INTERMEDIATE (Views)"]
        INT_STATES["int_store_spatial_states<br/>Grain: (ping_id, store_id_a, store_id_b)<br/>Full Grid: 10,000 x 6 = 60,000 rows<br/>States: ORIGIN, DEST, SHARED, OUTSIDE"]
        INT_TRANS["int_store_pairwise_device_transitions<br/>Grain: transition_id (194 rows)<br/>Kinematic filtering: speed <= 15 m/s, duration <= 60 min<br/>Anomaly hard breaks: zero bridging"]
    end

    subgraph Layer_Marts ["4. Production Marts: GEOPULSE_DB.MARTS (Tables)"]
        FCT_OVERLAP["fct_store_pairwise_overlap<br/>Grain: (store_id_a, store_id_b) (6 rows)<br/>Metrics: GOR, DJI, DOC, PCTR, Lens Pings"]
        FCT_HOURLY["fct_store_pairwise_hourly_overlap<br/>Grain: (store_id_a, store_id_b, hour_of_day) (84 rows)<br/>Diurnal shared device & volume profile"]
        FCT_TRANS["fct_store_cross_catchment_transitions<br/>Grain: (origin_id, destination_id) (12 rows)<br/>PCTR rates at 15m, 30m, 60m (distinct devices)"]
        FCT_OPPORTUNITY["fct_store_temporal_opportunity<br/>Grain: store_id (4 rows)<br/>Metrics: PHI (Peak Hour Index), LAHS (Low-Activity Share)"]
    end

    RAW_PINGS --> STG_PINGS
    RAW_MEMBERS --> STG_MEMBERS

    STG_PINGS --> INT_STATES
    STG_MEMBERS --> INT_STATES
    STG_PINGS --> INT_TRANS
    STG_MEMBERS --> INT_TRANS

    STG_MEMBERS --> FCT_OVERLAP
    INT_STATES --> FCT_OVERLAP
    INT_TRANS --> FCT_OVERLAP

    STG_MEMBERS --> FCT_HOURLY
    INT_STATES --> FCT_HOURLY

    STG_MEMBERS --> FCT_TRANS
    INT_TRANS --> FCT_TRANS

    STG_MEMBERS --> FCT_OPPORTUNITY
```

---

## 2. Deployment Prerequisites Classification Matrix

Prior to executing any live Snowflake command, understand the status of every pipeline component:

| Component / Requirement | Classification | Current Status & Verification Basis |
| :--- | :--- | :--- |
| **Source CSV Datasets (10K pings, 4,051 memberships)** | **1. Verified Locally** | Verified via SHA256 integrity and local filesystem existence. |
| **SQL Transformations & Jinja Lineage** | **1. Verified Locally** | Fully syntax-checked, Snowflake-compatible, and compiled. |
| **Python Analytical Reference Engine** | **1. Verified Locally** | Committed in Day 1 (`src/temporal_mobility_analytics.py`, 212 tests passing). |
| **Trajectory Sequencing (194 transitions)** | **2. Verified Offline Only** | Verified 1:1 against Python engine via DuckDB simulation (`test_dbt_offline_reconciliation.py`). |
| **Spatial State Grid (60,000 rows)** | **2. Verified Offline Only** | Verified 1:1 against Python engine via DuckDB simulation. |
| **Canonical Marts (Overlap, Transitions, Opportunity)** | **2. Verified Offline Only** | Verified 1:1 against Python engine via DuckDB simulation (19 tests passing). |
| **Singular Invariant Tests (PCTR, Overlap, Opportunity)** | **2. Verified Offline Only** | Verified passing against valid data and actively failing on synthetic violations. |
| **Snowflake Account & Warehouse Access** | **3. Requires User/Account Confirmation** | Active trial account locator, user credentials, and warehouse must be confirmed by user. |
| **Environment Variable Injection** | **3. Requires User/Account Confirmation** | `SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER`, `SNOWFLAKE_PASSWORD` must be set in local session. |
| **Local dbt-snowflake Adapter** | **5. Environment Prerequisite** | Must be installed in local Python environment (`pip install dbt-snowflake`). |
| **Snowflake Raw DDL & Stage Population** | **4. Requires Live Execution** | Target schemas and raw table ingestion must be executed on Snowflake. |
| **Remote dbt Execution & Live Validation** | **4. Requires Live Execution** | `dbt run` and `dbt test` against live Snowflake target require explicit user authorization. |

---

## 3. Required Raw Tables & Snowflake Setup Script

Prior to running dbt, the target Snowflake database `GEOPULSE_DB` must contain the `RAW` schema populated with the two canonical source tables:

```sql
-- ============================================================================
-- GeoPulse Snowflake Setup Script (Execute in Snowsight Worksheet)
-- ============================================================================

-- Step 1: Database & Schema Provisioning
CREATE DATABASE IF NOT EXISTS GEOPULSE_DB;
CREATE SCHEMA IF NOT EXISTS GEOPULSE_DB.RAW;
CREATE SCHEMA IF NOT EXISTS GEOPULSE_DB.STAGING;
CREATE SCHEMA IF NOT EXISTS GEOPULSE_DB.INTERMEDIATE;
CREATE SCHEMA IF NOT EXISTS GEOPULSE_DB.MARTS;

-- Step 2: DDL for RAW_MOBILITY_PINGS (10,000 rows)
CREATE OR REPLACE TABLE GEOPULSE_DB.RAW.RAW_MOBILITY_PINGS (
    ping_id VARCHAR(36) NOT NULL COMMENT 'Globally unique RFC 4122 UUIDv4 identifier for observation ping.',
    device_id VARCHAR(36) NOT NULL COMMENT 'Pseudonymous RFC 4122 UUIDv4 identifier of simulated agent.',
    event_timestamp TIMESTAMP_TZ NOT NULL COMMENT 'Observation timestamp in timezone-aware UTC.',
    latitude NUMBER(9, 6) NOT NULL COMMENT 'Geodetic latitude in decimal degrees (WGS 84).',
    longitude NUMBER(9, 6) NOT NULL COMMENT 'Geodetic longitude in decimal degrees (WGS 84).',
    accuracy_meters NUMBER(4, 1) NOT NULL COMMENT 'Simulated horizontal accuracy estimate in meters.',
    movement_mode VARCHAR(30) NOT NULL COMMENT 'pedestrian_walking, stationary_dwell, or vehicular_transit.',
    data_provenance VARCHAR(50) NOT NULL COMMENT 'Provenance tag: geopulse_synthetic_v1.',
    _ingested_at TIMESTAMP_NTZ NOT NULL DEFAULT CURRENT_TIMESTAMP(),
    _staged_file_name VARCHAR(255),
    _staged_file_row_number NUMBER(10, 0),
    CONSTRAINT pk_raw_mobility_pings PRIMARY KEY (ping_id)
) COMMENT = 'Raw landing table storing canonical 8-column synthetic GPS mobility observations.';

-- Step 3: DDL for RAW_STORE_CATCHMENT_MEMBERSHIPS (4,051 rows)
CREATE OR REPLACE TABLE GEOPULSE_DB.RAW.RAW_STORE_CATCHMENT_MEMBERSHIPS (
    ping_id VARCHAR(36) NOT NULL COMMENT 'Discrete GPS observation ping UUIDv4.',
    device_id VARCHAR(36) NOT NULL COMMENT 'Device UUIDv4.',
    event_timestamp TIMESTAMP_TZ NOT NULL COMMENT 'Observation timestamp in UTC.',
    store_id VARCHAR(20) NOT NULL COMMENT 'Store identifier (STORE_A, STORE_B, STORE_C, STORE_D).',
    store_name VARCHAR(100) NOT NULL COMMENT 'Storefront name (e.g. GeoPulse Coffee A).',
    distance_meters NUMBER(8, 2) NOT NULL COMMENT 'Planar distance to store centroid in EPSG:32643.',
    movement_mode VARCHAR(30) NOT NULL COMMENT 'Movement mode.',
    data_provenance VARCHAR(50) NOT NULL COMMENT 'Provenance tag: geopulse_synthetic_v1.',
    _ingested_at TIMESTAMP_NTZ NOT NULL DEFAULT CURRENT_TIMESTAMP(),
    _staged_file_name VARCHAR(255),
    _staged_file_row_number NUMBER(10, 0),
    CONSTRAINT pk_raw_store_catchment_memberships PRIMARY KEY (ping_id, store_id)
) COMMENT = 'Raw landing table storing spatial catchment memberships from Week 2 Sedona joins.';

-- Step 4: Staging Format and Internal Stage Definition
CREATE OR REPLACE FILE FORMAT GEOPULSE_DB.RAW.CSV_GEOPULSE_FORMAT
    TYPE = CSV
    FIELD_DELIMITER = ','
    RECORD_DELIMITER = '\n'
    SKIP_HEADER = 1
    FIELD_OPTIONALLY_ENCLOSED_BY = '"'
    NULL_IF = ('', 'NULL', 'null')
    EMPTY_FIELD_AS_NULL = TRUE;

CREATE OR REPLACE STAGE GEOPULSE_DB.RAW.GEOPULSE_RAW_STAGE
    FILE_FORMAT = GEOPULSE_DB.RAW.CSV_GEOPULSE_FORMAT;
```

---

## 4. Input Dataset Ingestion Specifications

Upload the two local verified CSV files to Snowflake via SnowSQL or Snowsight:

1. **Raw Mobility Pings CSV**:
   - Local Path: `data/raw/synthetic_mobility_pings.csv`
   - Record Count: **10,000 rows** (plus header)
   - SHA256 Hash: `33d75eaecff3e00cf76d6fc48b046a6fec836cbb692bbda3589b2ceee28cfb75`
   - SnowSQL PUT Command:
     ```bash
     PUT file://data/raw/synthetic_mobility_pings.csv @GEOPULSE_DB.RAW.GEOPULSE_RAW_STAGE AUTO_COMPRESS=TRUE;
     ```
   - Ingestion Query:
     ```sql
     COPY INTO GEOPULSE_DB.RAW.RAW_MOBILITY_PINGS (
         ping_id, device_id, event_timestamp, latitude, longitude,
         accuracy_meters, movement_mode, data_provenance,
         _staged_file_name, _staged_file_row_number
     )
     FROM (
         SELECT $1, $2, $3, $4, $5, $6, $7, $8, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER
         FROM @GEOPULSE_DB.RAW.GEOPULSE_RAW_STAGE/synthetic_mobility_pings.csv.gz
     );
     ```

2. **Canonical Catchment Memberships CSV**:
   - Local Path: `data/processed/week2_verification/store_catchment_memberships/part-00000-39b544ad-119e-4473-819c-c8304a9025af-c000.csv`
   - Record Count: **4,051 rows** (plus header)
   - SHA256 Hash: `750f757f49a888c347f3b5ddf797dd24d45802a4bf4087e5008beea087cb3d00`
   - SnowSQL PUT Command:
     ```bash
     PUT file://data/processed/week2_verification/store_catchment_memberships/part-00000-39b544ad-119e-4473-819c-c8304a9025af-c000.csv @GEOPULSE_DB.RAW.GEOPULSE_RAW_STAGE AUTO_COMPRESS=TRUE;
     ```
   - Ingestion Query:
     ```sql
     COPY INTO GEOPULSE_DB.RAW.RAW_STORE_CATCHMENT_MEMBERSHIPS (
         ping_id, device_id, event_timestamp, store_id, store_name,
         distance_meters, movement_mode, data_provenance,
         _staged_file_name, _staged_file_row_number
     )
     FROM (
         SELECT $1, $2, $3, $4, $5, $6, $7, $8, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER
         FROM @GEOPULSE_DB.RAW.GEOPULSE_RAW_STAGE/part-00000-39b544ad-119e-4473-819c-c8304a9025af-c000.csv.gz
     );
     ```

---

## 5. Local Environment & dbt Profile Setup

### 5.1 Python Environment Prerequisite
Install the official Snowflake adapter for dbt Core:
```bash
pip install "dbt-snowflake>=1.7.0,<1.9.0"
```

### 5.2 dbt Profile Configuration (`~/.dbt/profiles.yml`)
Configure connection credentials securely via environment variables:

```yaml
geopulse_analytics:
  target: prod
  outputs:
    prod:
      type: snowflake
      account: "{{ env_var('SNOWFLAKE_ACCOUNT') }}"
      user: "{{ env_var('SNOWFLAKE_USER') }}"
      password: "{{ env_var('SNOWFLAKE_PASSWORD') }}"
      role: "{{ env_var('SNOWFLAKE_ROLE', 'GEOPULSE_ENGINEER') }}"
      database: "{{ env_var('SNOWFLAKE_DATABASE', 'GEOPULSE_DB') }}"
      warehouse: "{{ env_var('SNOWFLAKE_WAREHOUSE', 'COMPUTE_WH') }}"
      schema: MARTS
      threads: 4
      client_session_keep_alive: False
      query_tag: "geopulse_week3_dbt"
```

### 5.3 Local Environment Session Variables (PowerShell Example)
```powershell
$env:SNOWFLAKE_ACCOUNT = "your_org-your_account"
$env:SNOWFLAKE_USER = "your_username"
$env:SNOWFLAKE_PASSWORD = "<secure_account_password>"
$env:SNOWFLAKE_ROLE = "GEOPULSE_ENGINEER"
$env:SNOWFLAKE_DATABASE = "GEOPULSE_DB"
$env:SNOWFLAKE_WAREHOUSE = "COMPUTE_WH"
```

---

## 6. Canonical Analytical Metrics Specification

The Week 3 data layer implements six canonical spatial and temporal mobility metrics:

### 6.1 Geometric Overlap Ratio (GOR)
$$\text{GOR}(A, B) = \frac{\text{Area}(\text{Catchment } A \cap \text{Catchment } B)}{\text{Area}(\text{Catchment } A \cup \text{Catchment } B)}$$
- **Catchment Specification**: Exact planar regular 32-gon ($r = 500\text{ m}$, 33 vertices, projected in UTM Zone 43N / EPSG:32643).
- **Single Catchment Area**: $A_0 = 16 \times 500^2 \times \sin(\pi/16) \approx 780,361.29\text{ m}^2$.
- **Disjoint Union Area**: $2 \times A_0 = 1,560,722.58\text{ m}^2$.
- **Canonical Reference Values**:
  - `STORE_A – STORE_B`: Lens = **$29,518.22\text{ m}^2$**, Union = **$1,531,204.36\text{ m}^2$**, GOR = **$0.0193$**
  - `STORE_B – STORE_D`: Lens = **$23,003.02\text{ m}^2$**, Union = **$1,537,719.56\text{ m}^2$**, GOR = **$0.0150$**
  - `STORE_B – STORE_C`: Lens = **$16,111.54\text{ m}^2$**, Union = **$1,544,611.04\text{ m}^2$**, GOR = **$0.0104$**
  - Disjoint pairs (`STORE_A-C`, `STORE_A-D`, `STORE_C-D`): Lens = **$0.00\text{ m}^2$**, GOR = **$0.0000$**

### 6.2 Device Jaccard Index (DJI)
$$\text{DJI}(A, B) = \frac{|D_A \cap D_B|}{|D_A \cup D_B|}$$
- $D_A, D_B$: Set of distinct devices observed in Catchment A and B across the observation window. Bounded in $[0.0000, 1.0000]$.

### 6.3 Device Overlap Coefficient (DOC)
$$\text{DOC}(A, B) = \frac{|D_A \cap D_B|}{\min(|D_A|, |D_B|)}$$
- Symmetric Szymkiewicz-Simpson coefficient measuring the proportion of the smaller catchment's audience shared with the larger store.

### 6.4 Pairwise Cross-Catchment Transition Rate (PCTR)
$$\text{PCTR}_{\le \tau}(A \to B) = \frac{\text{Distinct devices observed in } A \text{ completing a valid transition to } B \text{ within } \tau \text{ minutes}}{\text{All distinct devices observed in origin catchment } A}$$
- **Windows ($\tau$)**: 15 minutes, 30 minutes, 60 minutes.
- **Contract Numerator**: Distinct qualifying devices (`COUNT(DISTINCT device_id)`), not event row counts.
- **Contract Denominator**: Total distinct devices observed anywhere in origin catchment across the full observation window. Evaluates strictly to `NULL` if denominator is zero (`NULLIF(total_origin_devices, 0)`).
- **Kinematic Constraints**: Elapsed duration $\le 60.0\text{ min}$; inter-catchment speed $\le 15.0\text{ m/s}$ ($54.0\text{ km/h}$).
- **Monotonicity Invariant**: $0 \le U_{15\text{m}} \le U_{30\text{m}} \le U_{60\text{m}} \le N_{\text{orig}}$ and $0.0000 \le \text{PCTR}_{15\text{m}} \le \text{PCTR}_{30\text{m}} \le \text{PCTR}_{60\text{m}} \le 1.0000$.

### 6.5 Peak Hour Index (PHI)
$$\text{PHI}(s) = \frac{\max_{h \in [8, 21]} \text{Ping Volume}(s, h)}{\text{Median}_{h \in [8, 21]} \text{Ping Volume}(s, h)}$$
- Evaluated across the 14 operating hours (08:00–21:59 local IST).
- Earliest hour tie-breaking: `MIN(hour_of_day)` where hourly volume equals peak volume.
- Zero-median safety: Returns `NULL` if median operating volume is zero, with `has_zero_median_activity = TRUE`.

### 6.6 Low-Activity Hour Share (LAHS)
$$\text{LAHS}(s) = \frac{\sum_{h=8}^{21} \mathbb{I}(\text{Ping Volume}(s, h) < 0.50 \times \text{Median}(s))}{14}$$
- Measures the fraction of the retail operating day during which pedestrian traffic falls strictly below 50% of the store's normal operating volume. Bounded in $[0.0000, 1.0000]$.
- **Analytical Modeling Assumption**: The 14-hour operating window (08:00–21:59 IST) is an analytical modeling assumption for retail traffic evaluation, rather than an empirically validated store schedule.

### 6.7 Explicit Exclusion of Conversion Readiness Score (CRS)
The unapproved composite metric "Conversion Readiness Score" (CRS) is **permanently excluded** from all canonical models, marts, and schema definitions. Commercial purchase intent or transaction probability must not be asserted from synthetic GPS trajectory coordinates.

---

## 7. Step-by-Step Live Deployment Execution Sequence

When live cloud deployment is separately authorized, execute the following commands in order from the repository root:

### Step 1: Preflight Connection Check
```bash
dbt debug --project-dir dbt/geopulse_analytics
```
*Must return `Connection: OK. All checks passed!` before proceeding.*

### Step 2: Compile SQL Models & Inspect Jinja Graph
```bash
dbt compile --project-dir dbt/geopulse_analytics
```

### Step 3: Materialize Staging Layer (Views)
```bash
dbt run --project-dir dbt/geopulse_analytics --select staging
```

### Step 4: Materialize Intermediate Trajectory Grid (Views)
```bash
dbt run --project-dir dbt/geopulse_analytics --select intermediate
```

### Step 5: Materialize Production Analytical Marts (Tables)
```bash
dbt run --project-dir dbt/geopulse_analytics --select marts
```

### Step 6: Execute Automated Contract & Invariant Tests
```bash
dbt test --project-dir dbt/geopulse_analytics
```
*Runs all column constraints, schema tests, and custom singular invariant tests (`assert_fct_cross_catchment_pctr_invariants`, `assert_fct_store_pairwise_overlap_bounds`, `assert_fct_store_temporal_opportunity_invariants`).*

---

## 8. Expected Row Counts & Post-Execution Reconciliation

Following `dbt run`, query Snowflake to verify exact row counts against verified offline baselines:

| Model Name | Snowflake Object Type | Expected Rows | Reconciliation Query |
| :--- | :--- | :---: | :--- |
| `stg_mobility_pings` | View | **10,000** | `SELECT COUNT(*) FROM GEOPULSE_DB.MARTS.STG_MOBILITY_PINGS;` |
| `stg_store_catchment_memberships` | View | **4,051** | `SELECT COUNT(*) FROM GEOPULSE_DB.MARTS.STG_STORE_CATCHMENT_MEMBERSHIPS;` |
| `int_store_spatial_states` | View | **60,000** | `SELECT COUNT(*), COUNT(DISTINCT pairwise_state) FROM GEOPULSE_DB.MARTS.INT_STORE_SPATIAL_STATES;` *(Must equal 60,000 rows and 4 distinct states)* |
| `int_store_pairwise_device_transitions` | View | **194** | `SELECT COUNT(*), COUNT(DISTINCT device_id) FROM GEOPULSE_DB.MARTS.INT_STORE_PAIRWISE_DEVICE_TRANSITIONS;` *(Must equal 194 rows)* |
| `fct_store_pairwise_overlap` | Table | **6** | `SELECT COUNT(*) FROM GEOPULSE_DB.MARTS.FCT_STORE_PAIRWISE_OVERLAP;` *(Must equal 6 rows)* |
| `fct_store_pairwise_hourly_overlap` | Table | **84** | `SELECT COUNT(*) FROM GEOPULSE_DB.MARTS.FCT_STORE_PAIRWISE_HOURLY_OVERLAP;` *(Must equal 84 rows)* |
| `fct_store_cross_catchment_transitions` | Table | **12** | `SELECT COUNT(*) FROM GEOPULSE_DB.MARTS.FCT_STORE_CROSS_CATCHMENT_TRANSITIONS;` *(Must equal 12 rows)* |
| `fct_store_temporal_opportunity` | Table | **4** | `SELECT COUNT(*) FROM GEOPULSE_DB.MARTS.FCT_STORE_TEMPORAL_OPPORTUNITY;` *(Must equal 4 rows)* |

### Post-Deployment Reconciliation Verification Queries
```sql
-- 1. Verify Spatial State Distribution across 60,000 rows
SELECT pairwise_state, COUNT(*) AS count
FROM GEOPULSE_DB.MARTS.INT_STORE_SPATIAL_STATES
GROUP BY pairwise_state
ORDER BY pairwise_state;
-- Expected: DEST_ONLY: 5322, ORIGIN_ONLY: 6641, OUTSIDE_PAIR: 47942, SHARED_PAIR: 95

-- 2. Verify PCTR Invariants across all 12 directed pairs
SELECT origin_store_id, destination_store_id,
       total_origin_devices, unique_transitioning_devices_60m, pctr_60m
FROM GEOPULSE_DB.MARTS.FCT_STORE_CROSS_CATCHMENT_TRANSITIONS
WHERE unique_transitioning_devices_60m > total_origin_devices
   OR pctr_60m > 1.0000;
-- Expected: 0 rows returned

-- 3. Verify Canonical GOR Values
SELECT store_id_a, store_id_b, lens_intersection_area_m2, geometric_overlap_ratio
FROM GEOPULSE_DB.MARTS.FCT_STORE_PAIRWISE_OVERLAP
ORDER BY store_id_a, store_id_b;
-- Expected: STORE_A-B: 0.0193, STORE_B-C: 0.0104, STORE_B-D: 0.0150, others: 0.0000
```

---

## 9. Failure Handling, Idempotency & Rollback

1. **Idempotent View & Table Materialization**:
   - Staging and Intermediate models materialize as `view` (`CREATE OR REPLACE VIEW`).
   - Mart models materialize as `table` (`CREATE OR REPLACE TABLE` via atomic table swapping).
   - In the event of a query or syntax error during execution, existing tables are not dropped or corrupted.
2. **Partial Run Recovery**:
   - If a failure occurs in a downstream mart, re-run only the failed model and its downstream dependents:
     ```bash
     dbt run --project-dir dbt/geopulse_analytics --select <failed_model_name>+
     ```
3. **Rollback Strategy**:
   - dbt transformations are strictly read-only with respect to `GEOPULSE_DB.RAW`. Raw data is never mutated.
   - If rollback to Week 2 state is required, drop newly created Week 3 tables:
     ```sql
     DROP TABLE IF EXISTS GEOPULSE_DB.MARTS.FCT_STORE_PAIRWISE_OVERLAP;
     DROP TABLE IF EXISTS GEOPULSE_DB.MARTS.FCT_STORE_PAIRWISE_HOURLY_OVERLAP;
     DROP TABLE IF EXISTS GEOPULSE_DB.MARTS.FCT_STORE_CROSS_CATCHMENT_TRANSITIONS;
     DROP TABLE IF EXISTS GEOPULSE_DB.MARTS.FCT_STORE_TEMPORAL_OPPORTUNITY;
     ```

---

## 10. Credential Safety & Audit Compliance Checklist

- [x] Zero raw database passwords, tokens, or cloud secrets committed to Git.
- [x] Profile configured exclusively via `env_var('...')`.
- [x] `.gitignore` verified to exclude `.env`, `profiles.yml`, and `target/`.
- [x] Zero cloud connections or credit-consuming queries executed during deployment preparation.
- [x] 100% SHA256 integrity maintained on all 70 baseline manifest files.
- [x] 100K benchmark Run 1 sealed artifacts untouched.
- [x] Deployment Stop Gate: Live Snowflake execution requires separate, explicit authorization.
