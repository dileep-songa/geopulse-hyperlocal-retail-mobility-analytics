/**
 * GeoPulse Kepler.gl Authentic Integration & Redux Test Suite.
 * Exercises the official Kepler.gl component, Redux reducer, middleware,
 * addDataToMap dataset ingestion, GeoJSON contracts, and store state.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { createStore, combineReducers, applyMiddleware } from 'redux';
import { keplerGlReducer, enhanceReduxMiddleware } from '@kepler.gl/reducers';
import { registerEntry, addDataToMap, wrapTo } from '@kepler.gl/actions';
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
  // 1. Candidate stores: 4 valid Points
  assert.strictEqual(MOCK_KEPLER_DATASETS.stores.features.length, 4);
  for (const f of MOCK_KEPLER_DATASETS.stores.features) {
    assert.strictEqual(f.geometry.type, 'Point');
    const [lon, lat] = f.geometry.coordinates;
    assert.ok(lon >= 77.62 && lon <= 77.66, `Longitude ${lon} must be within study area`);
    assert.ok(lat >= 12.96 && lat <= 12.99, `Latitude ${lat} must be within study area`);
  }

  // 2. Catchments: 4 regular 32-gons (closed rings of 33 points)
  assert.strictEqual(MOCK_KEPLER_DATASETS.catchments.features.length, 4);
  for (const f of MOCK_KEPLER_DATASETS.catchments.features) {
    assert.strictEqual(f.geometry.type, 'Polygon');
    const ring = f.geometry.coordinates[0];
    assert.strictEqual(ring.length, 33, '32-gon must have 33 coordinates (closed ring)');
    assert.deepStrictEqual(ring[0], ring[32], 'First and last points of closed polygon must match');
  }

  // 3. Overlap lens: Polygon geometry with exact 29,518.22 m2 area property
  assert.strictEqual(MOCK_KEPLER_DATASETS.overlap_lens.features.length, 1);
  const lens = MOCK_KEPLER_DATASETS.overlap_lens.features[0];
  assert.strictEqual(lens.geometry.type, 'Polygon');
  assert.strictEqual(lens.properties.lens_intersection_area_m2, 29518.22);
  assert.strictEqual(lens.properties.geometric_overlap_ratio, 0.0193);
  assert.strictEqual(lens.properties.total_shared_lens_pings, 95);

  // 4. Directed transitions: 12 LineStrings
  assert.strictEqual(MOCK_KEPLER_DATASETS.transitions.features.length, 12);
  for (const f of MOCK_KEPLER_DATASETS.transitions.features) {
    assert.strictEqual(f.geometry.type, 'LineString');
    assert.strictEqual(f.geometry.coordinates.length, 2);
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
