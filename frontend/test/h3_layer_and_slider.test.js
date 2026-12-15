/**
 * Week 4 Kepler.gl 3D H3 Hexagon Layer & 24-Hour IST Explorer Verification Suite.
 */

import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert';
import {
  registerEntry,
  addDataToMap,
  replaceDataInMap,
  layerConfigChange,
  layerVisConfigChange,
  wrapTo,
} from '@kepler.gl/actions';
import { processGeojson, processRowObject } from '@kepler.gl/processors';

import { MOCK_KEPLER_DATASETS } from '../src/data/mockData.js';
import { createGeoPulseStore } from '../src/store.js';
import {
  GEOPULSE_MAP_ID,
  GEOPULSE_BASEMAP_STYLE_ID,
  GEOPULSE_H3_DATASET_META,
  GEOPULSE_H3_LAYER_ID,
  GEOPULSE_LAYER_IDS,
  buildH3DatasetEntry,
  buildKeplerDatasetEntries,
  buildKeplerMapConfig,
  getLayerVisibilityUpdates,
  getH3ElevationScale,
  getH3LayerResolutionUpdate,
} from '../src/utils/mapHelpers.js';
import {
  isValidH3Index,
  getH3ResolutionOf,
  getH3BoundaryLngLat,
  enrichH3RowForDisplay,
  indexH3HourlyRows,
  sliceH3HourlyFrame,
  stepH3Hour,
  getPreferredHourForDate,
} from '../src/utils/h3Helpers.js';

const CANONICAL_SAMPLE_ROWS = [
  // Res 9 - 2026-11-16 09:00 IST (observed exclusive + unserved + no_observation)
  {
    h3_resolution: 9,
    hex_id: '8961892e893ffff',
    local_date: '2026-11-16',
    hour_of_day: 9,
    utc_hour_bucket: '2026-11-16T03:30:00Z',
    ist_hour_bucket: '2026-11-16T09:00:00+05:30',
    total_pings: 24,
    distinct_devices: 8,
    stationary_dwell_pings: 10,
    pedestrian_pings: 10,
    vehicular_pings: 4,
    non_vehicular_share: 0.8333,
    stationary_dwell_ratio: 0.4167,
    observed_overlapping_store_count_in_hour: 2,
    observed_intersecting_store_ids_in_hour: 'STORE_B,STORE_D',
    observed_catchment_status_in_hour: 'multi',
    observed_overlapping_store_count_in_local_date: 2,
    observed_intersecting_store_ids_in_local_date: 'STORE_B,STORE_D',
    observed_catchment_status_in_local_date: 'multi',
  },
  {
    h3_resolution: 9,
    hex_id: '8961892522fffff',
    local_date: '2026-11-16',
    hour_of_day: 9,
    utc_hour_bucket: '2026-11-16T03:30:00Z',
    ist_hour_bucket: '2026-11-16T09:00:00+05:30',
    total_pings: 5,
    distinct_devices: 2,
    stationary_dwell_pings: 2,
    pedestrian_pings: 2,
    vehicular_pings: 1,
    non_vehicular_share: 0.8,
    stationary_dwell_ratio: 0.4,
    observed_overlapping_store_count_in_hour: 0,
    observed_intersecting_store_ids_in_hour: '',
    observed_catchment_status_in_hour: 'unserved',
    observed_overlapping_store_count_in_local_date: 0,
    observed_intersecting_store_ids_in_local_date: '',
    observed_catchment_status_in_local_date: 'unserved',
  },
  // Res 9 - Empty hour (2026-11-16 16:00 IST) with honest NULL ratios and no_observation
  {
    h3_resolution: 9,
    hex_id: '8961892e893ffff',
    local_date: '2026-11-16',
    hour_of_day: 16,
    utc_hour_bucket: '2026-11-16T10:30:00Z',
    ist_hour_bucket: '2026-11-16T16:00:00+05:30',
    total_pings: 0,
    distinct_devices: 0,
    stationary_dwell_pings: 0,
    pedestrian_pings: 0,
    vehicular_pings: 0,
    non_vehicular_share: null,
    stationary_dwell_ratio: null,
    observed_overlapping_store_count_in_hour: 0,
    observed_intersecting_store_ids_in_hour: '',
    observed_catchment_status_in_hour: 'no_observation',
    observed_overlapping_store_count_in_local_date: 2,
    observed_intersecting_store_ids_in_local_date: 'STORE_B,STORE_D',
    observed_catchment_status_in_local_date: 'multi',
  },
  // Res 10 - Early morning next date (2026-11-17 01:00 IST)
  {
    h3_resolution: 10,
    hex_id: '8a61892e8907fff',
    local_date: '2026-11-17',
    hour_of_day: 1,
    utc_hour_bucket: '2026-11-16T19:30:00Z',
    ist_hour_bucket: '2026-11-17T01:00:00+05:30',
    total_pings: 14,
    distinct_devices: 4,
    stationary_dwell_pings: 6,
    pedestrian_pings: 5,
    vehicular_pings: 3,
    non_vehicular_share: 0.7857,
    stationary_dwell_ratio: 0.4286,
    observed_overlapping_store_count_in_hour: 1,
    observed_intersecting_store_ids_in_hour: 'STORE_A',
    observed_catchment_status_in_hour: 'exclusive',
    observed_overlapping_store_count_in_local_date: 1,
    observed_intersecting_store_ids_in_local_date: 'STORE_A',
    observed_catchment_status_in_local_date: 'exclusive',
  },
  // Invalid H3 index must be safely rejected during indexing
  {
    h3_resolution: 9,
    hex_id: 'invalid_hex_token',
    local_date: '2026-11-16',
    hour_of_day: 9,
    total_pings: 99,
  },
];

