/**
 * Week 4 Uber H3 spatial-temporal data helpers, h3-js v3 geometry wrappers,
 * fast hourly indexing, and honest no_observation vs unserved formatting.
 */

import {
  h3IsValid,
  h3GetResolution,
  h3ToGeoBoundary,
  h3ToGeo,
} from 'h3-js';

export const DEFAULT_H3_RESOLUTION = 9;
export const DEFAULT_H3_DATE = '2026-11-16';
export const DEFAULT_H3_HOUR = 9;
export const SUPPORTED_H3_RESOLUTIONS = [9, 10];

const EMPTY_H3_TEMPLATE_ROW = {
  h3_resolution: 9,
  hex_id: '8961892522fffff',
  local_date: DEFAULT_H3_DATE,
  hour_of_day: DEFAULT_H3_HOUR,
  hour_label_ist: '09:00 IST',
  utc_hour_bucket: '2026-11-16T03:30:00Z',
  ist_hour_bucket: '2026-11-16T09:00:00+05:30',
  total_pings: 0,
  distinct_devices: 0,
  stationary_dwell_pings: 0,
  pedestrian_pings: 0,
  vehicular_pings: 0,
  non_vehicular_share: null,
  stationary_dwell_ratio: null,
  non_vehicular_share_display: 'No observation',
  stationary_dwell_ratio_display: 'No observation',
  movement_summary: '0 stationary / 0 pedestrian / 0 vehicular',
  observed_overlapping_store_count_in_hour: 0,
  observed_intersecting_store_ids_in_hour: '',
  observed_catchment_status_in_hour: 'no_observation',
  catchment_status_display: 'No observation (empty telemetry window)',
  serving_stores_display: 'None',
  observed_overlapping_store_count_in_local_date: 0,
  observed_intersecting_store_ids_in_local_date: '',
  observed_catchment_status_in_local_date: 'unserved',
  is_empty_cell: true,
};

export function getH3TemplateRow() {
  return { ...EMPTY_H3_TEMPLATE_ROW };
}

export function isValidH3Index(hexId, expectedResolution = null) {
  if (typeof hexId !== 'string' || !hexId.trim()) {
    return false;
  }
  if (!h3IsValid(hexId)) {
    return false;
  }
  if (expectedResolution !== null && expectedResolution !== undefined) {
    return h3GetResolution(hexId) === Number(expectedResolution);
  }
  return true;
}

export function getH3ResolutionOf(hexId) {
  if (!isValidH3Index(hexId)) {
    return null;
  }
  return h3GetResolution(hexId);
}

/**
 * Return closed/open GeoJSON [lng, lat] polygon vertices for an H3 cell using h3-js v3.
 */
export function getH3BoundaryLngLat(hexId) {
  if (!isValidH3Index(hexId)) {
    return [];
  }
  return h3ToGeoBoundary(hexId, true);
}

export function getH3CenterLatLng(hexId) {
  if (!isValidH3Index(hexId)) {
    return null;
  }
  return h3ToGeo(hexId);
}

export function formatIstHourLabel(hourOfDay) {
  const safeHour = Math.max(0, Math.min(23, Number(hourOfDay) || 0));
  return `${String(safeHour).padStart(2, '0')}:00 IST`;
}

export function formatH3SharePct(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'No observation';
  }
  return `${(Number(value) * 100).toFixed(1)}%`;
}

export function formatCatchmentStatusLabel(row) {
  const status = row?.observed_catchment_status_in_hour;
  if (status === 'no_observation') {
    const dateStatus = row?.observed_catchment_status_in_local_date;
    return dateStatus && dateStatus !== 'unserved'
      ? `No observation in hour (${dateStatus} cell on date)`
      : 'No observation (empty telemetry window)';
  }
  if (status === 'unserved') {
    return 'Unserved observed cell (outside 500m catchments)';
  }
  if (status === 'exclusive') {
    return 'Exclusive catchment';
  }
  if (status === 'multi') {
    return `Overlapping catchments (${row?.observed_overlapping_store_count_in_hour || 2} stores)`;
  }
  return status || 'Unknown';
}

