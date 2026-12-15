/**
 * Pure map-data, Kepler.gl configuration, filter, and responsive sizing helpers.
 */

export const GEOPULSE_MAP_ID = 'geopulse_map';

// Built-in Kepler.gl v3.2.6 Carto DarkMatter vector style (no Mapbox token required)
export const GEOPULSE_BASEMAP_STYLE_ID = 'dark-matter';
export const GEOPULSE_BASEMAP_FALLBACK_ID = 'no_map';

export const GEOPULSE_DATASET_META = {
  stores: { id: 'candidate_stores', label: 'Candidate Retail Stores' },
  catchments: { id: 'store_catchments', label: '500m Catchments (32-gons)' },
  overlap_lens: { id: 'overlap_lens', label: 'Physical Overlap Lenses' },
  transitions: { id: 'directed_transitions', label: 'Directed Cross-Catchment Transitions' },
  mobility_observations: { id: 'mobility_observations', label: 'Aggregated Mobility Footfall' },
};

export const GEOPULSE_LAYER_IDS = {
  stores: 'stores_layer',
  catchments: 'catchments_layer',
  overlap_lens: 'overlap_lens_layer',
  transitions: 'transitions_layer',
  mobility_observations: 'mobility_layer',
};

export const GEOPULSE_FILTER_TO_LAYER_ID = {
  catchments: GEOPULSE_LAYER_IDS.catchments,
  transitions: GEOPULSE_LAYER_IDS.transitions,
  overlapLens: GEOPULSE_LAYER_IDS.overlap_lens,
};

export const GEOPULSE_H3_DATASET_META = {
  id: 'h3_hourly_activity',
  label: 'GeoPulse — Hourly H3 Mobility Hexagons',
};

export const GEOPULSE_H3_LAYER_ID = 'h3_3d_layer';

export function getH3ElevationScale(h3Resolution) {
  return Number(h3Resolution) === 10 ? 18 : 26;
}

const DEFAULT_LAYER_VISIBILITY = {
  catchments: true,
  transitions: true,
  overlapLens: true,
  h3Hexagons: true,
};

// Directional SVG label offsets calibrated around Bengaluru Indiranagar corridor pins
// so adjacent markers (notably STORE_B & STORE_D), lens area tags, and transition arcs stay separated.
export const STORE_SVG_LABEL_LAYOUT = {
  STORE_A: { dx: -18, dy: -36, position: 'above' },
  STORE_B: { dx: 0, dy: 30, position: 'below' },
  STORE_C: { dx: 14, dy: -36, position: 'above' },
  STORE_D: { dx: 0, dy: -40, position: 'above' },
};

const DEFAULT_SVG_LABEL_LAYOUT = { dx: 0, dy: -32, position: 'above' };

/**
 * Resolve non-overlapping SVG label offset metadata for a store pin.
 */
export function getStoreLabelPlacement(storeId) {
  return STORE_SVG_LABEL_LAYOUT[storeId] || DEFAULT_SVG_LABEL_LAYOUT;
}

/**
 * Format permanent store badge text cleanly from available store metadata without
 * inventing synthetic fields.
 */
export function getStoreLabelDisplay(store) {
  if (!store) {
    return { storeId: '', storeName: '' };
  }
  return {
    storeId: store.store_id || '',
    storeName: store.store_name || store.store_id || '',
  };
}

/**
 * Extract structured store hover tooltip details strictly from real store and
 * cannibalization / mobility attributes (missing fields remain null).
 */
