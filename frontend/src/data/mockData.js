/**
 * GeoPulse Verified Reference Data Fixtures.
 * Exact figures reconciled against canonical 10K dataset and Python analytical engine.
 */

export const MOCK_STORES = [
  {
    store_id: "STORE_A",
    store_name: "GeoPulse Coffee A",
    longitude: 77.6320,
    latitude: 12.9760,
    catchment_radius_m: 500.0,
    color: "#2563eb", // Blue
    location_type: "hypothetical_candidate",
    data_provenance: "geopulse_synthetic_v1",
  },
  {
    store_id: "STORE_B",
    store_name: "GeoPulse Coffee B",
    longitude: 77.6400,
    latitude: 12.9780,
    catchment_radius_m: 500.0,
    color: "#dc2626", // Red
    location_type: "hypothetical_candidate",
    data_provenance: "geopulse_synthetic_v1",
  },
  {
    store_id: "STORE_C",
    store_name: "GeoPulse Coffee C",
    longitude: 77.6480,
    latitude: 12.9810,
    catchment_radius_m: 500.0,
    color: "#16a34a", // Green
    location_type: "hypothetical_candidate",
    data_provenance: "geopulse_synthetic_v1",
  },
  {
    store_id: "STORE_D",
    store_name: "GeoPulse Coffee D",
    longitude: 77.6380,
    latitude: 12.9860,
    catchment_radius_m: 500.0,
    color: "#d97706", // Amber
    location_type: "hypothetical_candidate",
    data_provenance: "geopulse_synthetic_v1",
  },
];

export const MOCK_KPIS = {
  study_area_id: "GEOPULSE_STUDY_AREA",
  total_monitored_stores: 4,
  total_membership_pings: 4051,
  distinct_devices_observed_in_any_store: 350,
  distinct_devices_visiting_single_store: 216,
  distinct_devices_visiting_2_or_more_stores: 134,
  multi_store_device_percentage: 38.29,
  single_store_device_percentage: 61.71,
  observation_window_start_ist: "2026-11-16 13:30:07",
  observation_window_end_ist: "2026-11-17 12:22:00",
  observation_timezone: "Asia/Kolkata",
  data_provenance: "geopulse_synthetic_v1",
  analytical_caveat:
    "Synthetic trajectory overlap; not indicative of commercial customer cannibalization or revenue loss",
};

export const MOCK_STORE_CANNIBALIZATION = [
  {
    store_id: "STORE_A",
    store_name: "GeoPulse Coffee A",
    total_pings: 1190,
    distinct_devices_store: 146,
    exclusive_devices_store: 81,
    multi_store_devices_store: 65,
    store_multi_visit_percentage: 44.52,
    distinct_devices_observed_in_any_store: 350,
    distinct_devices_visiting_2_or_more_stores: 134,
    network_multi_store_device_percentage: 38.29,
  },
  {
    store_id: "STORE_B",
    store_name: "GeoPulse Coffee B",
    total_pings: 1118,
    distinct_devices_store: 146,
    exclusive_devices_store: 37,
    multi_store_devices_store: 109,
    store_multi_visit_percentage: 74.66,
    distinct_devices_observed_in_any_store: 350,
    distinct_devices_visiting_2_or_more_stores: 134,
    network_multi_store_device_percentage: 38.29,
  },
  {
    store_id: "STORE_C",
    store_name: "GeoPulse Coffee C",
    total_pings: 930,
    distinct_devices_store: 127,
    exclusive_devices_store: 57,
    multi_store_devices_store: 70,
    store_multi_visit_percentage: 55.12,
    distinct_devices_observed_in_any_store: 350,
    distinct_devices_visiting_2_or_more_stores: 134,
    network_multi_store_device_percentage: 38.29,
  },
  {
    store_id: "STORE_D",
    store_name: "GeoPulse Coffee D",
    total_pings: 813,
    distinct_devices_store: 105,
    exclusive_devices_store: 41,
    multi_store_devices_store: 64,
    store_multi_visit_percentage: 60.95,
    distinct_devices_observed_in_any_store: 350,
    distinct_devices_visiting_2_or_more_stores: 134,
    network_multi_store_device_percentage: 38.29,
  },
];