export function enrichH3RowForDisplay(row) {
  if (!row || !isValidH3Index(row.hex_id, row.h3_resolution)) {
    return null;
  }
  const totalPings = Number(row.total_pings) || 0;
  const isEmpty = totalPings === 0 || row.observed_catchment_status_in_hour === 'no_observation';
  const dwell = Number(row.stationary_dwell_pings) || 0;
  const ped = Number(row.pedestrian_pings) || 0;
  const veh = Number(row.vehicular_pings) || 0;
  const hourStores = row.observed_intersecting_store_ids_in_hour || '';
  const dateStores = row.observed_intersecting_store_ids_in_local_date || '';
  const servingDisplay = hourStores
    ? hourStores.split(',').join(', ')
    : dateStores
      ? `None in hour (${dateStores.split(',').join(', ')} on date)`
      : 'Unserved (outside 500m catchments)';

  return {
    ...row,
    h3_resolution: Number(row.h3_resolution),
    hour_of_day: Number(row.hour_of_day),
    total_pings: totalPings,
    distinct_devices: Number(row.distinct_devices) || 0,
    stationary_dwell_pings: dwell,
    pedestrian_pings: ped,
    vehicular_pings: veh,
    non_vehicular_share: isEmpty || row.non_vehicular_share == null ? null : Number(row.non_vehicular_share),
    stationary_dwell_ratio:
      isEmpty || row.stationary_dwell_ratio == null ? null : Number(row.stationary_dwell_ratio),
    hour_label_ist: formatIstHourLabel(row.hour_of_day),
    movement_summary: `${dwell} stationary / ${ped} pedestrian / ${veh} vehicular`,
    non_vehicular_share_display: isEmpty ? 'No observation' : formatH3SharePct(row.non_vehicular_share),
    stationary_dwell_ratio_display: isEmpty ? 'No observation' : formatH3SharePct(row.stationary_dwell_ratio),
    catchment_status_display: formatCatchmentStatusLabel(row),
    serving_stores_display: servingDisplay,
    is_empty_cell: isEmpty,
  };
}

/**
 * Index H3 hourly rows in O(N) once so slider scrubs slice any (res, date, hour) in O(1).
 */
export function indexH3HourlyRows(rows = []) {
  const byKey = new Map();
  const resSet = new Set();
  const dateSetByRes = new Map();
  const observedHoursByResDate = new Map();
  let templateRow = null;

  for (const rawRow of rows || []) {
    if (!rawRow || !isValidH3Index(rawRow.hex_id, rawRow.h3_resolution)) {
      continue;
    }
    const res = Number(rawRow.h3_resolution);
    const date = String(rawRow.local_date || '');
    const hour = Number(rawRow.hour_of_day);
    if (!date || !Number.isInteger(hour) || hour < 0 || hour > 23) {
      continue;
    }

    const enriched = enrichH3RowForDisplay(rawRow);
    if (!enriched) {
      continue;
    }
    if (!templateRow) {
      templateRow = enriched;
    }

    const key = `${res}|${date}|${hour}`;
    if (!byKey.has(key)) {
      byKey.set(key, []);
    }
    byKey.get(key).push(enriched);

    resSet.add(res);
    if (!dateSetByRes.has(res)) {
      dateSetByRes.set(res, new Set());
    }
    dateSetByRes.get(res).add(date);

    const rdKey = `${res}|${date}`;
    if (!observedHoursByResDate.has(rdKey)) {
      observedHoursByResDate.set(rdKey, new Set());
    }
    if (enriched.total_pings > 0) {
      observedHoursByResDate.get(rdKey).add(hour);
    }
  }

  const resolutions = Array.from(resSet).sort((a, b) => a - b);
  const datesByResolution = {};
  for (const [res, dates] of dateSetByRes.entries()) {
    datesByResolution[res] = Array.from(dates).sort();
  }
  const observedHoursMap = {};
  for (const [rdKey, hours] of observedHoursByResDate.entries()) {
    observedHoursMap[rdKey] = Array.from(hours).sort((a, b) => a - b);
  }

  return {
    byKey,
    resolutions,
    datesByResolution,
    observedHoursMap,
    templateRow: templateRow || getH3TemplateRow(),
    totalIndexedRows: rows?.length || 0,
  };
}

function rowMatchesStore(row, selectedStore) {
  if (!selectedStore) {
    return true;
  }
  const hourStores = row.observed_intersecting_store_ids_in_hour
    ? row.observed_intersecting_store_ids_in_hour.split(',').filter(Boolean)
    : [];
  const dateStores = row.observed_intersecting_store_ids_in_local_date
    ? row.observed_intersecting_store_ids_in_local_date.split(',').filter(Boolean)
    : [];
  return hourStores.includes(selectedStore) || dateStores.includes(selectedStore);
}