export function getStoreTooltipDetails(store, cannibalizationRow = null) {
  if (!store) {
    return null;
  }
  const merged = { ...store, ...(cannibalizationRow || {}) };
  const radiusRaw = merged.catchment_radius_m;
  const visitorRaw = merged.distinct_devices_store;
  const exclusiveRaw = merged.exclusive_devices_store;
  const multiVisitorRaw = merged.multi_store_devices_store;
  const multiPctRaw = merged.store_multi_visit_percentage;
  const pingsRaw = merged.total_pings ?? merged.total_pings_store;

  return {
    storeId: merged.store_id || '',
    storeName: merged.store_name || merged.store_id || '',
    color: merged.color || '#2563eb',
    catchmentRadiusM: Number.isFinite(Number(radiusRaw)) ? Number(radiusRaw) : null,
    locationType: merged.location_type || null,
    visitorCount: Number.isFinite(Number(visitorRaw)) ? Number(visitorRaw) : null,
    exclusiveDevices: Number.isFinite(Number(exclusiveRaw)) ? Number(exclusiveRaw) : null,
    multiStoreVisitors: Number.isFinite(Number(multiVisitorRaw)) ? Number(multiVisitorRaw) : null,
    multiVisitPct: Number.isFinite(Number(multiPctRaw)) ? Number(multiPctRaw) : null,
    totalPings: Number.isFinite(Number(pingsRaw)) ? Number(pingsRaw) : null,
    latitude: Number.isFinite(Number(merged.latitude)) ? Number(merged.latitude) : null,
    longitude: Number.isFinite(Number(merged.longitude)) ? Number(merged.longitude) : null,
  };
}

/**
 * Clone GeoJSON datasets non-destructively and attach real visitor / ping counts
 * (from cannibalizationData or mobility_observations) to candidate_stores features
 * for Kepler.gl hover tooltips without mutating source fixtures or inventing numbers.
 */
export function enrichKeplerStoreFeatures(
  keplerDatasets,
  cannibalizationData = null,
  selectedStore = null
) {
  if (!keplerDatasets) {
    return null;
  }
  const storeFeatures = keplerDatasets.stores?.features;
  if (!Array.isArray(storeFeatures)) {
    return keplerDatasets;
  }

  const cannibByStore = {};
  if (Array.isArray(cannibalizationData)) {
    for (const row of cannibalizationData) {
      if (row?.store_id) {
        cannibByStore[row.store_id] = row;
      }
    }
  }

  const mobilityByStore = {};
  for (const feat of keplerDatasets.mobility_observations?.features ?? []) {
    const sid = feat?.properties?.store_id;
    if (sid) {
      mobilityByStore[sid] = feat.properties;
    }
  }

  return {
    ...keplerDatasets,
    stores: {
      type: keplerDatasets.stores?.type || 'FeatureCollection',
      features: storeFeatures.map((feat) => {
        const props = feat?.properties ?? {};
        const sid = props.store_id;
        const cRow = sid ? cannibByStore[sid] : null;
        const mRow = sid ? mobilityByStore[sid] : null;
        const visitorCount = cRow?.distinct_devices_store ?? mRow?.distinct_devices_store ?? null;
        const totalPings = cRow?.total_pings ?? mRow?.total_pings_store ?? null;
        const focusStatus = !selectedStore
          ? 'all'
          : sid === selectedStore
            ? 'focused'
            : 'context';

        const enrichedProps = {
          ...props,
          focus_status: focusStatus,
          ...(visitorCount != null ? { distinct_devices_store: visitorCount } : {}),
          ...(totalPings != null ? { total_pings_store: totalPings } : {}),
        };

        return {
          ...feat,
          properties: enrichedProps,
        };
      }),
    },
  };
}

/**
 * Resolve origin and destination store names from canonical REST fields
 * (`origin_store_name`, `destination_store_name`) with explicit fallback for
 * legacy alias fields (`origin_name`, `destination_name`) or store IDs.
 */
export function getTransitionStoreNames(transition) {
  if (!transition) {
    return { originStoreName: '', destinationStoreName: '' };
  }
  return {
    originStoreName:
      transition.origin_store_name ??
      transition.origin_name ??
      transition.origin_store_id ??
      '',
    destinationStoreName:
      transition.destination_store_name ??
      transition.destination_name ??
      transition.destination_store_id ??
      '',
  };
}

