{{
    config(
        materialized='table'
    )
}}

/*
    Model: fct_network_cannibalization_summary
    Layer: Mart
    Grain: study_area_id (1 row network summary)

    Purpose:
    Computes overall network-level customer mobility and catchment overlap KPIs:
    - distinct_devices_observed_in_any_store: Total unique devices entering any candidate catchment (350).
    - distinct_devices_visiting_single_store: Unique devices entering strictly one catchment (216).
    - distinct_devices_visiting_2_or_more_stores: Unique devices visiting >= 2 distinct catchments (134).
    - multi_store_device_percentage: (134 / 350) * 100 = 38.29%.
    - single_store_device_percentage: (216 / 350) * 100 = 61.71%.
    - Safe null denominator handling (NULLIF on denominator).
    - Explicit analytical caveat distinguishing synthetic trajectory overlap from commercial loss.
*/

WITH tagged AS (
    SELECT * FROM {{ ref('int_store_memberships_overlap_tagged') }}
)

SELECT
    'GEOPULSE_STUDY_AREA'::VARCHAR(30) AS study_area_id,
    4 AS total_monitored_stores,
    COUNT(ping_id) AS total_membership_pings,
    COUNT(DISTINCT device_id) AS distinct_devices_observed_in_any_store,
    COUNT(DISTINCT exclusive_device_id) AS distinct_devices_visiting_single_store,
    COUNT(DISTINCT multi_catchment_device_id) AS distinct_devices_visiting_2_or_more_stores,
    ROUND(
        100.0 * COUNT(DISTINCT multi_catchment_device_id) /
        NULLIF(COUNT(DISTINCT device_id), 0),
        2
    )::NUMBER(5, 2) AS multi_store_device_percentage,
    ROUND(
        100.0 * COUNT(DISTINCT exclusive_device_id) /
        NULLIF(COUNT(DISTINCT device_id), 0),
        2
    )::NUMBER(5, 2) AS single_store_device_percentage,
    MIN(event_timestamp_ist) AS observation_window_start_ist,
    MAX(event_timestamp_ist) AS observation_window_end_ist,
    'Asia/Kolkata'::VARCHAR(20) AS observation_timezone,
    'geopulse_synthetic_v1'::VARCHAR(30) AS data_provenance,
    'Synthetic trajectory overlap; not indicative of commercial customer cannibalization or revenue loss'::VARCHAR(150) AS analytical_caveat
FROM tagged
