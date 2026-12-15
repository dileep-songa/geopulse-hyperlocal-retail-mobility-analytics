/**
 * GeoPulse Kepler.gl Authentic Integration & Redux Test Suite.
 * Exercises the official Kepler.gl component, Redux reducer, middleware,
 * addDataToMap dataset ingestion, GeoJSON contracts, and store state.
 */

import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert';
import { createStore, combineReducers, applyMiddleware } from 'redux';
import { keplerGlReducer, enhanceReduxMiddleware } from '@kepler.gl/reducers';
import {
  registerEntry,
  addDataToMap,
  replaceDataInMap,
  layerConfigChange,
  loadMapStyleErr,
  wrapTo,
} from '@kepler.gl/actions';
import { processGeojson } from '@kepler.gl/processors';
import KeplerGl from '@kepler.gl/components';

import {
  MOCK_STORES,
  MOCK_KPIS,
  MOCK_STORE_CANNIBALIZATION,
  MOCK_PAIRWISE_OVERLAP,
  MOCK_TRANSITIONS,
  MOCK_KEPLER_DATASETS,
} from '../src/data/mockData.js';
import { createGeoPulseStore } from '../src/store.js';
import {
  GEOPULSE_MAP_ID,
  GEOPULSE_BASEMAP_STYLE_ID,
  GEOPULSE_BASEMAP_FALLBACK_ID,
  GEOPULSE_LAYER_IDS,
  GEOPULSE_H3_LAYER_ID,
  enrichKeplerStoreFeatures,
  buildKeplerDatasetEntries,
  buildKeplerMapConfig,
  getLayerVisibilityUpdates,
  computeResponsiveMapSize,
  getBasemapDisplayStatus,
  getTransitionStoreNames,
  getVisibleOverlapLenses,
  getStoreLabelPlacement,
  getStoreLabelDisplay,
  getStoreTooltipDetails,
  computeFloatingTooltipPosition,
  extractKeplerClickedDetails,
  GEOPULSE_H3_DATASET_META,
} from '../src/utils/mapHelpers.js';

test('1. Verify official Kepler.gl component is imported and exported as a valid React component', () => {
  assert.ok(KeplerGl, 'KeplerGl component must be defined');
  assert.ok(
    typeof KeplerGl === 'function' || typeof KeplerGl === 'object',
    'KeplerGl must be a valid React component'
  );
  // Verify it has displayName or constructor indicating authentic Kepler.gl
  const name = KeplerGl.displayName || KeplerGl.name || 'KeplerGl';
  assert.ok(name.includes('Kepler') || typeof KeplerGl === 'object');
});

test('2. Verify Redux store mounts official keplerGlReducer with enhanced tasks middleware', () => {
  const rootReducer = combineReducers({
    keplerGl: keplerGlReducer,
  });
  const middlewares = enhanceReduxMiddleware([]);
  const store = createStore(rootReducer, {}, applyMiddleware(...middlewares));

  const state = store.getState();
  assert.ok(state.keplerGl, 'keplerGl slice must exist on Redux root state');
  assert.strictEqual(typeof state.keplerGl, 'object');
  assert.deepStrictEqual(Object.keys(state.keplerGl), []);
});

test('3. Verify Kepler.gl instance registration and initial state tree in Redux', () => {
  const rootReducer = combineReducers({
    keplerGl: keplerGlReducer,
  });
  const middlewares = enhanceReduxMiddleware([]);
  const store = createStore(rootReducer, {}, applyMiddleware(...middlewares));

  store.dispatch(registerEntry({ id: 'geopulse_map' }));

  const state = store.getState();
  assert.ok(state.keplerGl.geopulse_map, 'Instance geopulse_map must be registered in keplerGl state');

  const mapInstance = state.keplerGl.geopulse_map;
  assert.ok(mapInstance.visState, 'visState slice must exist');
  assert.ok(mapInstance.mapState, 'mapState slice must exist');
  assert.ok(mapInstance.mapStyle, 'mapStyle slice must exist');
  assert.ok(mapInstance.uiState, 'uiState slice must exist');
  assert.strictEqual(typeof mapInstance.visState.datasets, 'object');
});