/**
 * Extract valid physical overlap lens GeoJSON features, optionally filtered by
 * selected store ID. Supports canonical (`store_a`, `store_b`) properties and
 * explicit fallback (`store_id_a`, `store_id_b`).
 */
export function getVisibleOverlapLenses(keplerDatasets, selectedStore = null) {
  const features = keplerDatasets?.overlap_lens?.features ?? [];
  return features.filter((feature) => {
    const props = feature?.properties ?? {};
    const area = props.lens_intersection_area_m2 ?? 0;
    const ring = feature?.geometry?.coordinates?.[0];
    if (area <= 0 || !Array.isArray(ring) || ring.length < 3) {
      return false;
    }
    if (!selectedStore) {
      return true;
    }
    const storeA = props.store_a ?? props.store_id_a;
    const storeB = props.store_b ?? props.store_id_b;
    return storeA === selectedStore || storeB === selectedStore;
  });
}

/**
 * Filter all 5 backend GeoJSON layers cleanly by selected store ID while preserving
 * feature IDs, properties, and FeatureCollection structure. When selectedStore is
 * null/falsy, returns all original features intact.
 */
export function filterKeplerDatasetsByStore(
  keplerDatasets,
  selectedStore = null,
  options = {}
) {
  if (!keplerDatasets) {
    return null;
  }
  if (!selectedStore) {
    return keplerDatasets;
  }

  const preserveStoreContext = Boolean(options?.preserveStoreContext);
  const filterFeatures = (fc, predicate) => ({
    type: fc?.type || 'FeatureCollection',
    features: (fc?.features ?? []).filter(predicate),
  });

  return {
    stores: preserveStoreContext
      ? {
          type: keplerDatasets.stores?.type || 'FeatureCollection',
          features: keplerDatasets.stores?.features ?? [],
        }
      : filterFeatures(
          keplerDatasets.stores,
          (f) => f?.properties?.store_id === selectedStore
        ),
    catchments: filterFeatures(
      keplerDatasets.catchments,
      (f) => f?.properties?.store_id === selectedStore
    ),
    overlap_lens: filterFeatures(keplerDatasets.overlap_lens, (f) => {
      const storeA = f?.properties?.store_a ?? f?.properties?.store_id_a;
      const storeB = f?.properties?.store_b ?? f?.properties?.store_id_b;
      return storeA === selectedStore || storeB === selectedStore;
    }),
    transitions: filterFeatures(keplerDatasets.transitions, (f) => {
      const orig = f?.properties?.origin_store_id ?? f?.properties?.origin_id;
      const dest = f?.properties?.destination_store_id ?? f?.properties?.destination_id;
      return orig === selectedStore || dest === selectedStore;
    }),
    mobility_observations: filterFeatures(
      keplerDatasets.mobility_observations,
      (f) => f?.properties?.store_id === selectedStore
    ),
  };
}

/**
 * Build a Kepler.gl tabular H3 dataset entry using processRowObject while keeping
 * schema fields intact even when the selected hour slice has zero observations.
 */
export function buildH3DatasetEntry(h3Rows, processRowObjectFn, templateRow = null) {
  if (typeof processRowObjectFn !== 'function') {
    return null;
  }
  const safeRows = Array.isArray(h3Rows) ? h3Rows : [];
  let data;
  if (safeRows.length > 0) {
    data = processRowObjectFn(safeRows);
  } else if (templateRow) {
    const schemaTemplate = processRowObjectFn([templateRow]);
    data = { fields: schemaTemplate?.fields ?? [], rows: [] };
  } else {
    data = { fields: [], rows: [] };
  }
  return {
    key: 'h3_hourly_activity',
    info: {
      id: GEOPULSE_H3_DATASET_META.id,
      label: GEOPULSE_H3_DATASET_META.label,
    },
    data,
  };
}

/**
 * Build processed Kepler.gl dataset entries for all 5 layers, preserving field
 * definitions even when a store filter yields 0 features, and optionally
 * appending the H3 hourly activity table when H3 options are provided.
 */
