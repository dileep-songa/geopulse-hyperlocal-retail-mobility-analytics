# GeoPulse Analytics — dbt ELT Project

**dbt Project Name:** `geopulse_analytics`<br/>
**dbt Profile:** `geopulse_analytics`<br/>
**Target Platform:** Snowflake Data Cloud (`GEOPULSE_DB.ANALYTICS`)<br/>
**Source Schema:** `GEOPULSE_DB.RAW`<br/>
**Compatible Versions:** `dbt-core 1.12.7` / `dbt-snowflake 1.12.5` (Python 3.12)<br/>

---

## 1. Overview

This dbt project implements the dimensional modeling and cloud ELT transformation layer for **GeoPulse: Hyper-Local Retail Mobility Analytics**. It ingests verified synthetic telemetry and spatial catchment memberships from Snowflake `GEOPULSE_DB.RAW` landing tables, converts timestamps to Indian Standard Time (`Asia/Kolkata`), models trajectory states and directional transitions, and materializes **10 production retail intelligence marts** (4 Week 2 baseline marts + 6 Week 3 overlap/transition/cannibalization marts).

> [!NOTE]
> **Week 4 Orchestration Boundary:** The containerized Airflow DAG (`airflow/dags/geopulse_daily_pipeline.py`) schedules `dbt debug`, `dbt run`, and `dbt test` against these existing Week 1–3 Snowflake models. No automated H3-to-Snowflake ingestion table or H3 dbt models exist yet.

---

## 2. Project Architecture & Lineage

The transformation lineage spans two raw landing tables (`RAW_MOBILITY_PINGS`, `RAW_STORE_CATCHMENT_MEMBERSHIPS`), two staging views, three intermediate views, and ten mart tables:

```text
GEOPULSE_DB.RAW
  ├── raw_mobility_pings (10,000 rows) ──▶ stg_mobility_pings (View, 10,000 rows)
  └── raw_store_catchment_memberships (4,051 rows) ──▶ stg_store_catchment_memberships (View, 4,051 rows)
        │
        ├─▶ int_store_memberships_overlap_tagged (View, 4,051 rows) ──▶ Week 2 Marts (4 tables)
        ├─▶ int_store_spatial_states (View, 60,000 pair-ping rows) ─────▶ Overlap & Cannibalization Marts
        └─▶ int_store_pairwise_device_transitions (View, 194 events) ─▶ fct_store_cross_catchment_transitions (12 ordered pair rows)
```

### Source Relations (`models/staging/_sources.yml`)
- **`GEOPULSE_DB.RAW.RAW_MOBILITY_PINGS`**: Canonical `10,000`-ping UTC synthetic GPS telemetry table (`500` devices).
- **`GEOPULSE_DB.RAW.RAW_STORE_CATCHMENT_MEMBERSHIPS`**: `4,051` spatial point-in-polygon join observations matching synthetic pings to `500 m` candidate store buffers.

### Staging & Intermediate Models (Materialized as Views)
- **`stg_mobility_pings`** (`models/staging/stg_mobility_pings.sql`): Stages all `10,000` pings with `Asia/Kolkata` (`TIMESTAMP_NTZ`) conversions.
- **`stg_store_catchment_memberships`** (`models/staging/stg_store_catchment_memberships.sql`): Casts `4,051` catchment records, converts UTC -> IST, and derives `calendar_date`, `hour_of_day`, and diurnal dayparts (`morning`, `afternoon`, `evening`, `night`).
- **`int_store_memberships_overlap_tagged`** (`models/intermediate/int_store_memberships_overlap_tagged.sql`): Computes ping- and device-level overlaps without Cartesian fan-out (`4,051` rows).
- **`int_store_spatial_states`** (`models/intermediate/int_store_spatial_states.sql`): Preserves the `10,000`-ping universe across all `6` unordered store pairs (`60,000` rows: `ORIGIN_ONLY`, `DEST_ONLY`, `SHARED_PAIR`, `OUTSIDE_PAIR`).
- **`int_store_pairwise_device_transitions`** (`models/intermediate/int_store_pairwise_device_transitions.sql`): Extracts **`194` event-level directed transitions** (`<= 60` min, anomaly-segmented via `LEAD(...) IGNORE NULLS`).

