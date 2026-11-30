-- Invariant assertion for fct_store_cannibalization_analysis
-- Returns failing rows if mathematical or topological partitions are violated:
-- 1. exclusive_devices_store + multi_store_devices_store must equal distinct_devices_store
-- 2. store_multi_visit_percentage must be bounded in [0.0, 100.0]
-- 3. network_multi_store_device_percentage must be bounded in [0.0, 100.0]
-- 4. distinct_devices_visiting_2_or_more_stores cannot exceed distinct_devices_observed_in_any_store

SELECT
    store_id,
    store_name,
    distinct_devices_store,
    exclusive_devices_store,
    multi_store_devices_store,
    store_multi_visit_percentage,
    distinct_devices_observed_in_any_store,
    distinct_devices_visiting_2_or_more_stores,
    network_multi_store_device_percentage
FROM {{ ref('fct_store_cannibalization_analysis') }}
WHERE
    (exclusive_devices_store + multi_store_devices_store) != distinct_devices_store
    OR store_multi_visit_percentage < 0.0
    OR store_multi_visit_percentage > 100.0
    OR network_multi_store_device_percentage < 0.0
    OR network_multi_store_device_percentage > 100.0
    OR distinct_devices_visiting_2_or_more_stores > distinct_devices_observed_in_any_store
    OR distinct_devices_store > distinct_devices_observed_in_any_store