test('1. H3 index validation, resolution check, and h3-js v3 GeoJSON boundaries', () => {
  assert.strictEqual(isValidH3Index('8961892e893ffff', 9), true);
  assert.strictEqual(isValidH3Index('8961892e893ffff', 10), false);
  assert.strictEqual(isValidH3Index('8a61892e8907fff', 10), true);
  assert.strictEqual(isValidH3Index('not_an_h3_cell'), false);
  assert.strictEqual(getH3ResolutionOf('8a61892e8907fff'), 10);

  const ring = getH3BoundaryLngLat('8961892e893ffff');
  assert.ok(ring.length >= 6, 'H3 boundary must have at least 6 [lng, lat] vertices');
  const [lon, lat] = ring[0];
  assert.ok(lon > 77.5 && lon < 77.8, 'Longitude must fall inside Bengaluru corridor');
  assert.ok(lat > 12.8 && lat < 13.2, 'Latitude must fall inside Bengaluru corridor');
});

test('2. H3 row enrichment and indexing distinguish no_observation from unserved cleanly', () => {
  const indexed = indexH3HourlyRows(CANONICAL_SAMPLE_ROWS);
  assert.deepStrictEqual(indexed.resolutions, [9, 10]);
  assert.deepStrictEqual(indexed.datesByResolution[9], ['2026-11-16']);
  assert.deepStrictEqual(indexed.datesByResolution[10], ['2026-11-17']);
  assert.deepStrictEqual(indexed.observedHoursMap['9|2026-11-16'], [9]);
  assert.deepStrictEqual(indexed.observedHoursMap['10|2026-11-17'], [1]);

  // Observed slot shows multi + unserved cells accurately
  const slice09 = sliceH3HourlyFrame(indexed, {
    resolution: 9,
    localDate: '2026-11-16',
    hourOfDay: 9,
  });
  assert.strictEqual(slice09.summary.isEmptyHour, false);
  assert.strictEqual(slice09.summary.observedCells, 2);
  assert.strictEqual(slice09.summary.totalPings, 29);
  assert.strictEqual(slice09.summary.multiObservedCells, 1);
  assert.strictEqual(slice09.summary.unservedObservedCells, 1);
  assert.strictEqual(slice09.rows[0].non_vehicular_share_display, '83.3%');

  // Empty hour keeps NULL ratios and does not invent traffic
  const slice16Hidden = sliceH3HourlyFrame(indexed, {
    resolution: 9,
    localDate: '2026-11-16',
    hourOfDay: 16,
    includeZeroObservation: false,
  });
  assert.strictEqual(slice16Hidden.summary.isEmptyHour, true);
  assert.strictEqual(slice16Hidden.rows.length, 0);
  assert.strictEqual(slice16Hidden.summary.nonVehicularShare, null);
  assert.strictEqual(slice16Hidden.summary.nonVehicularShareDisplay, 'No observation');

  const slice16Shown = sliceH3HourlyFrame(indexed, {
    resolution: 9,
    localDate: '2026-11-16',
    hourOfDay: 16,
    includeZeroObservation: true,
  });
  assert.strictEqual(slice16Shown.rows.length, 1);
  assert.strictEqual(slice16Shown.rows[0].total_pings, 0);
  assert.strictEqual(slice16Shown.rows[0].non_vehicular_share, null);
  assert.strictEqual(slice16Shown.rows[0].observed_catchment_status_in_hour, 'no_observation');

  // Store filter keeps only STORE_A cell on res 10
  const sliceStoreB = sliceH3HourlyFrame(indexed, {
    resolution: 9,
    localDate: '2026-11-16',
    hourOfDay: 9,
    selectedStore: 'STORE_B',
  });
  assert.strictEqual(sliceStoreB.rows.length, 1);
  assert.strictEqual(sliceStoreB.rows[0].hex_id, '8961892e893ffff');

  // Boundary hour stepping wraps 00 <-> 23 deterministically
  assert.strictEqual(stepH3Hour(0, -1), 23);
  assert.strictEqual(stepH3Hour(23, 1), 0);
  assert.strictEqual(getPreferredHourForDate(indexed, 10, '2026-11-17', 9), 1);

  assert.strictEqual(enrichH3RowForDisplay({ h3_resolution: 9, hex_id: 'bad' }), null);
});