export function buildKeplerDatasetEntries(
  keplerDatasets,
  selectedStore,
  processGeojsonFn,
  options = {}
) {
  if (!keplerDatasets || typeof processGeojsonFn !== 'function') {
    return [];
  }
  const filtered = filterKeplerDatasetsByStore(
    keplerDatasets,
    selectedStore,
    options
  );
  const layerOrder = [
    'stores',
    'catchments',
    'overlap_lens',
    'transitions',
    'mobility_observations',
  ];

  const entries = layerOrder
    .filter((key) => keplerDatasets[key]?.features?.length)
    .map((key) => {
      const baseFc = keplerDatasets[key];
      const targetFc = filtered[key];
      let processedData;
      if (targetFc?.features?.length) {
        processedData = processGeojsonFn(targetFc);
      } else {
        const schemaTemplate = processGeojsonFn(baseFc);
        processedData = { fields: schemaTemplate?.fields ?? [], rows: [] };
      }
      return {
        key,
        info: {
          id: GEOPULSE_DATASET_META[key].id,
          label: GEOPULSE_DATASET_META[key].label,
        },
        data: processedData,
      };
    });

  if (options.h3Rows !== undefined && typeof options.processRowObject === 'function') {
    const h3Entry = buildH3DatasetEntry(
      options.h3Rows,
      options.processRowObject,
      options.h3TemplateRow || null
    );
    if (h3Entry) {
      entries.push(h3Entry);
    }
  }

  return entries;
}

/**
 * Describe current Kepler basemap loading / fallback status honestly for the toolbar.
 */
export function getBasemapDisplayStatus(mapStyle) {
  if (!mapStyle) {
    return { mode: 'initializing', label: 'Basemap: Initializing...' };
  }
  if (mapStyle.styleType === GEOPULSE_BASEMAP_FALLBACK_ID) {
    return { mode: 'fallback', label: 'Basemap: Offline Fallback (no_map)' };
  }
  if (mapStyle.styleType === GEOPULSE_BASEMAP_STYLE_ID) {
    if (mapStyle.isLoading?.[GEOPULSE_BASEMAP_STYLE_ID]) {
      return { mode: 'loading', label: 'Basemap: Loading Carto DarkMatter...' };
    }
    if (mapStyle.bottomMapStyle) {
      return { mode: 'carto', label: 'Basemap: Carto DarkMatter (No Token)' };
    }
    return { mode: 'carto-pending', label: 'Basemap: Carto DarkMatter (Style Pending)' };
  }
  return { mode: 'custom', label: `Basemap: ${mapStyle.styleType}` };
}

/**
 * Build canonical Kepler.gl v1 configuration with token-free Carto DarkMatter basemap
 * and explicit layers for all 5 GeoPulse datasets.
 */