/**
 * Slice a single (resolution, localDate, hourOfDay) view and compute honest telemetry metrics.
 */
export function sliceH3HourlyFrame(
  indexed,
  {
    resolution = DEFAULT_H3_RESOLUTION,
    localDate = DEFAULT_H3_DATE,
    hourOfDay = DEFAULT_H3_HOUR,
    selectedStore = null,
    includeZeroObservation = false,
  } = {}
) {
  const safeRes = SUPPORTED_H3_RESOLUTIONS.includes(Number(resolution))
    ? Number(resolution)
    : DEFAULT_H3_RESOLUTION;
  const safeHour = Math.max(0, Math.min(23, Number(hourOfDay) || 0));
  const key = `${safeRes}|${localDate}|${safeHour}`;
  const rawSlotRows = indexed?.byKey?.get(key) || [];
  const storeFilteredRows = selectedStore
    ? rawSlotRows.filter((r) => rowMatchesStore(r, selectedStore))
    : rawSlotRows;

  let observedCells = 0;
  let emptyCells = 0;
  let totalPings = 0;
  let cellHourDevicesSum = 0;
  let stationaryDwellPings = 0;
  let pedestrianPings = 0;
  let vehicularPings = 0;
  let unservedObservedCells = 0;
  let exclusiveObservedCells = 0;
  let multiObservedCells = 0;
  let maxCellPings = 0;

  const visibleRows = [];
  for (const row of storeFilteredRows) {
    if (row.total_pings > 0) {
      observedCells += 1;
      totalPings += row.total_pings;
      cellHourDevicesSum += row.distinct_devices;
      stationaryDwellPings += row.stationary_dwell_pings;
      pedestrianPings += row.pedestrian_pings;
      vehicularPings += row.vehicular_pings;
      if (row.total_pings > maxCellPings) {
        maxCellPings = row.total_pings;
      }
      if (row.observed_catchment_status_in_hour === 'unserved') {
        unservedObservedCells += 1;
      } else if (row.observed_catchment_status_in_hour === 'exclusive') {
        exclusiveObservedCells += 1;
      } else if (row.observed_catchment_status_in_hour === 'multi') {
        multiObservedCells += 1;
      }
      visibleRows.push(row);
    } else {
      emptyCells += 1;
      if (includeZeroObservation) {
        visibleRows.push(row);
      }
    }
  }

  const nonVehicularShare =
    totalPings > 0 ? (stationaryDwellPings + pedestrianPings) / totalPings : null;
  const stationaryDwellRatio =
    totalPings > 0 ? stationaryDwellPings / totalPings : null;

  return {
    rows: visibleRows,
    allSlotRows: storeFilteredRows,
    templateRow: indexed?.templateRow || getH3TemplateRow(),
    summary: {
      resolution: safeRes,
      localDate,
      hourOfDay: safeHour,
      hourLabelIst: formatIstHourLabel(safeHour),
      totalCellsInFootprint: storeFilteredRows.length,
      observedCells,
      emptyCells,
      totalPings,
      cellHourDevicesSum,
      stationaryDwellPings,
      pedestrianPings,
      vehicularPings,
      nonVehicularShare,
      stationaryDwellRatio,
      nonVehicularShareDisplay: formatH3SharePct(nonVehicularShare),
      stationaryDwellRatioDisplay: formatH3SharePct(stationaryDwellRatio),
      unservedObservedCells,
      exclusiveObservedCells,
      multiObservedCells,
      maxCellPings,
      isEmptyHour: observedCells === 0,
    },
  };
}

export function stepH3Hour(hourOfDay, delta = 1) {
  const current = Math.max(0, Math.min(23, Number(hourOfDay) || 0));
  return (current + delta + 24) % 24;
}

/**
 * Pick best initial observed hour for a (resolution, localDate) if caller resets or changes date.
 */
export function getPreferredHourForDate(indexed, resolution, localDate, fallbackHour = DEFAULT_H3_HOUR) {
  const rdKey = `${resolution}|${localDate}`;
  const observed = indexed?.observedHoursMap?.[rdKey] || [];
  if (observed.length === 0) {
    return fallbackHour;
  }
  return observed.includes(DEFAULT_H3_HOUR) ? DEFAULT_H3_HOUR : observed[0];
}