test('3. Genuine Kepler.gl Redux loads 3D hexagonId layer, slices hours, and toggles visibility', async () => {
  const indexed = indexH3HourlyRows(CANONICAL_SAMPLE_ROWS);
  const slice09 = sliceH3HourlyFrame(indexed, {
    resolution: 9,
    localDate: '2026-11-16',
    hourOfDay: 9,
  });
  const slice16 = sliceH3HourlyFrame(indexed, {
    resolution: 9,
    localDate: '2026-11-16',
    hourOfDay: 16,
  });
  const sliceRes10 = sliceH3HourlyFrame(indexed, {
    resolution: 10,
    localDate: '2026-11-17',
    hourOfDay: 1,
  });

  const geoStore = createGeoPulseStore();
  geoStore.dispatch(registerEntry({ id: GEOPULSE_MAP_ID }));

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ version: 8, sources: {}, layers: [] }),
  });

  try {
    const entries = buildKeplerDatasetEntries(MOCK_KEPLER_DATASETS, null, processGeojson, {
      h3Rows: slice09.rows,
      h3TemplateRow: slice09.templateRow,
      processRowObject,
    });
    assert.strictEqual(entries.length, 6);

    const config = buildKeplerMapConfig({
      layerVisibility: { catchments: true, transitions: true, overlapLens: true, h3Hexagons: true },
      styleType: GEOPULSE_BASEMAP_STYLE_ID,
      includeH3Layer: true,
      h3Resolution: 9,
    });
    assert.strictEqual(config.config.mapState.pitch, 45);
    assert.strictEqual(config.config.mapState.dragRotate, true);

    const h3LayerCfg = config.config.visState.layers.find((l) => l.id === GEOPULSE_H3_LAYER_ID);
    assert.ok(h3LayerCfg, 'hexagonId 3D layer must be present in Kepler config');
    assert.strictEqual(h3LayerCfg.type, 'hexagonId');
    assert.strictEqual(h3LayerCfg.config.visConfig.enable3d, true);
    assert.strictEqual(h3LayerCfg.visualChannels.sizeField.name, 'total_pings');
    assert.strictEqual(h3LayerCfg.visualChannels.colorField.name, 'total_pings');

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
    if (p && typeof p.then === 'function') await p;
    await new Promise((r) => setTimeout(r, 40));

    let instance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(Object.keys(instance.visState.datasets).length, 6);
    assert.strictEqual(instance.visState.datasets[GEOPULSE_H3_DATASET_META.id].dataContainer.numRows(), 2);

    const keplerH3Layer = instance.visState.layers.find((l) => l.id === GEOPULSE_H3_LAYER_ID);
    assert.ok(keplerH3Layer);
    assert.strictEqual(keplerH3Layer.type, 'hexagonId');
    assert.strictEqual(keplerH3Layer.config.visConfig.enable3d, true);

    const h3Idx = instance.visState.layerOrder.indexOf(GEOPULSE_H3_LAYER_ID);
    const overlapIdx = instance.visState.layerOrder.indexOf(GEOPULSE_LAYER_IDS.overlap_lens);
    assert.ok(h3Idx !== -1 && overlapIdx !== -1 && overlapIdx > h3Idx, 'Redux layerOrder must place 3D H3 layer above overlap_lens_layer so overlap lenses remain visible');

    // Replace with empty hour 16 preserving schema fields
    const emptyEntry = buildH3DatasetEntry(slice16.rows, processRowObject, slice16.templateRow);
    const pEmpty = geoStore.dispatch(
      wrapTo(
        GEOPULSE_MAP_ID,
        replaceDataInMap({
          datasetToReplaceId: GEOPULSE_H3_DATASET_META.id,
          datasetToUse: { info: emptyEntry.info, data: emptyEntry.data },
          options: { keepExistingConfig: true, centerMap: false },
        })
      )
    );
    if (pEmpty && typeof pEmpty.then === 'function') await pEmpty;
    instance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(instance.visState.datasets[GEOPULSE_H3_DATASET_META.id].dataContainer.numRows(), 0);
    assert.ok(instance.visState.datasets[GEOPULSE_H3_DATASET_META.id].fields.length > 10);

    // Replace with Res 10 next-day telemetry
    const res10Entry = buildH3DatasetEntry(sliceRes10.rows, processRowObject, sliceRes10.templateRow);
    const pRes10 = geoStore.dispatch(
      wrapTo(
        GEOPULSE_MAP_ID,
        replaceDataInMap({
          datasetToReplaceId: GEOPULSE_H3_DATASET_META.id,
          datasetToUse: { info: res10Entry.info, data: res10Entry.data },
          options: { keepExistingConfig: true, centerMap: false },
        })
      )
    );
    if (pRes10 && typeof pRes10.then === 'function') await pRes10;
    instance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(instance.visState.datasets[GEOPULSE_H3_DATASET_META.id].dataContainer.numRows(), 1);

    // Toggle H3 layer visibility off via FilterBar helper
    const updates = getLayerVisibilityUpdates(instance.visState.layers, { h3Hexagons: false });
    assert.strictEqual(updates.length, 1);
    assert.strictEqual(updates[0].layer.id, GEOPULSE_H3_LAYER_ID);
    geoStore.dispatch(wrapTo(GEOPULSE_MAP_ID, layerConfigChange(updates[0].layer, { isVisible: false })));
    instance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(
      instance.visState.layers.find((l) => l.id === GEOPULSE_H3_LAYER_ID).config.isVisible,
      false
    );

    // Resolution switching updates h3_3d_layer elevationScale via layerVisConfigChange while preserving all datasets
    assert.strictEqual(getH3ElevationScale(9), 26);
    assert.strictEqual(getH3ElevationScale(10), 18);
    assert.strictEqual(
      instance.visState.layers.find((l) => l.id === GEOPULSE_H3_LAYER_ID).config.visConfig.elevationScale,
      26
    );
    const toRes10 = getH3LayerResolutionUpdate(instance.visState.layers, 10);
    assert.ok(toRes10, 'Switching to Res 10 must emit elevationScale update');
    assert.deepStrictEqual(toRes10.visConfigChange, { elevationScale: 18 });
    geoStore.dispatch(wrapTo(GEOPULSE_MAP_ID, layerVisConfigChange(toRes10.layer, toRes10.visConfigChange)));
    instance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(
      instance.visState.layers.find((l) => l.id === GEOPULSE_H3_LAYER_ID).config.visConfig.elevationScale,
      18
    );
    assert.strictEqual(Object.keys(instance.visState.datasets).length, 6);
    assert.strictEqual(getH3LayerResolutionUpdate(instance.visState.layers, 10), null);

    const toRes9 = getH3LayerResolutionUpdate(instance.visState.layers, 9);
    assert.deepStrictEqual(toRes9.visConfigChange, { elevationScale: 26 });
    geoStore.dispatch(wrapTo(GEOPULSE_MAP_ID, layerVisConfigChange(toRes9.layer, toRes9.visConfigChange)));
    instance = geoStore.getState().keplerGl[GEOPULSE_MAP_ID];
    assert.strictEqual(
      instance.visState.layers.find((l) => l.id === GEOPULSE_H3_LAYER_ID).config.visConfig.elevationScale,
      26
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('4. H3 UI source wiring preserves accessibility, SVG hover order, legend, and caveats', () => {
  const sliderSrc = readFileSync(new URL('../src/components/H3TimeControls.jsx', import.meta.url), 'utf-8');
  const svgSrc = readFileSync(new URL('../src/components/CustomSvgMap.jsx', import.meta.url), 'utf-8');
  const keplerSrc = readFileSync(new URL('../src/components/KeplerGlMap.jsx', import.meta.url), 'utf-8');
  const apiSrc = readFileSync(new URL('../src/services/api.js', import.meta.url), 'utf-8');
  const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf-8');
  const cssSrc = readFileSync(new URL('../src/index.css', import.meta.url), 'utf-8');

  assert.ok(apiSrc.includes('/analytics/h3-hourly'));
  assert.ok(sliderSrc.includes('aria-label="Hour of day in Asia/Kolkata (IST)"'));
  assert.ok(sliderSrc.includes('no_observation'));
  assert.ok(sliderSrc.includes("h3Status !== 'ready'"));
  assert.ok(appSrc.includes("setH3Status('unavailable')"));
  assert.ok(keplerSrc.includes('getH3LayerResolutionUpdate'));
  assert.ok(keplerSrc.includes('layerVisConfigChange'));
  assert.ok(keplerSrc.includes('Carto DarkMatter') && keplerSrc.includes('OpenStreetMap contributors'));
  assert.ok(appSrc.includes('indexH3HourlyRows'));
  assert.ok(appSrc.includes('sliceH3HourlyFrame'));
  assert.ok(!appSrc.includes('mapboxApiAccessToken'));

  // Responsive 24-hour IST tick layout: 6 cols narrow, 12 cols sm (>=640px), 24 cols lg (>=1024px)
  assert.ok(cssSrc.includes('.grid-cols-6'));
  assert.ok(cssSrc.includes('.sm\\:grid-cols-12'));
  assert.ok(cssSrc.includes('.lg\\:grid-cols-\\[repeat\\(24\\,minmax\\(0\\,1fr\\)\\)\\]'));

  // SVG H3 layer must paint after catchment rings, preserve canonical Indiranagar bounds, and disclose approximation
  assert.ok(svgSrc.includes('Indiranagar') && !svgSrc.includes('Koramangala'));
  assert.ok(svgSrc.includes('minLon: 77.625') && svgSrc.includes('maxLon: 77.655'));
  assert.ok(svgSrc.includes('minLat: 12.965') && svgSrc.includes('maxLat: 12.990'));
  assert.ok(appSrc.includes('AnalyticsInsights'));
  const catchmentIdx = svgSrc.indexOf('{/* 1. Catchment Buffers (32-gons) */}');
  const h3LayerIdx = svgSrc.indexOf('data-layer="svg-h3-layer"');
  assert.ok(catchmentIdx > 0 && h3LayerIdx > catchmentIdx, 'SVG H3 layer must render after catchment fills');
  assert.ok(svgSrc.includes('data-legend-item="h3-cells"'), 'SVG legend must include H3 cell swatch');
});