export const MOCK_PAIRWISE_OVERLAP = [
  {
    store_id_a: "STORE_A",
    store_name_a: "GeoPulse Coffee A",
    store_id_b: "STORE_B",
    store_name_b: "GeoPulse Coffee B",
    lens_intersection_area_m2: 29518.22,
    union_polygon_area_m2: 1531204.36,
    geometric_overlap_ratio: 0.0193,
    unique_devices_store_a: 146,
    unique_devices_store_b: 146,
    shared_unique_devices: 53,
    union_unique_devices: 239,
    device_jaccard_index: 0.2218,
    overlap_coefficient: 0.3630,
    total_shared_lens_pings: 95,
    mean_hourly_shared_devices: 1.86,
    peak_hourly_shared_devices: 4,
    pctr_15m_a_to_b: 0.1027,
    pctr_30m_a_to_b: 0.1438,
    pctr_60m_a_to_b: 0.1575,
    pctr_15m_b_to_a: 0.1164,
    pctr_30m_b_to_a: 0.1507,
    pctr_60m_b_to_a: 0.1781,
  },
  {
    store_id_a: "STORE_A",
    store_name_a: "GeoPulse Coffee A",
    store_id_b: "STORE_C",
    store_name_b: "GeoPulse Coffee C",
    lens_intersection_area_m2: 0.0,
    union_polygon_area_m2: 1560722.58,
    geometric_overlap_ratio: 0.0,
    unique_devices_store_a: 146,
    unique_devices_store_b: 127,
    shared_unique_devices: 13,
    union_unique_devices: 260,
    device_jaccard_index: 0.0500,
    overlap_coefficient: 0.1024,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 0.0,
    peak_hourly_shared_devices: 0,
    pctr_15m_a_to_b: 0.0411,
    pctr_30m_a_to_b: 0.0479,
    pctr_60m_a_to_b: 0.0548,
    pctr_15m_b_to_a: 0.0394,
    pctr_30m_b_to_a: 0.0551,
    pctr_60m_b_to_a: 0.0630,
  },
  {
    store_id_a: "STORE_A",
    store_name_a: "GeoPulse Coffee A",
    store_id_b: "STORE_D",
    store_name_b: "GeoPulse Coffee D",
    lens_intersection_area_m2: 0.0,
    union_polygon_area_m2: 1560722.58,
    geometric_overlap_ratio: 0.0,
    unique_devices_store_a: 146,
    unique_devices_store_b: 105,
    shared_unique_devices: 16,
    union_unique_devices: 235,
    device_jaccard_index: 0.0681,
    overlap_coefficient: 0.1524,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 0.0,
    peak_hourly_shared_devices: 0,
    pctr_15m_a_to_b: 0.0479,
    pctr_30m_a_to_b: 0.0548,
    pctr_60m_a_to_b: 0.0616,
    pctr_15m_b_to_a: 0.0667,
    pctr_30m_b_to_a: 0.0857,
    pctr_60m_b_to_a: 0.1048,
  },
  {
    store_id_a: "STORE_B",
    store_name_a: "GeoPulse Coffee B",
    store_id_b: "STORE_C",
    store_name_b: "GeoPulse Coffee C",
    lens_intersection_area_m2: 16111.54,
    union_polygon_area_m2: 1544611.04,
    geometric_overlap_ratio: 0.0104,
    unique_devices_store_a: 146,
    unique_devices_store_b: 127,
    shared_unique_devices: 42,
    union_unique_devices: 231,
    device_jaccard_index: 0.1818,
    overlap_coefficient: 0.3307,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 0.0,
    peak_hourly_shared_devices: 0,
    pctr_15m_a_to_b: 0.1027,
    pctr_30m_a_to_b: 0.1370,
    pctr_60m_a_to_b: 0.1507,
    pctr_15m_b_to_a: 0.1024,
    pctr_30m_b_to_a: 0.1496,
    pctr_60m_b_to_a: 0.1732,
  },
  {
    store_id_a: "STORE_B",
    store_name_a: "GeoPulse Coffee B",
    store_id_b: "STORE_D",
    store_name_b: "GeoPulse Coffee D",
    lens_intersection_area_m2: 23003.02,
    union_polygon_area_m2: 1537719.56,
    geometric_overlap_ratio: 0.0150,
    unique_devices_store_a: 146,
    unique_devices_store_b: 105,
    shared_unique_devices: 47,
    union_unique_devices: 204,
    device_jaccard_index: 0.2304,
    overlap_coefficient: 0.4476,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 0.0,
    peak_hourly_shared_devices: 0,
    pctr_15m_a_to_b: 0.0890,
    pctr_30m_a_to_b: 0.1164,
    pctr_60m_a_to_b: 0.1233,
    pctr_15m_b_to_a: 0.1048,
    pctr_30m_b_to_a: 0.1524,
    pctr_60m_b_to_a: 0.1714,
  },
  {
    store_id_a: "STORE_C",
    store_name_a: "GeoPulse Coffee C",
    store_id_b: "STORE_D",
    store_name_b: "GeoPulse Coffee D",
    lens_intersection_area_m2: 0.0,
    union_polygon_area_m2: 1560722.58,
    geometric_overlap_ratio: 0.0,
    unique_devices_store_a: 127,
    unique_devices_store_b: 105,
    shared_unique_devices: 28,
    union_unique_devices: 204,
    device_jaccard_index: 0.1373,
    overlap_coefficient: 0.2667,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 0.0,
    peak_hourly_shared_devices: 0,
    pctr_15m_a_to_b: 0.0787,
    pctr_30m_a_to_b: 0.1024,
    pctr_60m_a_to_b: 0.1102,
    pctr_15m_b_to_a: 0.0762,
    pctr_30m_b_to_a: 0.1238,
    pctr_60m_b_to_a: 0.1429,
  },
];

