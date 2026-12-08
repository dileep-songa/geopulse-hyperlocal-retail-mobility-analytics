import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert';

import {
  MOCK_STORES,
  MOCK_KPIS,
  MOCK_STORE_CANNIBALIZATION,
  MOCK_PAIRWISE_OVERLAP,
  MOCK_TRANSITIONS,
} from '../src/data/mockData.js';
import {
  formatObservationTimestamp,
  formatObservationWindow,
} from '../src/utils/formatters.js';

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
  assert.strictEqual(ab.shared_unique_devices, 56);
  assert.strictEqual(ab.total_shared_lens_pings, 60);
});

test('Verify MOCK_TRANSITIONS contains 12 ordered pairs aligned with REST schema and invariants', () => {
  assert.strictEqual(MOCK_TRANSITIONS.length, 12);
  for (const t of MOCK_TRANSITIONS) {
    assert.notStrictEqual(t.origin_store_id, t.destination_store_id);
    assert.ok(t.origin_store_name && t.origin_store_name.startsWith('GeoPulse Coffee'));
    assert.ok(t.destination_store_name && t.destination_store_name.startsWith('GeoPulse Coffee'));
    assert.ok(t.total_origin_devices > 0);
    assert.ok(t.total_transitions > 0);
    assert.ok(t.unique_transitioning_devices_15m <= t.unique_transitioning_devices_30m);
    assert.ok(t.unique_transitioning_devices_30m <= t.unique_transitioning_devices_60m);
    assert.ok(t.unique_transitioning_devices_60m <= t.total_origin_devices);
    assert.strictEqual(t.pctr_60m, Number((t.unique_transitioning_devices_60m / t.total_origin_devices).toFixed(4)));
    assert.ok(t.median_transit_minutes > 0.0 && t.median_transit_minutes <= 60.0);
    assert.ok(t.mean_transit_speed_mps > 0.0 && t.mean_transit_speed_mps <= 15.0);
  }
});

test('Verify dynamic observation window timestamp formatting and timezone correctness', () => {
  // 1. Canonical MOCK_KPIS Snowflake-aligned IST bounds format to 8:00 AM – 6:52 AM IST
  assert.strictEqual(
    formatObservationWindow(
      MOCK_KPIS.observation_window_start_ist,
      MOCK_KPIS.observation_window_end_ist,
      MOCK_KPIS.observation_timezone
    ),
    '16 Nov 2026, 8:00 AM – 17 Nov 2026, 6:52 AM IST'
  );

  // 2. Regression: offset-less IST wall-clock strings preserve Asia/Kolkata time without shifting
  assert.strictEqual(
    formatObservationWindow(
      '2026-11-16 13:30:07',
      '2026-11-17 12:22:00',
      'Asia/Kolkata'
    ),
    '16 Nov 2026, 1:30 PM – 17 Nov 2026, 12:22 PM IST'
  );

  // 3. Explicit UTC ISO timestamps convert accurately into Asia/Kolkata (IST)
  assert.strictEqual(
    formatObservationWindow(
      '2026-11-16T02:30:07Z',
      '2026-11-17T01:22:00Z',
      'Asia/Kolkata'
    ),
    '16 Nov 2026, 8:00 AM – 17 Nov 2026, 6:52 AM IST'
  );

  // 3. Midnight hour formats as 12:xx AM rather than 0:xx AM
  assert.strictEqual(
    formatObservationTimestamp('2026-11-17 00:05:00', 'Asia/Kolkata'),
    '17 Nov 2026, 12:05 AM'
  );

  // 4. Null/empty timestamps degrade gracefully
  assert.strictEqual(formatObservationWindow(null, null, 'Asia/Kolkata'), 'Unavailable');
});