test('4. Verify all 5 GeoPulse datasets are ingested into Kepler.gl via addDataToMap and processGeojson', async () => {
  const rootReducer = combineReducers({
    keplerGl: keplerGlReducer,
  });
  const middlewares = enhanceReduxMiddleware([]);
  const store = createStore(rootReducer, {}, applyMiddleware(...middlewares));

  store.dispatch(registerEntry({ id: 'geopulse_map' }));

  const datasets = [
    {
      info: { id: 'candidate_stores', label: 'Candidate Retail Stores' },
      data: processGeojson(MOCK_KEPLER_DATASETS.stores),
    },
    {
      info: { id: 'store_catchments', label: '500m Catchment 32-gons' },
      data: processGeojson(MOCK_KEPLER_DATASETS.catchments),
    },
    {
      info: { id: 'overlap_lens', label: 'Catchment Overlap Lens' },
      data: processGeojson(MOCK_KEPLER_DATASETS.overlap_lens),
    },
    {
      info: { id: 'directed_transitions', label: 'Directed Transitions' },
      data: processGeojson(MOCK_KEPLER_DATASETS.transitions),
    },
    {
      info: { id: 'mobility_observations', label: 'Aggregated Mobility Footfall' },
      data: processGeojson(MOCK_KEPLER_DATASETS.mobility_observations),
    },
  ];

  // Dispatch official addDataToMap action wrapped to instance geopulse_map
  // Kepler.gl's taskMiddleware handles dataset processing asynchronously
  const dispatchPromise = store.dispatch(
    wrapTo(
      'geopulse_map',
      addDataToMap({
        datasets,
        options: { centerMap: true },
        config: {
          mapState: {
            latitude: 12.978,
            longitude: 77.640,
            zoom: 13.2,
          },
        },
      })
    )
  );

  if (dispatchPromise && typeof dispatchPromise.then === 'function') {
    await dispatchPromise;
  }
  await new Promise(resolve => setTimeout(resolve, 50));

  const mapInstance = store.getState().keplerGl.geopulse_map;
  const loadedDatasetIds = Object.keys(mapInstance.visState.datasets);

  assert.ok(loadedDatasetIds.includes('candidate_stores'), 'candidate_stores dataset must be in visState');
  assert.ok(loadedDatasetIds.includes('store_catchments'), 'store_catchments dataset must be in visState');
  assert.ok(loadedDatasetIds.includes('overlap_lens'), 'overlap_lens dataset must be in visState');
  assert.ok(loadedDatasetIds.includes('directed_transitions'), 'directed_transitions dataset must be in visState');
  assert.ok(loadedDatasetIds.includes('mobility_observations'), 'mobility_observations dataset must be in visState');

  // Verify map viewport center configuration applied to mapState
  assert.ok(
    Math.abs(mapInstance.mapState.latitude - 12.98) < 0.05,
    `Map latitude ${mapInstance.mapState.latitude} should center around 12.98`
  );
  assert.ok(
    Math.abs(mapInstance.mapState.longitude - 77.64) < 0.05,
    `Map longitude ${mapInstance.mapState.longitude} should center around 77.64`
  );
  assert.ok(mapInstance.mapState.zoom > 0, 'Map zoom should be positive');
});

