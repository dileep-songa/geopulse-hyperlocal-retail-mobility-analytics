{{
    config(
        materialized='table'
    )
}}

/*
    Model: fct_store_cannibalization_analysis
    Layer: Mart
    Grain: store_id (4 candidate store locations)

    Purpose:
    Computes formal store-level and network-wide cannibalization & multi-store mobility metrics:
    - Distinct devices observed per store catchment.
    - Exclusive devices per store (devices active in strictly one store catchment).
    - Multi-store devices per store (devices active in this store that also visited >= 1 other store).
    - Store multi-visit percentage: (multi_store_devices / store_distinct_devices) * 100.
    - Network-wide total unique devices across any store: 350.
    - Network-wide multi-store devices visiting >= 2 distinct stores: 134.
    - Network-wide multi-store device percentage: (134 / 350) * 100 = 38.29%.
    - Fully safe division (NULLIF on denominator).
    - Strict synthetic data provenance disclaimer.
*/

WITH tagged AS (
    SELECT * FROM {{ ref('int_store_memberships_overlap_tagged') }}
),

network_summary AS (
    SELECT
        COUNT(DISTINCT device_id) AS distinct_devices_observed_in_any_store,
        COUNT(DISTINCT multi_catchment_device_id) AS distinct_devices_visiting_2_or_more_stores,
        ROUND(
            100.0 * COUNT(DISTINCT multi_catchment_device_id) /
            NULLIF(COUNT(DISTINCT device_id), 0),
            2
        )::NUMBER(5, 2) AS network_multi_store_device_percentage,
        MIN(event_timestamp_ist) AS observation_window_start_ist,
        MAX(event_timestamp_ist) AS observation_window_end_ist
    FROM tagged
),

store_summary AS (
    SELECT
        store_id,
        store_name,
        COUNT(ping_id) AS total_pings,
        COUNT(DISTINCT device_id) AS distinct_devices_store,
        COUNT(DISTINCT exclusive_device_id) AS exclusive_devices_store,
        COUNT(DISTINCT multi_catchment_device_id) AS multi_store_devices_store,
        ROUND(
            100.0 * COUNT(DISTINCT multi_catchment_device_id) /
            NULLIF(COUNT(DISTINCT device_id), 0),
            2
        )::NUMBER(5, 2) AS store_multi_visit_percentage
    FROM tagged
    GROUP BY
        store_id,
        store_name
)

SELECT
    s.store_id,
    s.store_name,
    s.total_pings,
    s.distinct_devices_store,
    s.exclusive_devices_store,
    s.multi_store_devices_store,
    s.store_multi_visit_percentage,
    n.distinct_devices_observed_in_any_store,
    n.distinct_devices_visiting_2_or_more_stores,
    n.network_multi_store_device_percentage,
    n.observation_window_start_ist,
    n.observation_window_end_ist,
    'Asia/Kolkata'::VARCHAR(20) AS observation_timezone,
    'geopulse_synthetic_v1'::VARCHAR(30) AS data_provenance,
    'Synthetic trajectory overlap; not indicative of commercial customer cannibalization or revenue loss'::VARCHAR(150) AS analytical_caveat
FROM store_summary s
CROSS JOIN network_summary n
ORDER BY
    s.store_id