export const MOCK_TRANSITIONS = [
  { origin_store_id: "STORE_A", destination_store_id: "STORE_B", origin_name: "GeoPulse Coffee A", destination_name: "GeoPulse Coffee B", total_transitions: 23, pctr_60m: 0.1575, mean_duration_minutes: 18.4, mean_transit_speed_mps: 1.35 },
  { origin_store_id: "STORE_B", destination_store_id: "STORE_A", origin_name: "GeoPulse Coffee B", destination_name: "GeoPulse Coffee A", total_transitions: 26, pctr_60m: 0.1781, mean_duration_minutes: 19.1, mean_transit_speed_mps: 1.31 },
  { origin_store_id: "STORE_B", destination_store_id: "STORE_C", origin_name: "GeoPulse Coffee B", destination_name: "GeoPulse Coffee C", total_transitions: 22, pctr_60m: 0.1507, mean_duration_minutes: 20.5, mean_transit_speed_mps: 1.28 },
  { origin_store_id: "STORE_C", destination_store_id: "STORE_B", origin_name: "GeoPulse Coffee C", destination_name: "GeoPulse Coffee B", total_transitions: 22, pctr_60m: 0.1732, mean_duration_minutes: 21.2, mean_transit_speed_mps: 1.25 },
  { origin_store_id: "STORE_B", destination_store_id: "STORE_D", origin_name: "GeoPulse Coffee B", destination_name: "GeoPulse Coffee D", total_transitions: 18, pctr_60m: 0.1233, mean_duration_minutes: 19.8, mean_transit_speed_mps: 1.33 },
  { origin_store_id: "STORE_D", destination_store_id: "STORE_B", origin_name: "GeoPulse Coffee D", destination_name: "GeoPulse Coffee B", total_transitions: 18, pctr_60m: 0.1714, mean_duration_minutes: 20.1, mean_transit_speed_mps: 1.30 },
  { origin_store_id: "STORE_C", destination_store_id: "STORE_D", origin_name: "GeoPulse Coffee C", destination_name: "GeoPulse Coffee D", total_transitions: 14, pctr_60m: 0.1102, mean_duration_minutes: 23.4, mean_transit_speed_mps: 1.19 },
  { origin_store_id: "STORE_D", destination_store_id: "STORE_C", origin_name: "GeoPulse Coffee D", destination_name: "GeoPulse Coffee C", total_transitions: 15, pctr_60m: 0.1429, mean_duration_minutes: 22.8, mean_transit_speed_mps: 1.21 },
  { origin_store_id: "STORE_A", destination_store_id: "STORE_C", origin_name: "GeoPulse Coffee A", destination_name: "GeoPulse Coffee C", total_transitions: 8, pctr_60m: 0.0548, mean_duration_minutes: 28.5, mean_transit_speed_mps: 1.05 },
  { origin_store_id: "STORE_C", destination_store_id: "STORE_A", origin_name: "GeoPulse Coffee C", destination_name: "GeoPulse Coffee A", total_transitions: 8, pctr_60m: 0.0630, mean_duration_minutes: 29.1, mean_transit_speed_mps: 1.02 },
  { origin_store_id: "STORE_A", destination_store_id: "STORE_D", origin_name: "GeoPulse Coffee A", destination_name: "GeoPulse Coffee D", total_transitions: 9, pctr_60m: 0.0616, mean_duration_minutes: 27.2, mean_transit_speed_mps: 1.08 },
  { origin_store_id: "STORE_D", destination_store_id: "STORE_A", origin_name: "GeoPulse Coffee D", destination_name: "GeoPulse Coffee A", total_transitions: 11, pctr_60m: 0.1048, mean_duration_minutes: 26.4, mean_transit_speed_mps: 1.11 },
];

