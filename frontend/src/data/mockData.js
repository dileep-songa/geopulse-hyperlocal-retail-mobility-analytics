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
  observation_window_start_ist: "2026-11-16 08:00:07.600",
  observation_window_end_ist: "2026-11-17 06:52:00.701",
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
    shared_unique_devices: 56,
    union_unique_devices: 236,
    device_jaccard_index: 0.2373,
    overlap_coefficient: 0.3836,
    total_shared_lens_pings: 60,
    mean_hourly_shared_devices: 4.33,
    peak_hourly_shared_devices: 9,
    pctr_15m_a_to_b: 0.1438,
    pctr_30m_a_to_b: 0.1438,
    pctr_60m_a_to_b: 0.1575,
    pctr_15m_b_to_a: 0.1575,
    pctr_30m_b_to_a: 0.1575,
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
    shared_unique_devices: 17,
    union_unique_devices: 256,
    device_jaccard_index: 0.0664,
    overlap_coefficient: 0.1339,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 1.43,
    peak_hourly_shared_devices: 3,
    pctr_15m_a_to_b: 0.0411,
    pctr_30m_a_to_b: 0.0411,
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
    shared_unique_devices: 20,
    union_unique_devices: 231,
    device_jaccard_index: 0.0866,
    overlap_coefficient: 0.1905,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 1.56,
    peak_hourly_shared_devices: 3,
    pctr_15m_a_to_b: 0.0411,
    pctr_30m_a_to_b: 0.0479,
    pctr_60m_a_to_b: 0.0616,
    pctr_15m_b_to_a: 0.0952,
    pctr_30m_b_to_a: 0.0952,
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
    shared_unique_devices: 50,
    union_unique_devices: 223,
    device_jaccard_index: 0.2242,
    overlap_coefficient: 0.3937,
    total_shared_lens_pings: 16,
    mean_hourly_shared_devices: 4.30,
    peak_hourly_shared_devices: 7,
    pctr_15m_a_to_b: 0.1438,
    pctr_30m_a_to_b: 0.1507,
    pctr_60m_a_to_b: 0.1507,
    pctr_15m_b_to_a: 0.1496,
    pctr_30m_b_to_a: 0.1654,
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
    shared_unique_devices: 40,
    union_unique_devices: 211,
    device_jaccard_index: 0.1896,
    overlap_coefficient: 0.3810,
    total_shared_lens_pings: 19,
    mean_hourly_shared_devices: 3.18,
    peak_hourly_shared_devices: 6,
    pctr_15m_a_to_b: 0.1096,
    pctr_30m_a_to_b: 0.1164,
    pctr_60m_a_to_b: 0.1233,
    pctr_15m_b_to_a: 0.1714,
    pctr_30m_b_to_a: 0.1714,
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
    shared_unique_devices: 33,
    union_unique_devices: 199,
    device_jaccard_index: 0.1658,
    overlap_coefficient: 0.3143,
    total_shared_lens_pings: 0,
    mean_hourly_shared_devices: 3.00,
    peak_hourly_shared_devices: 5,
    pctr_15m_a_to_b: 0.0945,
    pctr_30m_a_to_b: 0.0945,
    pctr_60m_a_to_b: 0.1102,
    pctr_15m_b_to_a: 0.0952,
    pctr_30m_b_to_a: 0.1143,
    pctr_60m_b_to_a: 0.1429,
  },
];