export function buildKeplerMapConfig({
  layerVisibility = DEFAULT_LAYER_VISIBILITY,
  styleType = GEOPULSE_BASEMAP_STYLE_ID,
  latitude = 12.979,
  longitude = 77.640,
  zoom = 13.4,
  includeVisitorTooltip = true,
  includeH3Layer = false,
  h3Resolution = 9,
  pitch = null,
  bearing = null,
} = {}) {
  const vis = { ...DEFAULT_LAYER_VISIBILITY, ...layerVisibility };

  const storeTooltipFields = [
    { name: 'store_name', format: null },
    { name: 'store_id', format: null },
    ...(includeVisitorTooltip
      ? [
          { name: 'distinct_devices_store', format: null },
          { name: 'total_pings_store', format: null },
        ]
      : []),
    { name: 'catchment_radius_m', format: null },
    { name: 'location_type', format: null },
  ];

  const h3TooltipFields = [
    { name: 'hex_id', format: null },
    { name: 'hour_label_ist', format: null },
    { name: 'total_pings', format: null },
    { name: 'distinct_devices', format: null },
    { name: 'movement_summary', format: null },
  ];

  const resolvedPitch = pitch !== null && pitch !== undefined ? pitch : includeH3Layer ? 45 : 15;
  const resolvedBearing = bearing !== null && bearing !== undefined ? bearing : includeH3Layer ? 12 : 0;

  const layerOrder = [
    GEOPULSE_LAYER_IDS.stores,
    GEOPULSE_LAYER_IDS.transitions,
    ...(includeH3Layer ? [GEOPULSE_H3_LAYER_ID] : []),
    GEOPULSE_LAYER_IDS.overlap_lens,
    GEOPULSE_LAYER_IDS.mobility_observations,
    GEOPULSE_LAYER_IDS.catchments,
  ];

  return {
    version: 'v1',
    config: {
      visState: {
        filters: [],
        layerOrder,
        interactionConfig: {
          tooltip: {
            enabled: true,
            fieldsToShow: {
              [GEOPULSE_DATASET_META.stores.id]: storeTooltipFields,
              [GEOPULSE_DATASET_META.catchments.id]: [
                { name: 'store_name', format: null },
                { name: 'store_id', format: null },
                { name: 'catchment_radius_m', format: null },
              ],
              [GEOPULSE_DATASET_META.overlap_lens.id]: [
                { name: 'pair_id', format: null },
                { name: 'lens_intersection_area_m2', format: null },
                { name: 'geometric_overlap_ratio', format: null },
                { name: 'shared_unique_devices', format: null },
              ],
              [GEOPULSE_DATASET_META.transitions.id]: [
                { name: 'origin_store_name', format: null },
                { name: 'destination_store_name', format: null },
                { name: 'total_transitions', format: null },
                { name: 'pctr_60m', format: null },
              ],
              [GEOPULSE_DATASET_META.mobility_observations.id]: [
                { name: 'store_name', format: null },
                { name: 'store_id', format: null },
                { name: 'distinct_devices_store', format: null },
              ],
              ...(includeH3Layer
                ? {
                    [GEOPULSE_H3_DATASET_META.id]: h3TooltipFields,
                  }
                : {}),
            },
          },
          coordinate: {
            enabled: false,
          },
        },
        // Store markers + permanent text labels stay first in layerOrder (topmost in deck.gl)
        layers: [
          {
            id: GEOPULSE_LAYER_IDS.stores,
            type: 'point',
            config: {
              dataId: GEOPULSE_DATASET_META.stores.id,
              label: GEOPULSE_DATASET_META.stores.label,
              color: [20, 184, 166],
              columnMode: 'geojson',
              columns: { geojson: '_geojson' },
              isVisible: true,
              visConfig: {
                radius: 18,
                fixedRadius: false,
                opacity: 1.0,
                outline: true,
                thickness: 2,
                strokeColor: [248, 250, 252],
                colorRange: {
                  name: 'GeoPulse Store Palette',
                  type: 'qualitative',
                  category: 'Custom',
                  colors: ['#2563EB', '#DC2626', '#16A34A', '#D97706'],
                  colorMap: {
                    STORE_A: '#2563EB',
                    STORE_B: '#DC2626',
                    STORE_C: '#16A34A',
                    STORE_D: '#D97706',
                  },
                },
                filled: true,
                allowHover: true,
              },
              textLabel: [
                {
                  field: { name: 'store_id', type: 'string' },
                  color: [248, 250, 252],
                  size: 16,
                  offset: [0, -12],
                  anchor: 'middle',
                  alignment: 'top',
                  outlineWidth: 0,
                  outlineColor: [6, 11, 20, 255],
                  background: true,
                  backgroundColor: [6, 11, 20, 245],
                },
                {
                  field: { name: 'store_name', type: 'string' },
                  color: [248, 250, 252],
                  size: 13,
                  offset: [12, 0],
                  anchor: 'start',
                  alignment: 'center',
                  outlineWidth: 0,
                  outlineColor: [6, 11, 20, 255],
                  background: true,
                  backgroundColor: [6, 11, 20, 245],
                },
              ],
            },
            visualChannels: {
              colorField: { name: 'store_id', type: 'string' },
              colorScale: 'ordinal',
            },
          },
          {
            id: GEOPULSE_LAYER_IDS.transitions,
            type: 'geojson',
            config: {
              dataId: GEOPULSE_DATASET_META.transitions.id,
              label: GEOPULSE_DATASET_META.transitions.label,
              color: [245, 158, 11],
              columns: { geojson: '_geojson' },
              isVisible: Boolean(vis.transitions),
              visConfig: {
                opacity: 0.90,
                strokeOpacity: 0.92,
                thickness: 2.5,
                strokeColor: [251, 191, 36],
                filled: false,
                stroked: true,
              },
            },
          },
          ...(includeH3Layer
            ? [
                {
                  id: GEOPULSE_H3_LAYER_ID,
                  type: 'hexagonId',
                  config: {
                    dataId: GEOPULSE_H3_DATASET_META.id,
                    label: GEOPULSE_H3_DATASET_META.label,
                    columns: { hex_id: 'hex_id' },
                    isVisible: Boolean(vis.h3Hexagons),
                    visConfig: {
                      opacity: 0.26,
                      colorRange: {
                        name: 'GeoPulse Sequential Teal-Amber',
                        type: 'sequential',
                        category: 'Uber',
                        colors: ['#0F766E', '#14B8A6', '#22D3EE', '#FACC15', '#F97316', '#EF4444'],
                      },
                      coverage: 0.94,
                      enable3d: true,
                      sizeRange: [0, 4],
                      coverageRange: [0, 1],
                      elevationScale: getH3ElevationScale(h3Resolution),
                      filled: true,
                      outline: true,
                      strokeOpacity: 0.55,
                      thickness: 1,
                      strokeColor: [15, 23, 42],
                    },
                  },
                  visualChannels: {
                    colorField: { name: 'total_pings', type: 'integer' },
                    colorScale: 'quantize',
                    sizeField: { name: 'total_pings', type: 'integer' },
                    sizeScale: 'linear',
                  },
                },
              ]
            : []),
          {
            id: GEOPULSE_LAYER_IDS.overlap_lens,
            type: 'geojson',
            config: {
              dataId: GEOPULSE_DATASET_META.overlap_lens.id,
              label: GEOPULSE_DATASET_META.overlap_lens.label,
              color: [217, 70, 239],
              columns: { geojson: '_geojson' },
              isVisible: Boolean(vis.overlapLens),
              visConfig: {
                opacity: 0.66,
                strokeOpacity: 1.0,
                thickness: 3.5,
                strokeColor: [240, 171, 252],
                filled: true,
                stroked: true,
              },
            },
          },
          {
            id: GEOPULSE_LAYER_IDS.mobility_observations,
            type: 'geojson',
            config: {
              dataId: GEOPULSE_DATASET_META.mobility_observations.id,
              label: GEOPULSE_DATASET_META.mobility_observations.label,
              color: [168, 85, 247],
              columns: { geojson: '_geojson' },
              isVisible: includeH3Layer ? !vis.h3Hexagons : true,
              visConfig: {
                radius: 18,
                opacity: 0.45,
                strokeOpacity: 0.9,
                thickness: 2,
                strokeColor: [192, 132, 252],
                filled: true,
                stroked: true,
              },
            },
          },
          {
            id: GEOPULSE_LAYER_IDS.catchments,
            type: 'geojson',
            config: {
              dataId: GEOPULSE_DATASET_META.catchments.id,
              label: GEOPULSE_DATASET_META.catchments.label,
              color: [56, 189, 248],
              columns: { geojson: '_geojson' },
              isVisible: Boolean(vis.catchments),
              visConfig: {
                opacity: 0.04,
                strokeOpacity: 0.82,
                thickness: 2,
                strokeColor: [56, 189, 248],
                filled: false,
                stroked: true,
              },
            },
          },
        ],
      },
      mapState: {
        bearing: resolvedBearing,
        dragRotate: includeH3Layer,
        latitude,
        longitude,
        pitch: resolvedPitch,
        zoom,
        isSplit: false,
      },
      mapStyle: {
        styleType,
        topLayerGroups: {},
        visibleLayerGroups: {
          label: true,
          road: true,
          border: false,
          building: true,
          water: true,
          land: true,
          '3d building': false,
        },
      },
    },
  };
}