test('5. Verify GeoPulse map datasets contain valid geometries and coordinates within Bengaluru bounds', () => {
  // 1. Candidate stores: 4 valid Points with aligned canonical properties
  assert.strictEqual(MOCK_KEPLER_DATASETS.stores.features.length, 4);
  for (const f of MOCK_KEPLER_DATASETS.stores.features) {
    assert.strictEqual(f.geometry.type, 'Point');
    assert.ok(f.id.startsWith('pt_'));
    const [lon, lat] = f.geometry.coordinates;
    assert.ok(lon >= 77.62 && lon <= 77.66, `Longitude ${lon} must be within study area`);
    assert.ok(lat >= 12.96 && lat <= 12.99, `Latitude ${lat} must be within study area`);
    assert.deepStrictEqual(Object.keys(f.properties).sort(), [
      'catchment_radius_m',
      'color',
      'data_provenance',
      'location_type',
      'store_id',
      'store_name',
    ]);
  }

  // 2. Catchments: 4 regular 32-gons (closed rings of 33 points) with aligned properties
  assert.strictEqual(MOCK_KEPLER_DATASETS.catchments.features.length, 4);
  for (const f of MOCK_KEPLER_DATASETS.catchments.features) {
    assert.strictEqual(f.geometry.type, 'Polygon');
    assert.ok(f.id.startsWith('catchment_'));
    const ring = f.geometry.coordinates[0];
    assert.strictEqual(ring.length, 33, '32-gon must have 33 coordinates (closed ring)');
    assert.deepStrictEqual(ring[0], ring[32], 'First and last points of closed polygon must match');
    assert.deepStrictEqual(Object.keys(f.properties).sort(), [
      'catchment_radius_m',
      'color',
      'geometry_type',
      'store_id',
      'store_name',
    ]);
  }

  // 3. Overlap lenses: all three physical intersecting catchment pairs present
  assert.strictEqual(MOCK_KEPLER_DATASETS.overlap_lens.features.length, 3);
  const expectedLenses = {
    lens_STORE_A_STORE_B: {
      store_a: 'STORE_A',
      store_b: 'STORE_B',
      area: 29518.22,
      gor: 0.0193,
      shared: 56,
      pings: 60,
    },
    lens_STORE_B_STORE_C: {
      store_a: 'STORE_B',
      store_b: 'STORE_C',
      area: 16111.54,
      gor: 0.0104,
      shared: 50,
      pings: 16,
    },
    lens_STORE_B_STORE_D: {
      store_a: 'STORE_B',
      store_b: 'STORE_D',
      area: 23003.02,
      gor: 0.015,
      shared: 40,
      pings: 19,
    },
  };
  for (const lens of MOCK_KEPLER_DATASETS.overlap_lens.features) {
    const exp = expectedLenses[lens.id];
    assert.ok(exp, `Unexpected overlap lens id: ${lens.id}`);
    assert.strictEqual(lens.geometry.type, 'Polygon');
    const ring = lens.geometry.coordinates[0];
    assert.ok(ring.length >= 4);
    assert.deepStrictEqual(ring[0], ring[ring.length - 1], 'Lens ring must be closed');
    assert.deepStrictEqual(Object.keys(lens.properties).sort(), [
      'device_jaccard_index',
      'device_overlap_coefficient',
      'geometric_overlap_ratio',
      'geometry_source',
      'lens_intersection_area_m2',
      'pair_id',
      'shared_unique_devices',
      'store_a',
      'store_b',
      'total_shared_lens_pings',
    ]);
    assert.strictEqual(lens.properties.store_a, exp.store_a);
    assert.strictEqual(lens.properties.store_b, exp.store_b);
    assert.strictEqual(lens.properties.lens_intersection_area_m2, exp.area);
    assert.strictEqual(lens.properties.geometric_overlap_ratio, exp.gor);
    assert.strictEqual(lens.properties.shared_unique_devices, exp.shared);
    assert.strictEqual(lens.properties.total_shared_lens_pings, exp.pings);
  }

  // 4. Directed transitions: 12 LineStrings with aligned canonical GeoJSON properties
  assert.strictEqual(MOCK_KEPLER_DATASETS.transitions.features.length, 12);
  for (const f of MOCK_KEPLER_DATASETS.transitions.features) {
    assert.strictEqual(f.geometry.type, 'LineString');
    assert.strictEqual(f.geometry.coordinates.length, 2);
    assert.deepStrictEqual(Object.keys(f.properties).sort(), [
      'destination_store_id',
      'destination_store_name',
      'mean_transit_speed_mps',
      'median_transit_minutes',
      'origin_store_id',
      'origin_store_name',
      'pair',
      'pctr_60m',
      'total_transitions',
    ]);
    assert.ok(f.properties.total_transitions > 0);
    assert.ok(f.properties.pctr_60m > 0.0 && f.properties.pctr_60m <= 1.0);
  }

  // 5. Aggregated mobility observations: 4 stores with device counts
  assert.strictEqual(MOCK_KEPLER_DATASETS.mobility_observations.features.length, 4);
  for (const f of MOCK_KEPLER_DATASETS.mobility_observations.features) {
    assert.strictEqual(f.geometry.type, 'Point');
    assert.ok(f.properties.distinct_devices_store > 0);
    assert.ok(f.properties.total_pings_store > 0);
  }
});

test('6. Verify authoritative KPI and Cannibalization invariants are preserved', () => {
  assert.strictEqual(MOCK_KPIS.distinct_devices_observed_in_any_store, 350);
  assert.strictEqual(MOCK_KPIS.distinct_devices_visiting_single_store, 216);
  assert.strictEqual(MOCK_KPIS.distinct_devices_visiting_2_or_more_stores, 134);
  assert.strictEqual(MOCK_KPIS.multi_store_device_percentage, 38.29);
  assert.strictEqual(MOCK_KPIS.single_store_device_percentage, 61.71);
  assert.strictEqual(
    MOCK_KPIS.distinct_devices_visiting_single_store + MOCK_KPIS.distinct_devices_visiting_2_or_more_stores,
    350
  );
});

