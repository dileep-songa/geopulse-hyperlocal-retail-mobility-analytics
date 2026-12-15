/**
 * Pure analytical series builders for GeoPulse AnalyticsInsights.
 * All metrics are derived strictly from existing backend API state and
 * stores[].color metadata — zero hardcoded results or invented observations.
 */

const FALLBACK_STORE_COLOR = '#38bdf8';

export function buildStoreColorMap(stores = []) {
  const map = {};
  if (!Array.isArray(stores)) {
    return map;
  }
  for (const s of stores) {
    if (s?.store_id) {
      map[s.store_id] = s.color || FALLBACK_STORE_COLOR;
    }
  }
  return map;
}

export function buildStoreCompositionSeries(cannibalizationData = [], stores = []) {
  if (!Array.isArray(cannibalizationData) || cannibalizationData.length === 0) {
    return [];
  }
  const colorMap = buildStoreColorMap(stores);
  const maxDevices = Math.max(
    1,
    ...cannibalizationData.map((d) => Number(d?.distinct_devices_store) || 0)
  );

  return cannibalizationData.map((row) => {
    const storeId = row.store_id;
    const totalDevices = Number(row.distinct_devices_store) || 0;
    const exclusiveDevices = Number(row.exclusive_devices_store) || 0;
    const multiStoreDevices = Number(row.multi_store_devices_store) || 0;
    const totalPings = Number(row.total_pings) || 0;
    const multiVisitPct =
      row.store_multi_visit_percentage != null
        ? Number(row.store_multi_visit_percentage)
        : totalDevices > 0
          ? Number(((multiStoreDevices / totalDevices) * 100).toFixed(2))
          : 0;
    const exclusivePct =
      row.store_exclusive_device_percentage != null
        ? Number(row.store_exclusive_device_percentage)
        : totalDevices > 0
          ? Number(((exclusiveDevices / totalDevices) * 100).toFixed(2))
          : 0;

    return {
      storeId,
      storeName: row.store_name || storeId,
      color: colorMap[storeId] || FALLBACK_STORE_COLOR,
      totalDevices,
      exclusiveDevices,
      multiStoreDevices,
      totalPings,
      multiVisitPct,
      exclusivePct,
      exclusiveWidthPct: totalDevices > 0 ? (exclusiveDevices / totalDevices) * 100 : 0,
      multiWidthPct: totalDevices > 0 ? (multiStoreDevices / totalDevices) * 100 : 0,
      relativeVolumePct: (totalDevices / maxDevices) * 100,
    };
  });
}

export function buildH3HourlyProfile(
  h3Indexed,
  { resolution = 9, localDate = '2026-11-16', selectedStore = null } = {}
) {
  const emptyHours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    totalPings: 0,
    observedCells: 0,
    footprintCells: 0,
    status: 'no_observation',
    isObserved: false,
  }));

  if (!h3Indexed?.byKey) {
    return {
      hours: emptyHours,
      maxHourPings: 0,
      observedHoursCount: 0,
      totalSlotPings: 0,
    };
  }

  let totalSlotPings = 0;
  let observedHoursCount = 0;
  let maxHourPings = 0;

  const matchesStore = (row, storeId) => {
    const hStores = (row.observed_intersecting_store_ids_in_hour || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const dStores = (row.observed_intersecting_store_ids_in_local_date || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return hStores.includes(storeId) || dStores.includes(storeId);
  };

  const hours = Array.from({ length: 24 }, (_, hour) => {
    const slotKey = `${Number(resolution)}|${localDate}|${hour}`;
    const rawRows =
      h3Indexed.byKey instanceof Map
        ? h3Indexed.byKey.get(slotKey) || []
        : h3Indexed.byKey[slotKey] || [];
    const scopedRows = selectedStore
      ? rawRows.filter((r) => matchesStore(r, selectedStore))
      : rawRows;

    let hourPings = 0;
    let observedCells = 0;
    for (const r of scopedRows) {
      const p = Number(r.total_pings) || 0;
      hourPings += p;
      if (p > 0) {
        observedCells += 1;
      }
    }

    const isObserved = observedCells > 0;
    if (isObserved) {
      observedHoursCount += 1;
    }
    if (hourPings > maxHourPings) {
      maxHourPings = hourPings;
    }
    totalSlotPings += hourPings;

    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      totalPings: hourPings,
      observedCells,
      footprintCells: scopedRows.length,
      status: isObserved ? 'observed' : 'no_observation',
      isObserved,
    };
  });

  return {
    hours,
    maxHourPings,
    observedHoursCount,
    totalSlotPings,
  };
}

export function buildPairwiseOverlapSeries(pairwiseOverlap = [], selectedStore = null) {
  if (!Array.isArray(pairwiseOverlap) || pairwiseOverlap.length === 0) {
    return [];
  }
  const filtered = selectedStore
    ? pairwiseOverlap.filter(
        (p) => p.store_id_a === selectedStore || p.store_id_b === selectedStore
      )
    : pairwiseOverlap;

  const maxShared = Math.max(
    1,
    ...filtered.map((p) => Number(p?.shared_unique_devices) || 0)
  );

  return [...filtered]
    .sort((a, b) => {
      const areaDiff =
        (Number(b?.lens_intersection_area_m2) || 0) -
        (Number(a?.lens_intersection_area_m2) || 0);
      if (areaDiff !== 0) return areaDiff;
      return (Number(b?.shared_unique_devices) || 0) - (Number(a?.shared_unique_devices) || 0);
    })
    .map((p) => {
      const sharedDevices = Number(p.shared_unique_devices) || 0;
      const gorRatio = Number(p.geometric_overlap_ratio) || 0;
      const lensAreaM2 = Number(p.lens_intersection_area_m2) || 0;
      return {
        pairKey: `${p.store_id_a}_${p.store_id_b}`,
        storeA: p.store_id_a,
        storeB: p.store_id_b,
        lensAreaM2,
        isIntersecting: lensAreaM2 > 0,
        gorPct: Number((gorRatio * 100).toFixed(2)),
        sharedDevices,
        dji: p.device_jaccard_index != null ? Number(p.device_jaccard_index) : null,
        doc: p.overlap_coefficient != null ? Number(p.overlap_coefficient) : null,
        sharedBarPct: (sharedDevices / maxShared) * 100,
      };
    });
}

export function buildTopTransitionsSeries(
  transitions = [],
  selectedStore = null,
  limit = 6
) {
  if (!Array.isArray(transitions) || transitions.length === 0) {
    return [];
  }
  const filtered = selectedStore
    ? transitions.filter(
        (t) =>
          t.origin_store_id === selectedStore ||
          t.destination_store_id === selectedStore
      )
    : transitions;

  const sorted = [...filtered].sort(
    (a, b) => (Number(b?.total_transitions) || 0) - (Number(a?.total_transitions) || 0)
  );
  const sliced = sorted.slice(0, limit);
  const maxCount = Math.max(
    1,
    ...sliced.map((t) => Number(t?.total_transitions) || 0)
  );

  return sliced.map((t) => {
    const count = Number(t.total_transitions) || 0;
    const pctr60Pct = t.pctr_60m != null ? Number((t.pctr_60m * 100).toFixed(2)) : null;
    return {
      key: `${t.origin_store_id}_${t.destination_store_id}`,
      originStoreId: t.origin_store_id,
      destinationStoreId: t.destination_store_id,
      totalTransitions: count,
      pctr60Pct,
      medianMinutes:
        t.median_transit_minutes != null ? Number(t.median_transit_minutes) : null,
      barPct: (count / maxCount) * 100,
    };
  });
}