/**
 * Compute minimal Kepler.gl layer visibility updates from FilterBar toggles.
 */
export function getLayerVisibilityUpdates(visLayers, layerVisibility) {
  if (!Array.isArray(visLayers) || !layerVisibility) {
    return [];
  }
  const filterMap = {
    ...GEOPULSE_FILTER_TO_LAYER_ID,
    h3Hexagons: GEOPULSE_H3_LAYER_ID,
  };
  const updates = [];
  for (const [filterKey, layerId] of Object.entries(filterMap)) {
    if (!(filterKey in layerVisibility)) {
      continue;
    }
    const desired = Boolean(layerVisibility[filterKey]);
    const layer = visLayers.find((l) => l.id === layerId);
    if (layer && Boolean(layer.config?.isVisible) !== desired) {
      updates.push({ layer, isVisible: desired });
    }
  }
  return updates;
}

/**
 * Compute targeted visConfig update when switching between H3 resolutions 9 and 10
 * without reinitializing the map or resetting GeoJSON store layers.
 */
export function getH3LayerResolutionUpdate(visLayers, h3Resolution) {
  if (!Array.isArray(visLayers) || h3Resolution === null || h3Resolution === undefined) {
    return null;
  }
  const layer = visLayers.find((l) => l.id === GEOPULSE_H3_LAYER_ID);
  if (!layer) {
    return null;
  }
  const desiredScale = getH3ElevationScale(h3Resolution);
  if (layer.config?.visConfig?.elevationScale === desiredScale) {
    return null;
  }
  return {
    layer,
    visConfigChange: { elevationScale: desiredScale },
  };
}

