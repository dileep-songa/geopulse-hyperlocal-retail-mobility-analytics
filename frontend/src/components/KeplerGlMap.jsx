import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import KeplerGl from '@kepler.gl/components';
import {
  addDataToMap,
  replaceDataInMap,
  layerConfigChange,
  loadMapStyleErr,
  wrapTo,
} from '@kepler.gl/actions';
import { processGeojson } from '@kepler.gl/processors';
import { Map } from 'lucide-react';
import {
  GEOPULSE_MAP_ID,
  GEOPULSE_BASEMAP_STYLE_ID,
  enrichKeplerStoreFeatures,
  buildKeplerDatasetEntries,
  buildKeplerMapConfig,
  getLayerVisibilityUpdates,
  computeResponsiveMapSize,
  getBasemapDisplayStatus,
} from '../utils/mapHelpers.js';

// Token-free Carto DarkMatter basemap is used by default; optional env override supported
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';

export default function KeplerGlMap({
  stores = [],
  cannibalizationData = [],
  keplerDatasets,
  selectedStore = null,
  onSelectStore,
  layerVisibility = { catchments: true, transitions: true, overlapLens: true },
}) {
  const dispatch = useDispatch();
  const initializedRef = useRef(false);
  const lastDatasetSignatureRef = useRef(null);
  const mapContainerRef = useRef(null);
  const [mapSize, setMapSize] = useState({ width: 960, height: 540 });

  const keplerState = useSelector((state) => state.keplerGl?.[GEOPULSE_MAP_ID]);
  const visLayers = keplerState?.visState?.layers;
  const basemapStatus = getBasemapDisplayStatus(keplerState?.mapStyle);

  // Measure map viewport responsively using ResizeObserver with window resize fallback
  useEffect(() => {
    const node = mapContainerRef.current;
    if (!node) return undefined;

    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      setMapSize((prev) => computeResponsiveMapSize(rect, prev));
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry?.contentRect) {
          setMapSize((prev) => computeResponsiveMapSize(entry.contentRect, prev));
        } else {
          updateSize();
        }
      });
      observer.observe(node);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Load all 5 datasets and configure 5 Kepler layers + token-free Carto basemap on mount,
  // then synchronize FilterBar store selections cleanly via replaceDataInMap
  useEffect(() => {
    if (!keplerDatasets) return;

    const enrichedDatasets = enrichKeplerStoreFeatures(
      keplerDatasets,
      cannibalizationData,
      selectedStore
    );

    const hasVisitorTooltipData = Boolean(
      enrichedDatasets?.stores?.features?.some(
        (f) => f?.properties?.distinct_devices_store != null
      )
    );

    const entries = buildKeplerDatasetEntries(
      enrichedDatasets,
      selectedStore,
      processGeojson,
      { preserveStoreContext: true }
    );
    if (entries.length === 0) return;

    const signature = JSON.stringify({
      selectedStore: selectedStore || null,
      hasVisitorTooltipData,
      counts: entries.map((e) => [e.info.id, e.data.rows.length]),
    });

    if (!initializedRef.current) {
      const datasetsToLoad = entries.map(({ info, data }) => ({ info, data }));
      const config = buildKeplerMapConfig({
        layerVisibility,
        styleType: GEOPULSE_BASEMAP_STYLE_ID,
        includeVisitorTooltip: hasVisitorTooltipData,
      });

      const dispatchResult = dispatch(
        wrapTo(
          GEOPULSE_MAP_ID,
          addDataToMap({
            datasets: datasetsToLoad,
            options: {
              centerMap: true,
              readOnly: false,
              keepExistingConfig: false,
            },
            config,
          })
        )
      );
      if (dispatchResult && typeof dispatchResult.catch === 'function') {
        dispatchResult.catch((err) => {
          dispatch(
            wrapTo(
              GEOPULSE_MAP_ID,
              loadMapStyleErr([GEOPULSE_BASEMAP_STYLE_ID], err)
            )
          );
        });
      }
      initializedRef.current = true;
      lastDatasetSignatureRef.current = signature;
      return;
    }

    if (lastDatasetSignatureRef.current === signature) {
      return;
    }

    let cancelled = false;

    const syncFilteredDatasets = async () => {
      for (const { info, data } of entries) {
        if (cancelled) return;
        const replaceResult = dispatch(
          wrapTo(
            GEOPULSE_MAP_ID,
            replaceDataInMap({
              datasetToReplaceId: info.id,
              datasetToUse: { info, data },
              options: { keepExistingConfig: true, centerMap: false },
            })
          )
        );
        if (replaceResult && typeof replaceResult.then === 'function') {
          await replaceResult;
        }
      }
      if (!cancelled) {
        lastDatasetSignatureRef.current = signature;
      }
    };

    syncFilteredDatasets().catch((err) => {
      console.warn('Kepler.gl dataset filter sync warning:', err);
    });

    return () => {
      cancelled = true;
    };
  }, [keplerDatasets, cannibalizationData, selectedStore, dispatch, layerVisibility]);

  // Synchronize FilterBar layer checkboxes with actual Kepler.gl Redux layer visibility
  useEffect(() => {
    if (!initializedRef.current || !visLayers) return;

    const updates = getLayerVisibilityUpdates(visLayers, layerVisibility);
    for (const { layer, isVisible } of updates) {
      dispatch(wrapTo(GEOPULSE_MAP_ID, layerConfigChange(layer, { isVisible })));
    }
  }, [visLayers, layerVisibility, dispatch]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden relative shadow-2xl flex flex-col">
      {/* Top Map Toolbar */}
      <div className="bg-slate-950/80 border-b border-slate-800/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs backdrop-blur-md z-10">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-white text-sm flex items-center gap-1.5">
            <Map className="w-4 h-4 text-emerald-400" />
            Official Kepler.gl Geospatial Intelligence View
          </span>
          <span className="text-xs bg-emerald-950 border border-emerald-800 px-2 py-0.5 rounded text-emerald-300 font-medium">
            KeplerGl v3.2.6 (WebGL / deck.gl Engine)
          </span>
          <span className="text-xs bg-slate-800 border border-slate-700 px-2 py-0.5 rounded text-slate-200 font-medium">
            {basemapStatus.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-slate-300">
          <span className="text-xs font-mono tabular-nums hidden sm:inline">
            Bengaluru Corridor: 12.9780°N, 77.6400°E
          </span>
          <span className="text-xs bg-slate-800 border border-slate-700 px-2 py-0.5 rounded text-slate-200 font-medium">
            {selectedStore ? `Focus: ${selectedStore}` : 'Focus: All 4 Stores'}
          </span>
          <span className="text-xs bg-slate-800 border border-slate-700 px-2 py-0.5 rounded text-slate-200 font-medium">
            {keplerState ? 'Redux Synced' : 'Initializing Store...'}
          </span>
        </div>
      </div>

      {/* Store Legend & Quick Focus Strip (always readable alongside WebGL map labels) */}
      {Array.isArray(stores) && stores.length > 0 && (
        <div
          className="bg-slate-900 border-b border-slate-800 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          aria-label="Store label legend and focus controls"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-300 font-semibold">Stores:</span>
            {stores.map((s) => {
              const isFocused = selectedStore === s.store_id;
              const isDimmed = selectedStore !== null && !isFocused;
              return (
                <button
                  key={s.store_id}
                  type="button"
                  onClick={() =>
                    onSelectStore?.(isFocused ? null : s.store_id)
                  }
                  style={{ opacity: isDimmed ? 0.65 : 1 }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors ${
                    isFocused
                      ? 'bg-slate-700 border-blue-500 text-white font-semibold'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="font-mono font-semibold text-white">
                    {s.store_id}
                  </span>
                  <span className="text-slate-200">
                    {s.store_name}
                  </span>
                </button>
              );
            })}
          </div>
          {selectedStore !== null && onSelectStore && (
            <button
              type="button"
              onClick={() => onSelectStore(null)}
              className="px-2.5 py-1 rounded-md bg-blue-600 text-white font-medium hover:bg-slate-700 transition-colors"
            >
              Show All 4 Stores
            </button>
          )}
        </div>
      )}

      {/* Responsive Official KeplerGl Container */}
      <div
        ref={mapContainerRef}
        className="relative w-full"
        style={{ height: 'clamp(440px, 60vh, 640px)', minHeight: '440px' }}
      >
        <KeplerGl
          id={GEOPULSE_MAP_ID}
          mapboxApiAccessToken={MAPBOX_TOKEN}
          width={mapSize.width}
          height={mapSize.height}
        />
      </div>
    </div>
  );
}
