/**
 * GeoPulse Frontend API Client.
 * Communicates with the FastAPI backend with seamless offline fallback.
 */

import {
  MOCK_STORES,
  MOCK_KPIS,
  MOCK_STORE_CANNIBALIZATION,
  MOCK_PAIRWISE_OVERLAP,
  MOCK_TRANSITIONS,
  MOCK_KEPLER_DATASETS,
} from "../data/mockData";

const BASE_URL = "/api";

async function safeFetch(url, fallbackData) {
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      console.warn(`API [${url}] returned status ${res.status}. Using verified fallback data.`);
      return { data: fallbackData, source: "mock-fallback" };
    }
    const data = await res.json();
    return { data, source: "live-api" };
  } catch (err) {
    console.info(`API [${url}] unreachable (${err.message}). Using verified fallback data.`);
    return { data: fallbackData, source: "mock-fallback" };
  }
}

export const api = {
  async getStores() {
    return safeFetch(`${BASE_URL}/stores`, MOCK_STORES);
  },

  async getCannibalizationKPIs() {
    return safeFetch(`${BASE_URL}/kpis/cannibalization`, MOCK_KPIS);
  },

  async getStoreCannibalization(storeId = null) {
    const url = storeId
      ? `${BASE_URL}/analytics/store-cannibalization?store_id=${storeId}`
      : `${BASE_URL}/analytics/store-cannibalization`;
    const fallback = storeId
      ? MOCK_STORE_CANNIBALIZATION.filter((s) => s.store_id === storeId)
      : MOCK_STORE_CANNIBALIZATION;
    return safeFetch(url, fallback);
  },

  async getPairwiseOverlap(storeId = null) {
    const url = storeId
      ? `${BASE_URL}/analytics/pairwise-overlap?store_id=${storeId}`
      : `${BASE_URL}/analytics/pairwise-overlap`;
    const fallback = storeId
      ? MOCK_PAIRWISE_OVERLAP.filter((p) => p.store_id_a === storeId || p.store_id_b === storeId)
      : MOCK_PAIRWISE_OVERLAP;
    return safeFetch(url, fallback);
  },

  async getCrossCatchmentTransitions(originStoreId = null, destStoreId = null) {
    let url = `${BASE_URL}/analytics/cross-catchment-transitions`;
    const params = new URLSearchParams();
    if (originStoreId) params.append("origin_store_id", originStoreId);
    if (destStoreId) params.append("destination_store_id", destStoreId);
    if (params.toString()) url += `?${params.toString()}`;

    let fallback = MOCK_TRANSITIONS;
    if (originStoreId) fallback = fallback.filter((t) => t.origin_store_id === originStoreId);
    if (destStoreId) fallback = fallback.filter((t) => t.destination_store_id === destStoreId);
    return safeFetch(url, fallback);
  },

  async getKeplerDatasets(storeId = null) {
    const url = storeId
      ? `${BASE_URL}/kepler/datasets?store_id=${storeId}`
      : `${BASE_URL}/kepler/datasets`;
    return safeFetch(url, MOCK_KEPLER_DATASETS);
  },

  async getKeplerConfig() {
    return safeFetch(`${BASE_URL}/kepler/config`, null);
  },
};