test('Verify dashboard removes Week 3 Milestone and preserves branding, provenance, disclaimer, and sans-serif CSS', () => {
  const appSrc = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const headerSrc = readFileSync(new URL('../src/components/Header.jsx', import.meta.url), 'utf8');
  const kpiSrc = readFileSync(new URL('../src/components/KPIBanner.jsx', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

  for (const src of [appSrc, headerSrc, kpiSrc]) {
    assert.ok(!src.includes('Week 3 Milestone'), 'Development stage label must not remain in UI');
  }

  assert.ok(appSrc.includes('GeoPulse · Hyper-Local Retail Mobility Analytics'));
  assert.ok(appSrc.includes('Candidate stores and pings are synthetic constructs (geopulse_synthetic_v1).'));
  assert.ok(appSrc.includes('Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization.'));
  assert.ok(appSrc.includes('formatObservationWindow('));
  assert.ok(kpiSrc.includes('formatObservationWindow('));
  assert.ok(cssSrc.includes('.font-sans'));
  assert.ok(cssSrc.includes('.tabular-nums'));
  assert.ok(cssSrc.includes('.bg-slate-900\\/95'));
  assert.ok(appSrc.includes('© CARTO') && appSrc.includes('© OpenStreetMap contributors'));
});

test('Audit all JSX/HTML utility class references against index.css definitions', () => {
  const cssSrc = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const definedClasses = new Set();
  for (const headerMatch of cssSrc.matchAll(/([^{};]+)\{/g)) {
    const selectors = headerMatch[1].split(/(?<!\\),/);
    for (const sel of selectors) {
      for (const clsMatch of sel.matchAll(/\.((?:[A-Za-z0-9_-]|\\.)+)/g)) {
        definedClasses.add(clsMatch[1].replace(/\\(.)/g, '$1'));
      }
    }
  }

  const componentUrls = [
    new URL('../index.html', import.meta.url),
    new URL('../src/App.jsx', import.meta.url),
    new URL('../src/components/Header.jsx', import.meta.url),
    new URL('../src/components/KPIBanner.jsx', import.meta.url),
    new URL('../src/components/FilterBar.jsx', import.meta.url),
    new URL('../src/components/H3TimeControls.jsx', import.meta.url),
    new URL('../src/components/KeplerMap.jsx', import.meta.url),
    new URL('../src/components/KeplerGlMap.jsx', import.meta.url),
    new URL('../src/components/CustomSvgMap.jsx', import.meta.url),
    new URL('../src/components/StoreTable.jsx', import.meta.url),
    new URL('../src/components/OverlapMatrix.jsx', import.meta.url),
    new URL('../src/components/TransitionsPanel.jsx', import.meta.url),
    new URL('../src/components/LoadingSpinner.jsx', import.meta.url),
    new URL('../src/components/ErrorBoundary.jsx', import.meta.url),
  ];

  const referencedClasses = new Set();
  const addTokens = (raw) => {
    for (const tok of raw.split(/\s+/)) {
      if (tok && /^-?[a-z0-9_:/[\]().,-]+$/i.test(tok) && !/^(kepler|vector)$/i.test(tok)) {
        referencedClasses.add(tok);
      }
    }
  };

  for (const fileUrl of componentUrls) {
    const txt = readFileSync(fileUrl, 'utf8');
    for (const m of txt.matchAll(/class(?:Name)?\s*=\s*"([^"]*)"/g)) {
      addTokens(m[1]);
    }
    for (const m of txt.matchAll(/className\s*=\s*\{/g)) {
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < txt.length && depth > 0) {
        if (txt[i] === '{') depth += 1;
        else if (txt[i] === '}') depth -= 1;
        i += 1;
      }
      const expr = txt.slice(start, i - 1);
      for (const qm of expr.matchAll(/'([^']*)'|"([^"]*)"/g)) {
        addTokens(qm[1] || qm[2] || '');
      }
      for (const tm of expr.matchAll(/`([^`]*)`/g)) {
        const stripped = tm[1].replace(/\$\{[^}]*\}/g, ' ');
        addTokens(stripped);
      }
    }
  }

  const missing = [...referencedClasses].filter((cls) => !definedClasses.has(cls)).sort();
  assert.deepStrictEqual(
    missing,
    [],
    `Missing CSS utility definitions in frontend/src/index.css: ${missing.join(', ')}`
  );
});