export const MOCK_TRANSITIONS = [
  { origin_store_id: "STORE_A", destination_store_id: "STORE_B", origin_store_name: "GeoPulse Coffee A", destination_store_name: "GeoPulse Coffee B", total_origin_devices: 146, total_transitions: 23, unique_transitioning_devices_15m: 21, unique_transitioning_devices_30m: 21, unique_transitioning_devices_60m: 23, pctr_15m: 0.1438, pctr_30m: 0.1438, pctr_60m: 0.1575, median_transit_minutes: 0.82, mean_transit_speed_mps: 7.48 },
  { origin_store_id: "STORE_B", destination_store_id: "STORE_A", origin_store_name: "GeoPulse Coffee B", destination_store_name: "GeoPulse Coffee A", total_origin_devices: 146, total_transitions: 26, unique_transitioning_devices_15m: 23, unique_transitioning_devices_30m: 23, unique_transitioning_devices_60m: 26, pctr_15m: 0.1575, pctr_30m: 0.1575, pctr_60m: 0.1781, median_transit_minutes: 0.96, mean_transit_speed_mps: 5.96 },
  { origin_store_id: "STORE_B", destination_store_id: "STORE_C", origin_store_name: "GeoPulse Coffee B", destination_store_name: "GeoPulse Coffee C", total_origin_devices: 146, total_transitions: 22, unique_transitioning_devices_15m: 21, unique_transitioning_devices_30m: 22, unique_transitioning_devices_60m: 22, pctr_15m: 0.1438, pctr_30m: 0.1507, pctr_60m: 0.1507, median_transit_minutes: 0.85, mean_transit_speed_mps: 6.94 },
  { origin_store_id: "STORE_C", destination_store_id: "STORE_B", origin_store_name: "GeoPulse Coffee C", destination_store_name: "GeoPulse Coffee B", total_origin_devices: 127, total_transitions: 22, unique_transitioning_devices_15m: 19, unique_transitioning_devices_30m: 21, unique_transitioning_devices_60m: 22, pctr_15m: 0.1496, pctr_30m: 0.1654, pctr_60m: 0.1732, median_transit_minutes: 0.80, mean_transit_speed_mps: 5.94 },
  { origin_store_id: "STORE_B", destination_store_id: "STORE_D", origin_store_name: "GeoPulse Coffee B", destination_store_name: "GeoPulse Coffee D", total_origin_devices: 146, total_transitions: 18, unique_transitioning_devices_15m: 16, unique_transitioning_devices_30m: 17, unique_transitioning_devices_60m: 18, pctr_15m: 0.1096, pctr_30m: 0.1164, pctr_60m: 0.1233, median_transit_minutes: 0.95, mean_transit_speed_mps: 7.79 },
  { origin_store_id: "STORE_D", destination_store_id: "STORE_B", origin_store_name: "GeoPulse Coffee D", destination_store_name: "GeoPulse Coffee B", total_origin_devices: 105, total_transitions: 18, unique_transitioning_devices_15m: 18, unique_transitioning_devices_30m: 18, unique_transitioning_devices_60m: 18, pctr_15m: 0.1714, pctr_30m: 0.1714, pctr_60m: 0.1714, median_transit_minutes: 0.98, mean_transit_speed_mps: 5.89 },
  { origin_store_id: "STORE_C", destination_store_id: "STORE_D", origin_store_name: "GeoPulse Coffee C", destination_store_name: "GeoPulse Coffee D", total_origin_devices: 127, total_transitions: 14, unique_transitioning_devices_15m: 12, unique_transitioning_devices_30m: 12, unique_transitioning_devices_60m: 14, pctr_15m: 0.0945, pctr_30m: 0.0945, pctr_60m: 0.1102, median_transit_minutes: 1.56, mean_transit_speed_mps: 6.23 },
  { origin_store_id: "STORE_D", destination_store_id: "STORE_C", origin_store_name: "GeoPulse Coffee D", destination_store_name: "GeoPulse Coffee C", total_origin_devices: 105, total_transitions: 15, unique_transitioning_devices_15m: 10, unique_transitioning_devices_30m: 12, unique_transitioning_devices_60m: 15, pctr_15m: 0.0952, pctr_30m: 0.1143, pctr_60m: 0.1429, median_transit_minutes: 5.35, mean_transit_speed_mps: 4.60 },
  { origin_store_id: "STORE_A", destination_store_id: "STORE_C", origin_store_name: "GeoPulse Coffee A", destination_store_name: "GeoPulse Coffee C", total_origin_devices: 146, total_transitions: 8, unique_transitioning_devices_15m: 6, unique_transitioning_devices_30m: 6, unique_transitioning_devices_60m: 8, pctr_15m: 0.0411, pctr_30m: 0.0411, pctr_60m: 0.0548, median_transit_minutes: 4.79, mean_transit_speed_mps: 4.89 },
  { origin_store_id: "STORE_C", destination_store_id: "STORE_A", origin_store_name: "GeoPulse Coffee C", destination_store_name: "GeoPulse Coffee A", total_origin_devices: 127, total_transitions: 8, unique_transitioning_devices_15m: 5, unique_transitioning_devices_30m: 7, unique_transitioning_devices_60m: 8, pctr_15m: 0.0394, pctr_30m: 0.0551, pctr_60m: 0.0630, median_transit_minutes: 9.39, mean_transit_speed_mps: 4.60 },
  { origin_store_id: "STORE_A", destination_store_id: "STORE_D", origin_store_name: "GeoPulse Coffee A", destination_store_name: "GeoPulse Coffee D", total_origin_devices: 146, total_transitions: 9, unique_transitioning_devices_15m: 6, unique_transitioning_devices_30m: 7, unique_transitioning_devices_60m: 9, pctr_15m: 0.0411, pctr_30m: 0.0479, pctr_60m: 0.0616, median_transit_minutes: 1.88, mean_transit_speed_mps: 6.57 },
  { origin_store_id: "STORE_D", destination_store_id: "STORE_A", origin_store_name: "GeoPulse Coffee D", destination_store_name: "GeoPulse Coffee A", total_origin_devices: 105, total_transitions: 11, unique_transitioning_devices_15m: 10, unique_transitioning_devices_30m: 10, unique_transitioning_devices_60m: 11, pctr_15m: 0.0952, pctr_30m: 0.0952, pctr_60m: 0.1048, median_transit_minutes: 1.63, mean_transit_speed_mps: 8.30 },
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
        catchment_radius_m: s.catchment_radius_m,
        geometry_type: "regular_32_gon",
        color: s.color,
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
              [77.636526, 12.976835],
              [77.636273, 12.977685],
              [77.635856, 12.97847],
              [77.635491, 12.978916],
              [77.635395, 12.978047],
              [77.635474, 12.977165],
              [77.635727, 12.976315],
              [77.636144, 12.97553],
              [77.636509, 12.975084],
              [77.636605, 12.975953],
              [77.636526, 12.976835],
            ],
          ],
        },
        properties: {
          pair_id: "STORE_A - STORE_B",
          store_a: "STORE_A",
          store_b: "STORE_B",
          lens_intersection_area_m2: 29518.22,
          geometric_overlap_ratio: 0.0193,
          device_jaccard_index: 0.2373,
          device_overlap_coefficient: 0.3836,
          shared_unique_devices: 56,
          total_shared_lens_pings: 60,
          geometry_source: "EPSG:32643 Sutherland-Hodgman polygon clipping reprojected to WGS84",
        },
      },
      {
        type: "Feature",
        id: "lens_STORE_B_STORE_C",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [77.644604, 12.977968],
              [77.644526, 12.978835],
              [77.644273, 12.979685],
              [77.643856, 12.98047],
              [77.643396, 12.981032],
              [77.643474, 12.980165],
              [77.643727, 12.979315],
              [77.644144, 12.97853],
              [77.644604, 12.977968],
            ],
          ],
        },
        properties: {
          pair_id: "STORE_B - STORE_C",
          store_a: "STORE_B",
          store_b: "STORE_C",
          lens_intersection_area_m2: 16111.54,
          geometric_overlap_ratio: 0.0104,
          device_jaccard_index: 0.2242,
          device_overlap_coefficient: 0.3937,
          shared_unique_devices: 50,
          total_shared_lens_pings: 16,
          geometry_source: "EPSG:32643 Sutherland-Hodgman polygon clipping reprojected to WGS84",
        },
      },
      {
        type: "Feature",
        id: "lens_STORE_B_STORE_D",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [77.637952, 12.981483],
              [77.638852, 12.981561],
              [77.639718, 12.981809],
              [77.640519, 12.982219],
              [77.640796, 12.982437],
              [77.640048, 12.982517],
              [77.639148, 12.982439],
              [77.638282, 12.982191],
              [77.637481, 12.981781],
              [77.637204, 12.981563],
              [77.637952, 12.981483],
            ],
          ],
        },
        properties: {
          pair_id: "STORE_B - STORE_D",
          store_a: "STORE_B",
          store_b: "STORE_D",
          lens_intersection_area_m2: 23003.02,
          geometric_overlap_ratio: 0.015,
          device_jaccard_index: 0.1896,
          device_overlap_coefficient: 0.381,
          shared_unique_devices: 40,
          total_shared_lens_pings: 19,
          geometry_source: "EPSG:32643 Sutherland-Hodgman polygon clipping reprojected to WGS84",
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
          pair: `${t.origin_store_id} -> ${t.destination_store_id}`,
          origin_store_id: t.origin_store_id,
          destination_store_id: t.destination_store_id,
          origin_store_name: t.origin_store_name,
          destination_store_name: t.destination_store_name,
          total_transitions: t.total_transitions,
          pctr_60m: t.pctr_60m,
          median_transit_minutes: t.median_transit_minutes,
          mean_transit_speed_mps: t.mean_transit_speed_mps,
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