// Helper to compute regular 32-gon vertices for 500m catchment buffer
function get32GonCoordinates(centerLon, centerLat, radiusM = 500.0) {
  const points = [];
  const numSides = 32;
  const latFactor = 111320;
  const lonFactor = 111320 * Math.cos((centerLat * Math.PI) / 180);

  for (let i = 0; i <= numSides; i++) {
    const angle = (i * 2 * Math.PI) / numSides;
    const dx = radiusM * Math.cos(angle);
    const dy = radiusM * Math.sin(angle);
    points.push([
      Number((centerLon + dx / lonFactor).toFixed(6)),
      Number((centerLat + dy / latFactor).toFixed(6)),
    ]);
  }
  return points;
}

export const MOCK_KEPLER_DATASETS = {
  stores: {
    type: "FeatureCollection",
    features: MOCK_STORES.map((s) => ({
      type: "Feature",
      id: `pt_${s.store_id}`,
      geometry: {
        type: "Point",
        coordinates: [s.longitude, s.latitude],
      },
      properties: {
        store_id: s.store_id,
        store_name: s.store_name,
        color: s.color,
        catchment_radius_m: s.catchment_radius_m,
        location_type: s.location_type,
        data_provenance: s.data_provenance,
      },
    })),
  },

  catchments: {
    type: "FeatureCollection",
    features: MOCK_STORES.map((s) => ({
      type: "Feature",
      id: `catchment_${s.store_id}`,
      geometry: {
        type: "Polygon",
        coordinates: [get32GonCoordinates(s.longitude, s.latitude, 500.0)],
      },
      properties: {
        store_id: s.store_id,
        store_name: s.store_name,
        color: s.color,
        polygon_type: "regular_32_gon",
        catchment_radius_m: 500.0,
        theoretical_area_m2: 780361.29,
      },
    })),
  },

  overlap_lens: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: "lens_STORE_A_STORE_B",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [77.6345, 12.9770],
              [77.6352, 12.9792],
              [77.6368, 12.9792],
              [77.6375, 12.9770],
              [77.6368, 12.9748],
              [77.6352, 12.9748],
              [77.6345, 12.9770],
            ],
          ],
        },
        properties: {
          pair_id: "STORE_A - STORE_B",
          store_id_a: "STORE_A",
          store_id_b: "STORE_B",
          lens_intersection_area_m2: 29518.22,
          geometric_overlap_ratio: 0.0193,
          device_jaccard_index: 0.2218,
          device_overlap_coefficient: 0.3630,
          shared_unique_devices: 53,
          total_shared_lens_pings: 95,
        },
      },
    ],
  },

  transitions: {
    type: "FeatureCollection",
    features: MOCK_TRANSITIONS.map((t) => {
      const orig = MOCK_STORES.find((s) => s.store_id === t.origin_store_id);
      const dest = MOCK_STORES.find((s) => s.store_id === t.destination_store_id);
      return {
        type: "Feature",
        id: `trans_${t.origin_store_id}_${t.destination_store_id}`,
        geometry: {
          type: "LineString",
          coordinates: [
            [orig.longitude, orig.latitude],
            [dest.longitude, dest.latitude],
          ],
        },
        properties: {
          ...t,
        },
      };
    }),
  },

  mobility_observations: {
    type: "FeatureCollection",
    features: MOCK_STORES.map((s) => ({
      type: "Feature",
      id: `agg_${s.store_id}`,
      geometry: {
        type: "Point",
        coordinates: [s.longitude, s.latitude],
      },
      properties: {
        store_id: s.store_id,
        store_name: s.store_name,
        distinct_devices_store: s.store_id === "STORE_A" || s.store_id === "STORE_B" ? 146 : s.store_id === "STORE_C" ? 127 : 105,
        total_pings_store: s.store_id === "STORE_A" ? 1190 : s.store_id === "STORE_B" ? 1118 : s.store_id === "STORE_C" ? 930 : 813,
      },
    })),
  },
};