test('7. Verify transition tooltip name resolution and multi-lens map filtering helpers', () => {
  // Canonical REST API schema field names resolve directly
  const apiTransition = MOCK_TRANSITIONS[0];
  assert.deepStrictEqual(getTransitionStoreNames(apiTransition), {
    originStoreName: 'GeoPulse Coffee A',
    destinationStoreName: 'GeoPulse Coffee B',
  });

  // Explicit fallback handles legacy alias fields if supplied
  assert.deepStrictEqual(
    getTransitionStoreNames({
      origin_store_id: 'STORE_C',
      destination_store_id: 'STORE_D',
      origin_name: 'Legacy Origin C',
      destination_name: 'Legacy Dest D',
    }),
    {
      originStoreName: 'Legacy Origin C',
      destinationStoreName: 'Legacy Dest D',
    }
  );

  // Visible overlap lenses expose all 3 lenses unfiltered and respect store selection
  assert.deepStrictEqual(
    getVisibleOverlapLenses(MOCK_KEPLER_DATASETS).map((f) => f.id),
    ['lens_STORE_A_STORE_B', 'lens_STORE_B_STORE_C', 'lens_STORE_B_STORE_D']
  );
  assert.deepStrictEqual(
    getVisibleOverlapLenses(MOCK_KEPLER_DATASETS, 'STORE_A').map((f) => f.id),
    ['lens_STORE_A_STORE_B']
  );
  assert.deepStrictEqual(
    getVisibleOverlapLenses(MOCK_KEPLER_DATASETS, 'STORE_B').map((f) => f.id),
    ['lens_STORE_A_STORE_B', 'lens_STORE_B_STORE_C', 'lens_STORE_B_STORE_D']
  );
  assert.deepStrictEqual(
    getVisibleOverlapLenses(MOCK_KEPLER_DATASETS, 'STORE_D').map((f) => f.id),
    ['lens_STORE_B_STORE_D']
  );
});