### Mart Models (Materialized as Tables)
- **Week 2 Marts (`4` tables):**
  - `fct_hourly_store_activity` (`81` active store-hour rows)
  - `fct_store_time_of_day_activity` (`16` store-daypart rows)
  - `fct_daily_store_summary` (`8` store-day rows)
  - `fct_store_overlap_summary` (`4` store exclusivity summary rows)
- **Week 3 Marts (`6` tables):**
  - `fct_store_pairwise_overlap` (`6` unordered store-pair overlap rows: `GOR`, `DJI`, `DOC`, lens pings)
  - `fct_store_pairwise_hourly_overlap` (`84` pairwise hourly rows)
  - `fct_store_cross_catchment_transitions` (`12` ordered store-pair aggregate rows summarizing the `194` intermediate transition events via `PCTR_15m/30m/60m`, `median_transit_minutes`, and `mean_transit_speed_mps`)
  - `fct_store_temporal_opportunity` (`4` store `PHI`/`LAHS` rows)
  - `fct_store_cannibalization_analysis` (`4` store cannibalization rows)
  - `fct_network_cannibalization_summary` (`1` study-area summary row: `350` devices, `216` single-store, `134` multi-store `38.29%`)

---

## 3. Configuration & Authentication

### External Profiles Setup
In compliance with repository security standards, all Snowflake connection parameters and authentication credentials must reside outside version control in the user profile directory:

- **Windows**: `%USERPROFILE%\.dbt\profiles.yml`
- **Linux / macOS**: `~/.dbt/profiles.yml`

An example configuration structure for `profiles.yml`:

```yaml
geopulse_analytics:
  target: dev
  outputs:
    dev:
      type: snowflake
      account: <your_snowflake_account>
      user: <your_username>
      authenticator: <externalbrowser | OAUTH_AUTHORIZATION_CODE | username_password>
      role: ACCOUNTADMIN  # or dedicated analytics role
      database: GEOPULSE_DB
      warehouse: COMPUTE_WH
      schema: ANALYTICS
      threads: 1
```

> [!WARNING]
> **Cloud Compute & Usage Notice**
> Executing dbt commands connects to your live Snowflake instance and will consume Snowflake warehouse compute credits. Never commit `profiles.yml`, tokens, passwords, or credentials to the repository.

---

## 4. Execution & Validation Commands

Execute commands from the repository root or project directory:

```powershell
# 1. Test Snowflake connection and profile validity
dbt debug --project-dir dbt/geopulse_analytics

# 2. Build models and execute complete test suite
dbt build --project-dir dbt/geopulse_analytics --target dev

# 3. Run tests only
dbt test --project-dir dbt/geopulse_analytics --target dev
```

---

## 5. Test Suite & Validation Results

- **Historical Live Snowflake dbt Run (`target/run_results.json`, `2026-11-30T16:10:01Z`):** **`104` scoped dbt tests passed** (`0` failures) across the Week 3 staging, intermediate, and analytical mart models (`GEOPULSE_DB.ANALYTICS`), superseding the earlier `65`-test Week 2 build (`4` baseline marts). Note: this historical artifact predates Week 4 commits and was not re-run during offline audits.
- **Offline DuckDB SQL Parity (`tests/test_dbt_offline_reconciliation.py`):** **`22` tests passing** locally against canonical CSV inputs, validating row counts (`60,000` states, `194` intermediate transition events, `12` store-pair transition summary rows), metric parity (`GOR`, `DJI`, `DOC`, `PCTR`, `PHI`, `LAHS`, cannibalization), and singular invariants without consuming Snowflake credits.
- **Airflow Orchestration Status:** `airflow/dags/geopulse_daily_pipeline.py` schedules `dbt debug`, `dbt run`, and `dbt test` using the zero-secret `airflow/profiles/profiles.yml.example` template; DAG structure is offline-tested (`tests/test_airflow_dag_integrity.py`), while live containerized execution has not been run yet.
