import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import KeplerGl from '@kepler.gl/components';
import {
  addDataToMap,
  replaceDataInMap,
  layerConfigChange,
  layerVisConfigChange,
  loadMapStyleErr,
  onMapClick,
  updateMap,
  wrapTo,
} from '@kepler.gl/actions';
import { processGeojson, processRowObject } from '@kepler.gl/processors';
import { Map } from 'lucide-react';
import { CorridorSitesBar, MapDetailInspector } from './MapFeatureInspector';
import {
  GEOPULSE_MAP_ID,
  GEOPULSE_BASEMAP_STYLE_ID,
  GEOPULSE_H3_DATASET_META,
  enrichKeplerStoreFeatures,
  extractKeplerClickedDetails,
  buildH3DatasetEntry,
  buildKeplerDatasetEntries,
  buildKeplerMapConfig,
  getLayerVisibilityUpdates,
  getH3LayerResolutionUpdate,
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
  layerVisibility = { catchments: true, transitions: true, overlapLens: true, h3Hexagons: true },
  h3Slice = null,
  h3Enabled = false,
}) {
  const dispatch = useDispatch();
  const initializedRef = useRef(false);
  const lastGeoSignatureRef = useRef(null);
  const lastH3SignatureRef = useRef(null);
  const h3SyncInFlightRef = useRef(false);
  const mapContainerRef = useRef(null);
  const lastHandledClickRef = useRef(null);
  const suppressNullClickRef = useRef(false);
  const [mapSize, setMapSize] = useState({ width: 960, height: 540 });
  const [inspectedFeature, setInspectedFeature] = useState(null);

  const keplerState = useSelector((state) => state.keplerGl?.[GEOPULSE_MAP_ID]);
  const isKeplerRegistered = Boolean(keplerState);
  const visDatasets = keplerState?.visState?.datasets;
  const visLayers = keplerState?.visState?.layers;
  const visClicked = keplerState?.visState?.clicked;
  const basemapStatus = getBasemapDisplayStatus(keplerState?.mapStyle);

  const currentH3Signature = h3Enabled && h3Slice
    ? JSON.stringify({
        resolution: h3Slice.summary?.resolution,
        localDate: h3Slice.summary?.localDate,
        hourOfDay: h3Slice.summary?.hourOfDay,
        rowCount: h3Slice.rows?.length || 0,
        totalPings: h3Slice.summary?.totalPings || 0,
        selectedStore: selectedStore || null,
      })
    : 'disabled';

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

  useEffect(() => {
    return () => {
      initializedRef.current = false;
      lastGeoSignatureRef.current = null;
      lastH3SignatureRef.current = null;
      h3SyncInFlightRef.current = false;
    };
  }, []);

  // Load all datasets and configure Kepler layers + token-free Carto basemap on mount,
  // then synchronize store filters or hourly H3 slices via fast targeted replaceDataInMap calls.
  useEffect(() => {
    if (!keplerDatasets || !isKeplerRegistered) return;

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

    const h3Options = h3Enabled && h3Slice
      ? {
          h3Rows: h3Slice.rows,
          h3TemplateRow: h3Slice.templateRow,
          processRowObject,
        }
      : {};

    const geoSignature = JSON.stringify({
      selectedStore: selectedStore || null,
      hasVisitorTooltipData,
      storeCount: enrichedDatasets?.stores?.features?.length || 0,
    });

    const h3Signature = currentH3Signature;

    if (!initializedRef.current) {
      const entries = buildKeplerDatasetEntries(
        enrichedDatasets,
        selectedStore,
        processGeojson,
        { preserveStoreContext: true, ...h3Options }
      );
      if (entries.length === 0) return;

      const datasetsToLoad = entries.map(({ info, data }) => ({ info, data }));
      const config = buildKeplerMapConfig({
        layerVisibility,
        styleType: GEOPULSE_BASEMAP_STYLE_ID,
        includeVisitorTooltip: hasVisitorTooltipData,
        includeH3Layer: Boolean(h3Enabled && h3Slice),
        h3Resolution: h3Slice?.summary?.resolution || 9,
      });

      const dispatchResult = dispatch(
        wrapTo(
          GEOPULSE_MAP_ID,
          addDataToMap({
            datasets: datasetsToLoad,
            options: {
              centerMap: false,
              readOnly: false,
              keepExistingConfig: false,
            },
            config,
          })
        )
      );
      dispatch(
        wrapTo(
          GEOPULSE_MAP_ID,
          updateMap({
            latitude: 12.979,
            longitude: 77.640,
            zoom: 13.4,
            pitch: Boolean(h3Enabled && h3Slice) ? 45 : 15,
            bearing: Boolean(h3Enabled && h3Slice) ? 12 : 0,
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
      lastGeoSignatureRef.current = geoSignature;
      lastH3SignatureRef.current = h3Signature;
      return;
    }

    const geoChanged = lastGeoSignatureRef.current !== geoSignature;
    const h3Changed = h3Enabled && h3Slice && lastH3SignatureRef.current !== h3Signature;

    if (!geoChanged && !h3Changed) {
      return;
    }

    let cancelled = false;

    const syncDatasets = async () => {
      if (geoChanged) {
        const entries = buildKeplerDatasetEntries(
          enrichedDatasets,
          selectedStore,
          processGeojson,
          { preserveStoreContext: true, ...h3Options }
        );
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
          lastGeoSignatureRef.current = geoSignature;
          if (h3Changed) {
            lastH3SignatureRef.current = h3Signature;
          }
        }
        return;
      }

      if (h3Changed) {
        const h3Entry = buildH3DatasetEntry(
          h3Slice.rows,
          processRowObject,
          h3Slice.templateRow
        );
        if (h3Entry && !cancelled) {
          h3SyncInFlightRef.current = true;
          try {
            const hasH3Dataset = Boolean(
              keplerState?.visState?.datasets?.[GEOPULSE_H3_DATASET_META.id]
            );
            const h3Action = hasH3Dataset
              ? replaceDataInMap({
                  datasetToReplaceId: GEOPULSE_H3_DATASET_META.id,
                  datasetToUse: { info: h3Entry.info, data: h3Entry.data },
                  options: { keepExistingConfig: true, centerMap: false },
                })
              : addDataToMap({
                  datasets: [{ info: h3Entry.info, data: h3Entry.data }],
                  options: { keepExistingConfig: true, centerMap: false },
                  config: buildKeplerMapConfig({
                    layerVisibility,
                    styleType: GEOPULSE_BASEMAP_STYLE_ID,
                    includeVisitorTooltip: hasVisitorTooltipData,
                    includeH3Layer: true,
                    h3Resolution: h3Slice?.summary?.resolution || 9,
                  }),
                });
            const replaceResult = dispatch(wrapTo(GEOPULSE_MAP_ID, h3Action));
            if (replaceResult && typeof replaceResult.then === 'function') {
              await replaceResult;
            }
          } finally {
            h3SyncInFlightRef.current = false;
          }
        }
        if (!cancelled) {
          lastH3SignatureRef.current = h3Signature;
        }
      }
    };

    syncDatasets().catch((err) => {
      console.warn('Kepler.gl dataset sync warning:', err);
    });

    return () => {
      cancelled = true;
    };
  }, [keplerDatasets, isKeplerRegistered, cannibalizationData, selectedStore, dispatch, layerVisibility, h3Enabled, h3Slice]);

  // Synchronize FilterBar layer checkboxes and H3 resolution elevationScale with Kepler.gl Redux
  useEffect(() => {
    if (!initializedRef.current || !visLayers || !visDatasets) return;
    if (h3SyncInFlightRef.current || lastH3SignatureRef.current !== currentH3Signature) return;

    const updates = getLayerVisibilityUpdates(visLayers, layerVisibility);
    for (const { layer, isVisible } of updates) {
      if (visDatasets[layer.config?.dataId]) {
        dispatch(wrapTo(GEOPULSE_MAP_ID, layerConfigChange(layer, { isVisible })));
      }
    }

    if (h3Enabled && h3Slice?.summary?.resolution) {
      const resUpdate = getH3LayerResolutionUpdate(visLayers, h3Slice.summary.resolution);
      if (resUpdate && visDatasets[resUpdate.layer.config?.dataId]) {
        dispatch(
          wrapTo(
            GEOPULSE_MAP_ID,
            layerVisConfigChange(resUpdate.layer, resUpdate.visConfigChange)
          )
        );
      }
    }
  }, [visLayers, visDatasets, layerVisibility, h3Enabled, h3Slice?.summary?.resolution, currentH3Signature, dispatch]);

  // Track Kepler layer clicks to drive the corner detail inspector and store selection
  useEffect(() => {
    if (!visClicked) {
      if (lastHandledClickRef.current) {
        lastHandledClickRef.current = null;
        if (suppressNullClickRef.current) {
          suppressNullClickRef.current = false;
        } else {
          setInspectedFeature(null);
        }
      }
      return;
    }
    if (visClicked === lastHandledClickRef.current) return;
    lastHandledClickRef.current = visClicked;

    const details = extractKeplerClickedDetails(visClicked, visDatasets, {
      stores,
      cannibalizationData,
      h3Rows: h3Slice?.rows || [],
    });

    if (details?.isStoreMarker && details.id && onSelectStore) {
      const nextStore = selectedStore === details.id ? null : details.id;
      suppressNullClickRef.current = true;
      onSelectStore(nextStore);
      setInspectedFeature(nextStore ? details : null);
      return;
    }

    if (details) {
      setInspectedFeature(details);
    }
  }, [visClicked, visDatasets, stores, cannibalizationData, h3Slice?.rows, selectedStore, onSelectStore]);

  // Allow Escape to close the docked feature inspector cleanly
  useEffect(() => {
    if (!inspectedFeature) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setInspectedFeature(null);
        if (isKeplerRegistered) {
          dispatch(wrapTo(GEOPULSE_MAP_ID, onMapClick()));
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectedFeature, isKeplerRegistered, dispatch]);

  return (
    <div className="gp-panel border border-slate-800 rounded-xl overflow-hidden relative shadow-lg flex flex-col">
      {/* Compact Map Status & Context Header */}
      <div className="bg-slate-950/80 border-b border-slate-800/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs backdrop-blur-md z-10">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-white text-xs sm:text-sm flex items-center gap-1.5">
            <Map className="w-4 h-4 text-teal-400" />
            Kepler.gl Spatial View
          </span>
          <span className="text-[11px] bg-teal-950/80 border border-teal-800/70 px-2 py-0.5 rounded text-teal-200 font-medium">
            WebGL / deck.gl 3.2.6
          </span>
          <span className="text-[11px] bg-slate-900 border border-slate-700/80 px-2 py-0.5 rounded text-slate-300 font-medium">
            {basemapStatus.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-slate-300">
          <span className="text-[11px] font-mono tabular-nums hidden sm:inline text-slate-400">
            12.9780°N, 77.6400°E
          </span>
          {h3Enabled && h3Slice?.summary && (
            <span className="text-[11px] bg-teal-950/90 border border-teal-800 px-2 py-0.5 rounded text-teal-200 font-mono font-medium">
              H3 Res {h3Slice.summary.resolution} • {h3Slice.summary.hourLabelIst}
            </span>
          )}
          <span className="text-[11px] bg-slate-900 border border-slate-700/80 px-2 py-0.5 rounded text-slate-200 font-medium">
            {selectedStore ? `Focus: ${selectedStore}` : 'Focus: All 4 Stores'}
          </span>
          <span className="text-[11px] bg-slate-900 border border-slate-700/80 px-2 py-0.5 rounded text-slate-300">
            {keplerState ? 'Synced' : 'Initializing...'}
          </span>
        </div>
      </div>

      {/* Store Legend & Quick Focus Strip */}
      <CorridorSitesBar
        stores={stores}
        selectedStore={selectedStore}
        onSelectStore={onSelectStore}
      />

      {/* Responsive Official KeplerGl Container */}
      <div
        ref={mapContainerRef}
        className="relative w-full"
        style={{ height: 'clamp(420px, 56vh, 560px)', minHeight: '420px' }}
      >
        <KeplerGl
          id={GEOPULSE_MAP_ID}
          mapboxApiAccessToken={MAPBOX_TOKEN}
          width={mapSize.width}
          height={mapSize.height}
        />
        {h3Enabled && layerVisibility?.h3Hexagons !== false && h3Slice?.summary?.isEmptyHour && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-lg bg-slate-950/90 border border-amber-700/60 text-amber-200 text-xs shadow-lg backdrop-blur-sm">
            No observation recorded at <span className="font-mono">{h3Slice.summary.hourLabelIst}</span> ({h3Slice.summary.localDate}) — 0 active H3 hexagons
          </div>
        )}
        <MapDetailInspector
          inspectedFeature={inspectedFeature}
          selectedStore={selectedStore}
          onSelectStore={onSelectStore}
          onClose={() => {
            setInspectedFeature(null);
            if (isKeplerRegistered) {
              dispatch(wrapTo(GEOPULSE_MAP_ID, onMapClick()));
            }
          }}
        />
      </div>

      {/* Basemap & Data Attribution Strip */}
      <div className="bg-slate-950/80 border-t border-slate-800/80 px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Basemap: Carto DarkMatter · Map data © OpenStreetMap contributors</span>
        <span>Hover for concise telemetry · Click feature for details · Sidebar top-left</span>
      </div>
    </div>
  );
}
