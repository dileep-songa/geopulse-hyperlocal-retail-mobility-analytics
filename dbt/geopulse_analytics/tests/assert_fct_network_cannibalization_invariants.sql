-- Invariant assertion for fct_network_cannibalization_summary
-- Returns failing rows if network-level mobility accounting invariants are violated:
-- 1. single_store_devices + multi_store_devices must strictly partition total observed devices
-- 2. percentage sum must reconcile to 100.00% (within 0.05 rounding tolerance)
-- 3. multi_store_device_percentage must be strictly bounded in [0.0, 100.0]
-- 4. total monitored stores must equal 4

SELECT
    study_area_id,
    total_monitored_stores,
    distinct_devices_observed_in_any_store,
    distinct_devices_visiting_single_store,
    distinct_devices_visiting_2_or_more_stores,
    multi_store_device_percentage,
    single_store_device_percentage
FROM {{ ref('fct_network_cannibalization_summary') }}
WHERE
    (distinct_devices_visiting_single_store + distinct_devices_visiting_2_or_more_stores) != distinct_devices_observed_in_any_store
    OR ABS((multi_store_device_percentage + single_store_device_percentage) - 100.00) > 0.05
    OR multi_store_device_percentage < 0.0
    OR multi_store_device_percentage > 100.0
    OR single_store_device_percentage < 0.0
    OR single_store_device_percentage > 100.0
    OR total_monitored_stores != 4