test('8. Verify genuine Kepler.gl store initializes token-free Carto basemap, 5 layers, and offline no_map fallback', async () => {
  const geoStore = createGeoPulseStore();
  geoStore.dispatch(registerEntry({ id: GEOPULSE_MAP_ID }));

  const initialInstance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
  assert.strictEqual(initialInstance.uiState.activeSidePanel, null, 'Kepler layer sidebar must start collapsed by default');
  assert.strictEqual(initialInstance.mapStyle.styleType, GEOPULSE_BASEMAP_STYLE_ID);
  assert.ok(
    initialInstance.mapStyle.mapStyles[GEOPULSE_BASEMAP_STYLE_ID].url.includes('basemaps.cartocdn.com'),
    'dark-matter basemap must use Carto token-free URL'
  );
  assert.strictEqual(initialInstance.mapStyle.mapboxApiAccessToken, null);

  // Stub fetch offline inside unit test so Carto style resolution never touches external network
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ version: 8, sources: {}, layers: [] }),
  });

  try {
    const entries = buildKeplerDatasetEntries(MOCK_KEPLER_DATASETS, null, processGeojson);
    assert.strictEqual(entries.length, 5);
    const config = buildKeplerMapConfig({
      layerVisibility: { catchments: true, transitions: true, overlapLens: true },
    });
    assert.strictEqual(config.config.mapStyle.styleType, GEOPULSE_BASEMAP_STYLE_ID);

    const p = geoStore.dispatch(
      wrapTo(
        GEOPULSE_MAP_ID,
        addDataToMap({
          datasets: entries.map(({ info, data }) => ({ info, data })),
          options: { centerMap: true, readOnly: false, keepExistingConfig: false },
          config,
        })
      )
    );
    if (p && typeof p.then === 'function') {
      await p;
    }
    await new Promise((resolve) => setTimeout(resolve, 60));

    const instance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(Object.keys(instance.visState.datasets).length, 5);
    assert.deepStrictEqual(
      instance.visState.layers.map((l) => l.id).sort(),
      Object.values(GEOPULSE_LAYER_IDS).sort()
    );
    assert.strictEqual(instance.visState.layerOrder[0], GEOPULSE_LAYER_IDS.stores, 'stores_layer must stay first in layerOrder');
    assert.strictEqual(
      instance.visState.layerOrder[instance.visState.layerOrder.length - 1],
      GEOPULSE_LAYER_IDS.catchments,
      'catchments_layer must draw below stores, H3, overlap, and transitions'
    );
    const catchmentsLayer = instance.visState.layers.find((l) => l.id === GEOPULSE_LAYER_IDS.catchments);
    assert.strictEqual(catchmentsLayer.config.visConfig.filled, false, 'Catchment rings must be outline-only without opaque polygon fill');
    assert.strictEqual(
      instance.visState.layers.find((l) => l.id === GEOPULSE_LAYER_IDS.overlap_lens)?.config.dataId,
      'overlap_lens'
    );
    assert.strictEqual(
      instance.visState.datasets.overlap_lens.dataContainer.numRows(),
      3,
      'All 3 physical overlap lenses must load into Kepler dataset'
    );
    assert.strictEqual(getBasemapDisplayStatus(instance.mapStyle).mode, 'carto');

    // Verify LOAD_MAP_STYLE_ERR triggers honest fallback to Kepler's built-in 'no_map' style
    geoStore.dispatch(
      wrapTo(GEOPULSE_MAP_ID, loadMapStyleErr([GEOPULSE_BASEMAP_STYLE_ID], new Error('Simulated offline error')))
    );
    const fallbackInstance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(fallbackInstance.mapStyle.styleType, GEOPULSE_BASEMAP_FALLBACK_ID);
    assert.strictEqual(getBasemapDisplayStatus(fallbackInstance.mapStyle).mode, 'fallback');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('9. Verify FilterBar store filtering, reset restoration, and independent layer visibility toggles in Kepler Redux', async () => {
  const geoStore = createGeoPulseStore();
  geoStore.dispatch(registerEntry({ id: GEOPULSE_MAP_ID }));

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ version: 8, sources: {}, layers: [] }),
  });

  try {
    const fullEntries = buildKeplerDatasetEntries(MOCK_KEPLER_DATASETS, null, processGeojson);
    const p = geoStore.dispatch(
      wrapTo(
        GEOPULSE_MAP_ID,
        addDataToMap({
          datasets: fullEntries.map(({ info, data }) => ({ info, data })),
          config: buildKeplerMapConfig(),
        })
      )
    );
    if (p && typeof p.then === 'function') await p;
    await new Promise((resolve) => setTimeout(resolve, 60));

    // Toggle FilterBar layer checkboxes -> updates actual Kepler.gl Redux layer visibility
    const initialLayers = geoStore.getState().keplerGl[GEOPULSE_MAP_ID].visState.layers;
    const hideUpdates = getLayerVisibilityUpdates(initialLayers, {
      catchments: false,
      transitions: true,
      overlapLens: false,
    });
    for (const { layer, isVisible } of hideUpdates) {
      geoStore.dispatch(wrapTo(GEOPULSE_MAP_ID, layerConfigChange(layer, { isVisible })));
    }

    const updatedLayers = geoStore.getState().keplerGl[GEOPULSE_MAP_ID].visState.layers;
    assert.strictEqual(updatedLayers.find((l) => l.id === GEOPULSE_LAYER_IDS.catchments).config.isVisible, false);
    assert.strictEqual(updatedLayers.find((l) => l.id === GEOPULSE_LAYER_IDS.overlap_lens).config.isVisible, false);
    assert.strictEqual(updatedLayers.find((l) => l.id === GEOPULSE_LAYER_IDS.transitions).config.isVisible, true);
    assert.strictEqual(updatedLayers.find((l) => l.id === GEOPULSE_LAYER_IDS.stores).config.isVisible, true);
    assert.strictEqual(updatedLayers.find((l) => l.id === GEOPULSE_LAYER_IDS.mobility_observations).config.isVisible, true);

    // Filter to STORE_A via replaceDataInMap without duplicating datasets or resetting layer visibility
    const storeAEntries = buildKeplerDatasetEntries(MOCK_KEPLER_DATASETS, 'STORE_A', processGeojson);
    for (const { info, data } of storeAEntries) {
      const r = geoStore.dispatch(
        wrapTo(
          GEOPULSE_MAP_ID,
          replaceDataInMap({
            datasetToReplaceId: info.id,
            datasetToUse: { info, data },
            options: { keepExistingConfig: true, centerMap: false },
          })
        )
      );
      if (r && typeof r.then === 'function') await r;
    }
    await new Promise((resolve) => setTimeout(resolve, 60));

    const filteredVis = geoStore.getState().keplerGl[GEOPULSE_MAP_ID].visState;
    assert.strictEqual(Object.keys(filteredVis.datasets).length, 5);
    assert.strictEqual(filteredVis.datasets.candidate_stores.dataContainer.numRows(), 1);
    assert.strictEqual(filteredVis.datasets.store_catchments.dataContainer.numRows(), 1);
    assert.strictEqual(filteredVis.datasets.overlap_lens.dataContainer.numRows(), 1);
    assert.strictEqual(filteredVis.datasets.directed_transitions.dataContainer.numRows(), 6);
    assert.strictEqual(filteredVis.datasets.mobility_observations.dataContainer.numRows(), 1);
    assert.strictEqual(filteredVis.layers.find((l) => l.id === GEOPULSE_LAYER_IDS.catchments).config.isVisible, false);

    // Reset filter (All 4 Stores / selectedStore = null) restores complete datasets
    const resetEntries = buildKeplerDatasetEntries(MOCK_KEPLER_DATASETS, null, processGeojson);
    for (const { info, data } of resetEntries) {
      const r = geoStore.dispatch(
        wrapTo(
          GEOPULSE_MAP_ID,
          replaceDataInMap({
            datasetToReplaceId: info.id,
            datasetToUse: { info, data },
            options: { keepExistingConfig: true, centerMap: false },
          })
        )
      );
      if (r && typeof r.then === 'function') await r;
    }
    await new Promise((resolve) => setTimeout(resolve, 60));

    const resetVis = geoStore.getState().keplerGl[GEOPULSE_MAP_ID].visState;
    assert.strictEqual(resetVis.datasets.candidate_stores.dataContainer.numRows(), 4);
    assert.strictEqual(resetVis.datasets.store_catchments.dataContainer.numRows(), 4);
    assert.strictEqual(resetVis.datasets.overlap_lens.dataContainer.numRows(), 3);
    assert.strictEqual(resetVis.datasets.directed_transitions.dataContainer.numRows(), 12);
    assert.strictEqual(resetVis.datasets.mobility_observations.dataContainer.numRows(), 4);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('10. Verify responsive map sizing avoids zero-width init and layout loops', () => {
  // Zero / missing rect preserves fallback dimensions
  assert.deepStrictEqual(computeResponsiveMapSize({ width: 0, height: 0 }, { width: 960, height: 540 }), {
    width: 960,
    height: 540,
  });

  // Narrow viewport clamps width >= 320 and height >= 400
  const narrow = computeResponsiveMapSize({ width: 280, height: 300 }, { width: 960, height: 540 });
  assert.ok(narrow.width >= 320);
  assert.ok(narrow.height >= 420);

  // Desktop container updates cleanly
  const desktop = computeResponsiveMapSize({ width: 1240, height: 560 }, narrow);
  assert.deepStrictEqual(desktop, { width: 1240, height: 560 });

  // Sub-pixel / 1px jitter returns exact previous object dimensions to prevent ResizeObserver loops
  const jitter = computeResponsiveMapSize({ width: 1240.4, height: 561 }, desktop);
  assert.deepStrictEqual(jitter, desktop);
});

test('11. Verify Kepler.gl stores_layer renders permanent textLabel pills and structured store tooltips', async () => {
  const geoStore = createGeoPulseStore();
  geoStore.dispatch(registerEntry({ id: GEOPULSE_MAP_ID }));

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ version: 8, sources: {}, layers: [] }),
  });

  try {
    const enriched = enrichKeplerStoreFeatures(
      MOCK_KEPLER_DATASETS,
      MOCK_STORE_CANNIBALIZATION,
      null
    );
    // Source mock fixture must remain unmodified (test #5 key contract)
    assert.strictEqual(
      MOCK_KEPLER_DATASETS.stores.features[0].properties.distinct_devices_store,
      undefined
    );
    assert.strictEqual(
      enriched.stores.features[0].properties.distinct_devices_store,
      146
    );

    const entries = buildKeplerDatasetEntries(enriched, null, processGeojson, {
      preserveStoreContext: true,
    });
    const config = buildKeplerMapConfig({ includeVisitorTooltip: true });
    const p = geoStore.dispatch(
      wrapTo(
        GEOPULSE_MAP_ID,
        addDataToMap({
          datasets: entries.map(({ info, data }) => ({ info, data })),
          config,
        })
      )
    );
    if (p && typeof p.then === 'function') await p;
    await new Promise((resolve) => setTimeout(resolve, 60));

    const visState = geoStore.getState().keplerGl[GEOPULSE_MAP_ID].visState;
    const storesLayer = visState.layers.find((l) => l.id === GEOPULSE_LAYER_IDS.stores);
    assert.ok(storesLayer, 'stores_layer must exist');
    assert.strictEqual(storesLayer.type, 'point');
    assert.strictEqual(storesLayer.config.columnMode, 'geojson');
    assert.strictEqual(visState.layers[0].id, GEOPULSE_LAYER_IDS.stores);

    const formatted = storesLayer.formatLayerData(visState.datasets);
    assert.strictEqual(formatted.data.length, 4);
    assert.strictEqual(formatted.textLabels.length, 2);
    assert.deepStrictEqual(
      formatted.data.map((d) => formatted.textLabels[0].getText(d)),
      ['STORE_A', 'STORE_B', 'STORE_C', 'STORE_D']
    );
    assert.deepStrictEqual(
      formatted.data.map((d) => formatted.textLabels[1].getText(d)),
      ['GeoPulse Coffee A', 'GeoPulse Coffee B', 'GeoPulse Coffee C', 'GeoPulse Coffee D']
    );
    assert.strictEqual(storesLayer.config.textLabel[0].background, true);
    assert.ok(storesLayer.config.textLabel[0].size >= 12);

    const tooltipFields =
      visState.interactionConfig.tooltip.config.fieldsToShow.candidate_stores.map(
        (f) => f.name
      );
    assert.deepStrictEqual(tooltipFields, [
      'store_name',
      'store_id',
      'distinct_devices_store',
      'total_pings_store',
      'catchment_radius_m',
      'location_type',
    ]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('12. Verify store context retention on focus, anti-overlap SVG offsets, and uninvented tooltips', () => {
  // SVG anti-overlap layout separates adjacent STORE_B (below) from STORE_D/A/C (above)
  assert.strictEqual(getStoreLabelPlacement('STORE_B').position, 'below');
  assert.strictEqual(getStoreLabelPlacement('STORE_D').position, 'above');
  assert.strictEqual(getStoreLabelPlacement('STORE_A').position, 'above');
  assert.strictEqual(getStoreLabelPlacement('STORE_C').position, 'above');

  assert.deepStrictEqual(getStoreLabelDisplay(MOCK_STORES[0]), {
    storeId: 'STORE_A',
    storeName: 'GeoPulse Coffee A',
  });

  // Real tooltip mapping includes visitor count & catchment radius when supplied
  const fullTooltip = getStoreTooltipDetails(MOCK_STORES[0], MOCK_STORE_CANNIBALIZATION[0]);
  assert.strictEqual(fullTooltip.storeName, 'GeoPulse Coffee A');
  assert.strictEqual(fullTooltip.visitorCount, 146);
  assert.strictEqual(fullTooltip.catchmentRadiusM, 500);

  // Missing cannibalization details remain null (never invented/hardcoded)
  const storeOnlyTooltip = getStoreTooltipDetails(MOCK_STORES[2], null);
  assert.strictEqual(storeOnlyTooltip.visitorCount, null);
  assert.strictEqual(storeOnlyTooltip.catchmentRadiusM, 500);

  // preserveStoreContext retains all 4 store markers/labels while filtering secondary layers
  const focused = enrichKeplerStoreFeatures(
    MOCK_KEPLER_DATASETS,
    MOCK_STORE_CANNIBALIZATION,
    'STORE_A'
  );
  const focusedEntries = buildKeplerDatasetEntries(focused, 'STORE_A', processGeojson, {
    preserveStoreContext: true,
  });
  const storesEntry = focusedEntries.find((e) => e.key === 'stores');
  const transEntry = focusedEntries.find((e) => e.key === 'transitions');
  const lensEntry = focusedEntries.find((e) => e.key === 'overlap_lens');
  assert.strictEqual(storesEntry.data.rows.length, 4);
  assert.strictEqual(transEntry.data.rows.length, 6);
  assert.strictEqual(lensEntry.data.rows.length, 1);
});

test('13. Verify dashboard Header replaces Week 3 Milestone with Spatial Intelligence Dashboard', () => {
  const headerSource = readFileSync(
    new URL('../src/components/Header.jsx', import.meta.url),
    'utf8'
  );
  assert.ok(!headerSource.includes('Week 3 Milestone'));
  assert.ok(headerSource.includes('Spatial Intelligence Dashboard'));
  assert.ok(headerSource.includes('GeoPulse'));
  assert.ok(headerSource.includes('Hyper-Local Retail Mobility Analytics'));
});

test('14. Verify product-facing H3 naming, concise hover config, tooltip clamping, and click inspector helpers', () => {
  assert.strictEqual(GEOPULSE_H3_DATASET_META.label, 'GeoPulse — Hourly H3 Mobility Hexagons');
  assert.ok(!GEOPULSE_H3_DATASET_META.label.includes('Week 4'));

  const cfg = buildKeplerMapConfig({ includeH3Layer: true, includeVisitorTooltip: true });
  const h3HoverFields = cfg.config.visState.interactionConfig.tooltip.fieldsToShow.h3_hourly_activity.map(
    (f) => f.name
  );
  assert.deepStrictEqual(h3HoverFields, [
    'hex_id',
    'hour_label_ist',
    'total_pings',
    'distinct_devices',
    'movement_summary',
  ]);
  assert.strictEqual(cfg.config.visState.interactionConfig.coordinate.enabled, false);

  // Floating tooltip offsets near center and flips near right/bottom bounds
  const centerPos = computeFloatingTooltipPosition({ x: 300, y: 200 }, { width: 1000, height: 520 });
  assert.deepStrictEqual(centerPos, { left: 314, top: 214 });
  const edgePos = computeFloatingTooltipPosition(
    { x: 960, y: 490 },
    { width: 1000, height: 520 },
    { width: 228, height: 96 }
  );
  assert.ok(edgePos.left < 960 - 14 && edgePos.left >= 12);
  assert.ok(edgePos.top < 490 - 14 && edgePos.top >= 12);

  // Click extraction normalizes GeoJSON store features cleanly
  const storeClick = extractKeplerClickedDetails(
    {
      picked: true,
      layer: { id: GEOPULSE_LAYER_IDS.stores, config: { dataId: 'candidate_stores' } },
      object: { properties: { store_id: 'STORE_A', store_name: 'GeoPulse Coffee A' } },
    },
    null,
    { stores: MOCK_STORES, cannibalizationData: MOCK_STORE_CANNIBALIZATION }
  );
  assert.strictEqual(storeClick.type, 'store');
  assert.strictEqual(storeClick.isStoreMarker, true);
  assert.strictEqual(storeClick.id, 'STORE_A');
  assert.strictEqual(storeClick.data.distinct_devices_store, 146);

  // Click extraction normalizes H3 DataContainer rows with full metrics
  const h3Click = extractKeplerClickedDetails(
    {
      picked: true,
      layer: { id: 'h3_3d_layer', config: { dataId: GEOPULSE_H3_DATASET_META.id } },
      object: { _rowIndex: 0 },
    },
    {
      [GEOPULSE_H3_DATASET_META.id]: {
        fields: [{ name: 'hex_id' }, { name: 'total_pings' }],
        dataContainer: {
          valueAt: (row, col) => (row === 0 && col === 0 ? '8961892e893ffff' : 25),
        },
      },
    },
    {
      h3Rows: [
        {
          hex_id: '8961892e893ffff',
          h3_resolution: 9,
          local_date: '2026-11-16',
          hour_label_ist: '09:00–10:00 IST',
          total_pings: 25,
          distinct_devices: 8,
          catchment_status_display: 'Multi-store zone',
        },
      ],
    }
  );
  assert.strictEqual(h3Click.type, 'h3');
  assert.strictEqual(h3Click.data.hex_id, '8961892e893ffff');
  assert.strictEqual(h3Click.data.catchment_status_display, 'Multi-store zone');

  // Stores layer keeps canonical STORE_A..D colors and non-colliding legible labels
  const storesCfg = cfg.config.visState.layers.find((l) => l.id === GEOPULSE_LAYER_IDS.stores);
  assert.strictEqual(storesCfg.visualChannels.colorField.name, 'store_id');
  assert.deepStrictEqual(storesCfg.config.visConfig.colorRange.colors, [
    '#2563EB',
    '#DC2626',
    '#16A34A',
    '#D97706',
  ]);
  assert.strictEqual(storesCfg.config.textLabel[0].outlineWidth, 0);
  assert.strictEqual(storesCfg.config.textLabel[1].outlineWidth, 0);
  assert.strictEqual(storesCfg.config.textLabel[1].anchor, 'start');
  assert.strictEqual(storesCfg.config.textLabel[1].alignment, 'center');
  assert.ok(storesCfg.config.textLabel[0].size >= 15);
  assert.ok(storesCfg.config.textLabel[1].size >= 12);

  const h3Cfg = cfg.config.visState.layers.find((l) => l.id === GEOPULSE_H3_LAYER_ID);
  assert.ok(h3Cfg.config.visConfig.opacity < 0.75);
  assert.ok(h3Cfg.config.visConfig.opacity <= 0.35, 'H3 fill opacity must stay translucent enough for overlap lens visibility');
  assert.ok(h3Cfg.config.visConfig.coverage >= 0.9, 'H3 coverage must stay tight enough to avoid fragmenting corridor curves');

  // Overlap lens draws before 3D H3 hexagons (later in layerOrder) and above catchments
  // with cohesive orchid-magenta styling distinct from teal/amber/cyan/store hues
  const overlapOrderIdx = cfg.config.visState.layerOrder.indexOf(GEOPULSE_LAYER_IDS.overlap_lens);
  const h3OrderIdx = cfg.config.visState.layerOrder.indexOf(GEOPULSE_H3_LAYER_ID);
  const catchmentsOrderIdx = cfg.config.visState.layerOrder.indexOf(GEOPULSE_LAYER_IDS.catchments);
  assert.ok(
    overlapOrderIdx > h3OrderIdx && overlapOrderIdx < catchmentsOrderIdx,
    'overlap_lens_layer must render before 3D H3 hexagons and above catchments_layer'
  );
  const overlapCfg = cfg.config.visState.layers.find((l) => l.id === GEOPULSE_LAYER_IDS.overlap_lens);
  assert.deepStrictEqual(overlapCfg.config.color, [217, 70, 239]);
  assert.deepStrictEqual(overlapCfg.config.visConfig.strokeColor, [240, 171, 252]);
  assert.ok(overlapCfg.config.visConfig.opacity >= 0.5 && overlapCfg.config.visConfig.opacity < 0.85);
  assert.ok(overlapCfg.config.visConfig.thickness >= 2.5);
  assert.strictEqual(overlapCfg.config.visConfig.strokeOpacity, 1.0);
});