/**
 * Compute responsive map dimensions from a container bounding rect, clamping minimums
 * to prevent zero-size initialization and suppressing < 2px jitter to avoid resize loops.
 */
export function computeResponsiveMapSize(
  rect,
  previousSize = { width: 960, height: 540 }
) {
  const prevWidth = previousSize?.width || 960;
  const prevHeight = previousSize?.height || 540;
  if (!rect || typeof rect.width !== 'number' || rect.width <= 0) {
    return { width: prevWidth, height: prevHeight };
  }

  const nextWidth = Math.max(320, Math.round(rect.width));
  const rawHeight =
    typeof rect.height === 'number' && rect.height >= 400
      ? Math.round(rect.height)
      : Math.max(420, Math.min(620, Math.round(nextWidth * 0.56)));

  if (
    Math.abs(nextWidth - prevWidth) < 2 &&
    Math.abs(rawHeight - prevHeight) < 2
  ) {
    return { width: prevWidth, height: prevHeight };
  }

  return { width: nextWidth, height: rawHeight };
}

/**
 * Position a compact floating hover card within the rendered map viewport,
 * offsetting away from the pointer and flipping at right/bottom edges.
 */
export function computeFloatingTooltipPosition(
  mousePos,
  canvasSize,
  cardSize = { width: 228, height: 112 }
) {
  const x = Number(mousePos?.x ?? 0);
  const y = Number(mousePos?.y ?? 0);
  const containerW = Math.max(260, Number(canvasSize?.width ?? 800));
  const containerH = Math.max(220, Number(canvasSize?.height ?? 520));
  const cardW = Number(cardSize?.width ?? 228);
  const cardH = Number(cardSize?.height ?? 112);
  const margin = 12;
  const offset = 14;

  const fitsRight = x + offset + cardW <= containerW - margin;
  const left = fitsRight
    ? x + offset
    : Math.max(margin, Math.min(x - offset - cardW, containerW - cardW - margin));

  const fitsBelow = y + offset + cardH <= containerH - margin;
  const top = fitsBelow
    ? y + offset
    : Math.max(margin, Math.min(y - offset - cardH, containerH - cardH - margin));

  return { left: Math.round(left), top: Math.round(top) };
}

