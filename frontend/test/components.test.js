import { test } from 'node:test';
import assert from 'node:assert';

import {
  MOCK_STORES,
  MOCK_KPIS,
  MOCK_STORE_CANNIBALIZATION,
  MOCK_PAIRWISE_OVERLAP,
  MOCK_TRANSITIONS,
} from '../src/data/mockData.js';

test('Verify MOCK_STORES contains all 4 candidate stores with valid coordinates', () => {
  assert.strictEqual(MOCK_STORES.length, 4);
  const ids = MOCK_STORES.map((s) => s.store_id);
  assert.deepStrictEqual(ids, ['STORE_A', 'STORE_B', 'STORE_C', 'STORE_D']);

  for (const s of MOCK_STORES) {
    assert.strictEqual(s.catchment_radius_m, 500.0);
    assert.ok(s.longitude >= 77.6 && s.longitude <= 77.7);
    assert.ok(s.latitude >= 12.9 && s.latitude <= 13.0);
    assert.ok(s.color.startsWith('#'));
  }
});

test('Verify MOCK_KPIS matches authoritative Week 3 cannibalization metrics', () => {
  assert.strictEqual(MOCK_KPIS.study_area_id, 'GEOPULSE_STUDY_AREA');
  assert.strictEqual(MOCK_KPIS.total_monitored_stores, 4);
  assert.strictEqual(MOCK_KPIS.total_membership_pings, 4051);
  assert.strictEqual(MOCK_KPIS.distinct_devices_observed_in_any_store, 350);
  assert.strictEqual(MOCK_KPIS.distinct_devices_visiting_single_store, 216);
  assert.strictEqual(MOCK_KPIS.distinct_devices_visiting_2_or_more_stores, 134);
  assert.strictEqual(MOCK_KPIS.multi_store_device_percentage, 38.29);
  assert.strictEqual(MOCK_KPIS.single_store_device_percentage, 61.71);
  assert.strictEqual(
    MOCK_KPIS.distinct_devices_visiting_single_store + MOCK_KPIS.distinct_devices_visiting_2_or_more_stores,
    MOCK_KPIS.distinct_devices_observed_in_any_store
  );
});

test('Verify MOCK_STORE_CANNIBALIZATION partitions exclusive and multi-store devices', () => {
  assert.strictEqual(MOCK_STORE_CANNIBALIZATION.length, 4);
  for (const s of MOCK_STORE_CANNIBALIZATION) {
    assert.strictEqual(s.exclusive_devices_store + s.multi_store_devices_store, s.distinct_devices_store);
    assert.ok(s.store_multi_visit_percentage >= 0.0 && s.store_multi_visit_percentage <= 100.0);
    assert.strictEqual(s.distinct_devices_observed_in_any_store, 350);
    assert.strictEqual(s.distinct_devices_visiting_2_or_more_stores, 134);
  }
});

test('Verify MOCK_PAIRWISE_OVERLAP contains all 6 unordered store pairs', () => {
  assert.strictEqual(MOCK_PAIRWISE_OVERLAP.length, 6);
  for (const p of MOCK_PAIRWISE_OVERLAP) {
    assert.ok(p.store_id_a < p.store_id_b);
    assert.ok(p.device_jaccard_index >= 0.0 && p.device_jaccard_index <= 1.0);
    assert.ok(p.overlap_coefficient >= 0.0 && p.overlap_coefficient <= 1.0);
    assert.ok(p.geometric_overlap_ratio >= 0.0 && p.geometric_overlap_ratio <= 1.0);
  }

  // STORE_A - STORE_B specific invariants
  const ab = MOCK_PAIRWISE_OVERLAP.find((p) => p.store_id_a === 'STORE_A' && p.store_id_b === 'STORE_B');
  assert.strictEqual(ab.lens_intersection_area_m2, 29518.22);
  assert.strictEqual(ab.shared_unique_devices, 53);
  assert.strictEqual(ab.total_shared_lens_pings, 95);
});

test('Verify MOCK_TRANSITIONS contains 12 ordered pairs with valid duration and speed', () => {
  assert.strictEqual(MOCK_TRANSITIONS.length, 12);
  for (const t of MOCK_TRANSITIONS) {
    assert.notStrictEqual(t.origin_store_id, t.destination_store_id);
    assert.ok(t.total_transitions > 0);
    assert.ok(t.mean_duration_minutes > 0.0 && t.mean_duration_minutes <= 60.0);
    assert.ok(t.mean_transit_speed_mps > 0.0 && t.mean_transit_speed_mps <= 15.0);
  }
});
