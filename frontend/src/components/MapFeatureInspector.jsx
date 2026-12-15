import React from 'react';
import { X, Hexagon, ArrowRight, Crosshair, Filter } from 'lucide-react';
import { getStoreTooltipDetails, getTransitionStoreNames } from '../utils/mapHelpers.js';

export function CorridorSitesBar({ stores = [], selectedStore = null, onSelectStore }) {
  if (!Array.isArray(stores) || stores.length === 0) return null;

  return (
    <div
      className="bg-slate-950/60 border-b border-slate-800/80 px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
      aria-label="Store label legend and focus controls"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider mr-1">
          Corridor Sites
        </span>
        {stores.map((s) => {
          const isFocused = selectedStore === s.store_id;
          const isDimmed = selectedStore !== null && !isFocused;
          return (
            <button
              key={s.store_id}
              type="button"
              aria-pressed={isFocused}
              onClick={() => onSelectStore?.(isFocused ? null : s.store_id)}
              style={{ opacity: isDimmed ? 0.55 : 1 }}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md border transition-colors ${
                isFocused
                  ? 'bg-slate-800 border-teal-500 text-white font-semibold'
                  : 'bg-slate-900/90 border-slate-800 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: s.color }}
              />
              <span className="font-mono text-[11px] font-semibold text-white">
                {s.store_id}
              </span>
              <span className="text-[11px] text-slate-300 hidden sm:inline">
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
          className="px-2 py-1 rounded-md bg-teal-600 text-white text-[11px] font-medium hover:bg-teal-500 transition-colors"
        >
          Show All 4 Stores
        </button>
      )}
    </div>
  );
}

export function MapDetailInspector({
  inspectedFeature,
  selectedStore = null,
  onSelectStore,
  onClose,
}) {
  if (!inspectedFeature || !inspectedFeature.data) return null;

  const { type, data } = inspectedFeature;

  return (
    <aside
      role="region"
      aria-label="Selected map feature details"
      className="pointer-events-auto absolute bottom-3 left-3 right-3 sm:left-auto sm:w-72 z-30 bg-slate-900/95 border border-slate-700/80 rounded-xl p-3 text-xs shadow-2xl backdrop-blur-md space-y-2"
    >
      {type === 'store' && (() => {
        const details = getStoreTooltipDetails(data);
        if (!details) return null;
        const isFiltered = selectedStore === details.storeId;
        return (
          <>
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: details.color || '#14b8a6' }}
                />
                <div className="min-w-0">
                  <div className="font-semibold text-white text-xs truncate">
                    {details.storeName}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {details.storeId} · Candidate Catchment
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close feature details"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1 text-[11px] text-slate-300 tabular-nums">
              {details.visitorCount != null && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Unique Devices</span>
                  <span className="font-mono font-semibold text-cyan-300">
                    {details.visitorCount.toLocaleString()}
                  </span>
                </div>
              )}
              {details.exclusiveDevices != null && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Exclusive Devices</span>
                  <span className="font-mono font-semibold text-sky-400">
                    {details.exclusiveDevices.toLocaleString()}
                  </span>
                </div>
              )}
              {details.multiStoreVisitors != null && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Multi-Store Devices</span>
                  <span className="font-mono font-semibold text-amber-400">
                    {details.multiStoreVisitors.toLocaleString()}
                  </span>
                </div>
              )}
              {details.totalPings != null && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Total Pings</span>
                  <span className="font-mono font-semibold text-white">
                    {details.totalPings.toLocaleString()}
                  </span>
                </div>
              )}
              {details.catchmentRadiusM != null && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-400">Catchment Radius</span>
                  <span className="font-mono text-slate-200">
                    {details.catchmentRadiusM.toLocaleString()} m
                  </span>
                </div>
              )}
              {details.multiVisitPct != null && (
                <div className="flex justify-between gap-3 pt-1 border-t border-slate-800/80">
                  <span className="text-slate-400">Multi-Store Rate</span>
                  <span className="font-mono font-bold text-teal-300">
                    {Number(details.multiVisitPct).toFixed(2)}%
                  </span>
                </div>
              )}
              {details.latitude != null && details.longitude != null && (
                <div className="text-[10px] font-mono text-slate-400 pt-0.5">
                  {Number(details.latitude).toFixed(4)}°N, {Number(details.longitude).toFixed(4)}°E
                </div>
              )}
            </div>

            {onSelectStore && details.storeId && (
              <button
                type="button"
                onClick={() => onSelectStore(isFiltered ? null : details.storeId)}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors border ${
                  isFiltered
                    ? 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                    : 'bg-teal-600 border-teal-500 text-white hover:bg-teal-500'
                }`}
              >
                <Filter className="w-3 h-3" />
                <span>
                  {isFiltered ? 'Clear Filter (Show All 4)' : `Filter by ${details.storeId}`}
                </span>
              </button>
            )}
          </>
        );
      })()}

      {type === 'h3' && (
        <>
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <Hexagon className="w-4 h-4 text-teal-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-white text-xs truncate">
                  H3 Res {data.h3_resolution ?? 9} Cell
                </div>
                <div className="font-mono text-[10px] text-cyan-300 truncate">
                  {data.hex_id}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close feature details"
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1 text-[11px] text-slate-300 tabular-nums">
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Window (IST)</span>
              <span className="font-mono font-semibold text-white">
                {data.local_date} {data.hour_label_ist}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Pings / Devices</span>
              <span className="font-mono font-semibold text-teal-300">
                {data.total_pings ?? 0} / {data.distinct_devices ?? 0}
              </span>
            </div>
            {data.movement_summary && (
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Movement</span>
                <span className="font-mono text-slate-200">{data.movement_summary}</span>
              </div>
            )}
            {data.non_vehicular_share_display && (
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Non-Vehicular / Dwell</span>
                <span className="font-mono text-cyan-300">
                  {data.non_vehicular_share_display} / {data.stationary_dwell_ratio_display || '—'}
                </span>
              </div>
            )}
            {data.catchment_status_display && (
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Catchment</span>
                <span className="text-slate-200 text-right">{data.catchment_status_display}</span>
              </div>
            )}
            {data.serving_stores_display && (
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Serving Stores</span>
                <span className="font-mono text-slate-200 text-right">{data.serving_stores_display}</span>
              </div>
            )}
          </div>
        </>
      )}

      {type === 'transition' && (() => {
        const { originStoreName, destinationStoreName } = getTransitionStoreNames(data);
        return (
          <>
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ArrowRight className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-amber-300 text-xs truncate">
                    {originStoreName} → {destinationStoreName}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Directed Transition (&le; 60m)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close feature details"
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1 text-[11px] text-slate-300 tabular-nums">
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Transitions</span>
                <span className="font-mono font-semibold text-white">
                  {data.total_transitions}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">60m PCTR</span>
                <span className="font-mono font-semibold text-amber-400">
                  {data.pctr_60m != null ? `${(Number(data.pctr_60m) * 100).toFixed(2)}%` : '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Median Duration</span>
                <span className="font-mono text-slate-200">
                  {data.median_transit_minutes != null ? `${data.median_transit_minutes} min` : '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Mean Speed</span>
                <span className="font-mono text-slate-200">
                  {data.mean_transit_speed_mps != null ? `${data.mean_transit_speed_mps} m/s` : '—'}
                </span>
              </div>
            </div>
          </>
        );
      })()}

      {type === 'lens' && (
        <>
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Crosshair className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-emerald-300 text-xs truncate">
                  Overlap Lens: {data.pair_id}
                </div>
                <div className="text-[10px] text-slate-400">
                  Geometric Catchment Intersection
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close feature details"
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1 text-[11px] text-slate-300 tabular-nums">
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Lens Area</span>
              <span className="font-mono font-semibold text-emerald-400">
                {data.lens_intersection_area_m2 != null
                  ? `${Number(data.lens_intersection_area_m2).toLocaleString()} m²`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">GOR (Area Ratio)</span>
              <span className="font-mono font-semibold text-white">
                {data.geometric_overlap_ratio != null
                  ? `${(Number(data.geometric_overlap_ratio) * 100).toFixed(2)}%`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Shared Devices</span>
              <span className="font-mono font-semibold text-amber-400">
                {data.shared_unique_devices ?? '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Shared Lens Pings</span>
              <span className="font-mono text-slate-200">
                {data.total_shared_lens_pings ?? '—'}
              </span>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
