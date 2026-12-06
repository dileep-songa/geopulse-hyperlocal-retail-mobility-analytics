/**
 * GeoPulse Frontend API Client.
 * Communicates with the FastAPI backend with explicit source transparency:
 * - When FastAPI reports data_source_mode='snowflake', queries retrieve live Snowflake data.
 * - When FastAPI reports data_source_mode='mock', queries retrieve deterministic synthetic data.
 * - If an endpoint fails, it throws an honest error instead of silently masquerading mock as live.
 */

const BASE_URL = "/api";
const inFlightRequests = new Map();

async function fetchJson(url, { deduplicate = true } = {}) {
  if (deduplicate && inFlightRequests.has(url)) {
    return inFlightRequests.get(url);
  }

  const reqPromise = (async () => {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      let errDetail = `Status ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.detail) errDetail = errJson.detail;
      } catch (_) {}
      throw new Error(`API Error on [${url}]: ${errDetail}`);
    }
    return await res.json();
  })();

  if (deduplicate) {
    inFlightRequests.set(url, reqPromise);
  }

  try {
    return await reqPromise;
  } finally {
    if (deduplicate) {
      inFlightRequests.delete(url);
    }
  }
}

export const api = {
  async getHealth(options = {}) {
    return fetchJson(`${BASE_URL}/health`, { deduplicate: options.deduplicate ?? false });
  },

  async getStores() {
    return fetchJson(`${BASE_URL}/stores`);
  },

  async getCannibalizationKPIs() {
    return fetchJson(`${BASE_URL}/kpis/cannibalization`);
  },

  async getStoreCannibalization(storeId = null) {
    const url = storeId
      ? `${BASE_URL}/analytics/store-cannibalization?store_id=${encodeURIComponent(storeId)}`
      : `${BASE_URL}/analytics/store-cannibalization`;
    return fetchJson(url);
  },

  async getPairwiseOverlap(storeId = null) {
    const url = storeId
      ? `${BASE_URL}/analytics/pairwise-overlap?store_id=${encodeURIComponent(storeId)}`
      : `${BASE_URL}/analytics/pairwise-overlap`;
    return fetchJson(url);
  },

  async getCrossCatchmentTransitions(originStoreId = null, destStoreId = null) {
    let url = `${BASE_URL}/analytics/cross-catchment-transitions`;
    const params = new URLSearchParams();
    if (originStoreId) params.append("origin_store_id", originStoreId);
    if (destStoreId) params.append("destination_store_id", destStoreId);
    if (params.toString()) url += `?${params.toString()}`;
    return fetchJson(url);
  },

  async getKeplerDatasets(storeId = null) {
    const url = storeId
      ? `${BASE_URL}/kepler/datasets?store_id=${encodeURIComponent(storeId)}`
      : `${BASE_URL}/kepler/datasets`;
    return fetchJson(url);
  },

  async getKeplerConfig() {
    return fetchJson(`${BASE_URL}/kepler/config`);
  },

  async getH3HourlyActivity({
    h3Resolution = null,
    localDate = null,
    hourOfDay = null,
    observedOnly = false,
  } = {}) {
    let url = `${BASE_URL}/analytics/h3-hourly`;
    const params = new URLSearchParams();
    if (h3Resolution !== null && h3Resolution !== undefined) {
      params.append("h3_resolution", String(h3Resolution));
    }
    if (localDate) {
      params.append("local_date", localDate);
    }
    if (hourOfDay !== null && hourOfDay !== undefined) {
      params.append("hour_of_day", String(hourOfDay));
    }
    if (observedOnly) {
      params.append("observed_only", "true");
    }
    if (params.toString()) {
      url += `?${params.toString()}`;
    }
    return fetchJson(url);
  },
};