function extractKeplerRecord(clicked, visDatasets) {
  const obj = clicked?.object;
  if (!obj && (clicked?.index == null || clicked.index < 0)) {
    return null;
  }

  const record = {};
  if (obj?.properties && typeof obj.properties === 'object') {
    Object.assign(record, obj.properties);
  }

  const dataId = clicked?.layer?.config?.dataId;
  const dataset = dataId ? visDatasets?.[dataId] : null;
  const rowIdx =
    typeof obj?._rowIndex === 'number'
      ? obj._rowIndex
      : typeof obj?.index === 'number'
        ? obj.index
        : typeof clicked?.index === 'number'
          ? clicked.index
          : null;

  if (dataset?.dataContainer && dataset?.fields && Number.isInteger(rowIdx) && rowIdx >= 0) {
    for (let i = 0; i < dataset.fields.length; i += 1) {
      const field = dataset.fields[i];
      if (!field?.name) continue;
      const val = dataset.dataContainer.valueAt(rowIdx, i);
      if (field.name === '_geojson' && val && typeof val === 'object' && val.properties) {
        Object.assign(record, val.properties);
      } else if (val !== undefined) {
        record[field.name] = val;
      }
    }
  } else if (obj && typeof obj === 'object' && !obj.properties) {
    for (const [k, v] of Object.entries(obj)) {
      if (k !== '_geojson' && typeof v !== 'function') {
        record[k] = v;
      }
    }
  }

  return Object.keys(record).length > 0 ? record : null;
}

/**
 * Normalize a clicked Kepler.gl PickInfo object into the shared GeoPulse
 * feature-inspector shape ({ type, id, data }).
 */
export function extractKeplerClickedDetails(
  clicked,
  visDatasets = null,
  { stores = [], cannibalizationData = [], h3Rows = [] } = {}
) {
  if (!clicked || !clicked.picked || !clicked.layer) {
    return null;
  }
  const dataId = clicked.layer.config?.dataId;
  const record = extractKeplerRecord(clicked, visDatasets);
  if (!record) {
    return null;
  }

  if (
    dataId === GEOPULSE_DATASET_META.stores.id ||
    dataId === GEOPULSE_DATASET_META.catchments.id ||
    dataId === GEOPULSE_DATASET_META.mobility_observations.id
  ) {
    const storeId = record.store_id;
    const storeObj = stores.find((s) => s.store_id === storeId) || record;
    const cRow = (cannibalizationData || []).find((c) => c.store_id === storeId) || null;
    return {
      type: 'store',
      id: storeId || storeObj.store_name || 'store',
      isStoreMarker: dataId === GEOPULSE_DATASET_META.stores.id,
      data: { ...storeObj, ...(cRow || {}), ...record },
    };
  }

  if (dataId === GEOPULSE_H3_DATASET_META.id) {
    const matchedRow = (h3Rows || []).find((r) => r.hex_id === record.hex_id) || {};
    return {
      type: 'h3',
      id: record.hex_id || matchedRow.hex_id || 'h3',
      data: { ...matchedRow, ...record },
    };
  }

  if (dataId === GEOPULSE_DATASET_META.transitions.id) {
    return {
      type: 'transition',
      id: `${record.origin_store_id || ''}_${record.destination_store_id || ''}`,
      data: record,
    };
  }

  if (dataId === GEOPULSE_DATASET_META.overlap_lens.id) {
    return {
      type: 'lens',
      id: record.pair_id || `${record.store_a || ''}_${record.store_b || ''}`,
      data: record,
    };
  }

  return null;
}
