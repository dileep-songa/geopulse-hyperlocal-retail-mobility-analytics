import React, { useMemo } from 'react';
import { BarChart3, Clock, GitCompare, Zap, AlertCircle } from 'lucide-react';
import {
  buildStoreCompositionSeries,
  buildH3HourlyProfile,
  buildPairwiseOverlapSeries,
  buildTopTransitionsSeries,
} from '../utils/analyticsHelpers';

export default function AnalyticsInsights({
  stores = [],
  cannibalizationData = [],
  pairwiseOverlap = [],
  transitions = [],
  h3Indexed = null,
  h3Resolution = 9,
  h3Date = '2026-11-16',
  h3Hour = 9,
  h3Status = 'ready',
  selectedStore = null,
  onSelectStore,
  onSelectHour,
}) {
  const storeSeries = useMemo(
    () => buildStoreCompositionSeries(cannibalizationData, stores),
    [cannibalizationData, stores]
  );

  const h3Profile = useMemo(
    () =>
      buildH3HourlyProfile(h3Indexed, {
        resolution: h3Resolution,
        localDate: h3Date,
        selectedStore,
      }),
    [h3Indexed, h3Resolution, h3Date, selectedStore]
  );

  const overlapSeries = useMemo(
    () => buildPairwiseOverlapSeries(pairwiseOverlap, selectedStore),
    [pairwiseOverlap, selectedStore]
  );

  const transitionSeries = useMemo(
    () => buildTopTransitionsSeries(transitions, selectedStore, 6),
    [transitions, selectedStore]
  );

  if (storeSeries.length === 0 && overlapSeries.length === 0 && transitionSeries.length === 0) {
    return null;
  }

  return (
    <section
      id="analytics-insights"
      aria-label="Corridor mobility analytics insights"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight">
            Corridor Mobility &amp; Overlap Insights
          </h2>
          <p className="text-[11px] text-slate-400">
            Derived directly from synthetic mobility observations (<code className="font-mono">geopulse_synthetic_v1</code>) · Click stores or hours to cross-filter
          </p>
        </div>
        {selectedStore && (
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-teal-950/80 border border-teal-800/70 text-teal-200">
            Filtered: {selectedStore}
          </span>
        )}
      </div>

      {/* Row 1: Store Exposure Composition + 24-Hour H3 Diurnal Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card A: Store Device Composition */}
        <div className="gp-panel border border-slate-800 rounded-xl p-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-400" />
              <h3 className="text-sm font-semibold text-white">
                Catchment Device Composition
              </h3>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" />
                Exclusive
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                Multi-Store
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {storeSeries.map((item) => {
              const isSelected = selectedStore === item.storeId;
              const isDimmed = selectedStore !== null && !isSelected;
              return (
                <button
                  key={item.storeId}
                  type="button"
                  onClick={() => onSelectStore?.(isSelected ? null : item.storeId)}
                  aria-pressed={isSelected}
                  style={{ opacity: isDimmed ? 0.55 : 1 }}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-slate-900 border-teal-500'
                      : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-900/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-mono font-semibold text-white">
                        {item.storeId}
                      </span>
                      <span className="text-slate-400 hidden sm:inline text-[11px]">
                        {item.storeName}
                      </span>
                    </div>
                    <div className="font-sans tabular-nums text-[11px] flex items-center gap-2">
                      <span className="text-slate-300">
                        <strong className="text-white">{item.totalDevices}</strong> devices
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-teal-950/80 border border-teal-800/70 text-teal-300 font-semibold">
                        {item.multiVisitPct.toFixed(2)}% multi
                      </span>
                    </div>
                  </div>

                  {/* Stacked Horizontal Composition Bar */}
                  <div
                    className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden flex border border-slate-800"
                    role="img"
                    aria-label={`${item.storeId}: ${item.exclusiveDevices} exclusive devices, ${item.multiStoreDevices} multi-store devices`}
                  >
                    <div
                      className="bg-sky-400 h-full transition-all"
                      style={{ width: `${item.exclusiveWidthPct.toFixed(2)}%` }}
                      title={`Exclusive devices: ${item.exclusiveDevices}`}
                    />
                    <div
                      className="bg-amber-500 h-full transition-all"
                      style={{ width: `${item.multiWidthPct.toFixed(2)}%` }}
                      title={`Multi-store devices: ${item.multiStoreDevices}`}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-300 mt-1 tabular-nums">
                    <span>Exclusive: {item.exclusiveDevices} ({item.exclusivePct.toFixed(2)}%)</span>
                    <span>Multi-store: {item.multiStoreDevices} · Pings: {item.totalPings.toLocaleString()}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Card B: 24-Hour H3 Synthetic Mobility Profile */}
        <div className="gp-panel border border-slate-800 rounded-xl p-4 flex flex-col gap-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-300" />
              <h3 className="text-sm font-semibold text-white">
                24-Hour H3 Diurnal Profile (IST)
              </h3>
            </div>
            {h3Status === 'ready' ? (
              <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                Res {h3Resolution} · {h3Date} · {h3Profile.observedHoursCount}/24 active hrs
              </span>
            ) : (
              <span className="text-[11px] text-amber-300">H3 Unavailable</span>
            )}
          </div>

          {h3Status !== 'ready' ? (
            <div className="flex-1 flex items-center justify-center p-6 rounded-lg bg-slate-950/60 border border-slate-800 text-xs text-slate-300 gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                H3 hourly telemetry is unavailable for the current backend data source.
              </span>
            </div>
          ) : (
            <>
              {/* Compact Active Slot & Peak Telemetry Summary */}
              {(() => {
                const activeSlot = h3Profile.hours[Number(h3Hour)] || h3Profile.hours[0];
                const peakSlot = h3Profile.hours.reduce(
                  (best, cur) => (cur.totalPings > best.totalPings ? cur : best),
                  h3Profile.hours[0]
                );
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] tabular-nums">
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-400 whitespace-nowrap">Selected</span>
                      <span className="font-mono font-semibold text-cyan-300 whitespace-nowrap">
                        {activeSlot.label} · {activeSlot.totalPings.toLocaleString()}
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-400 whitespace-nowrap">Peak Hour</span>
                      <span className="font-mono font-semibold text-teal-300 whitespace-nowrap">
                        {peakSlot?.isObserved ? `${peakSlot.label} · ${peakSlot.totalPings.toLocaleString()}` : '—'}
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-400 whitespace-nowrap">Date Pings</span>
                      <span className="font-mono font-semibold text-white whitespace-nowrap">
                        {h3Profile.totalSlotPings.toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* 24-Bar Interactive Diurnal Histogram */}
              <div
                className="flex items-end gap-1 pt-3 pb-1 px-2 rounded-lg bg-slate-950/70 border border-slate-800/80 w-full min-w-0 flex-1"
                style={{ height: '196px' }}
                role="group"
                aria-label="24-hour H3 ping volume histogram"
              >
                {h3Profile.hours.map((slot) => {
                  const isActive = Number(h3Hour) === slot.hour;
                  const heightPct =
                    slot.isObserved && h3Profile.maxHourPings > 0
                      ? Math.max(8, Math.round((slot.totalPings / h3Profile.maxHourPings) * 100))
                      : 0;

                  return (
                    <button
                      key={slot.hour}
                      type="button"
                      onClick={() => onSelectHour?.(slot.hour)}
                      title={
                        slot.isObserved
                          ? `${slot.label} IST: ${slot.totalPings} synthetic pings across ${slot.observedCells} H3 cells`
                          : `${slot.label} IST: no_observation (0 pings)`
                      }
                      aria-label={`${slot.label} IST (${slot.isObserved ? `${slot.totalPings} pings` : 'no observation'})`}
                      aria-pressed={isActive}
                      style={{ height: '180px' }}
                      className={`flex-1 min-w-0 flex flex-col justify-end items-center gap-1 rounded py-1 transition-colors ${
                        isActive ? 'bg-slate-800/90 ring-1 ring-teal-500/60' : 'hover:bg-slate-900'
                      }`}
                    >
                      <div
                        className="w-full flex items-end justify-center px-0.5"
                        style={{ height: '152px' }}
                      >
                        {slot.isObserved ? (
                          <div
                            className={`w-full rounded-t transition-all ${
                              isActive ? 'bg-cyan-300' : 'bg-teal-500/80 hover:bg-teal-400'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        ) : (
                          <div className="w-full h-0.5 border-t border-dashed border-slate-500" />
                        )}
                      </div>
                      <span
                        aria-hidden="true"
                        className={`h-3.5 flex items-center justify-center text-[10px] font-mono tabular-nums ${
                          isActive
                            ? 'text-cyan-300 font-bold'
                            : slot.isObserved
                              ? 'text-slate-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {slot.hour % 3 === 0 ? (
                          String(slot.hour).padStart(2, '0')
                        ) : (
                          <span className="hidden sm:inline">
                            {String(slot.hour).padStart(2, '0')}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-teal-500/80 inline-block" />
                    Observed pings
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 border-t border-dashed border-slate-500 inline-block" />
                    <span><code className="font-mono">no_observation</code> (NULL ratios)</span>
                  </span>
                </div>
                <span className="text-slate-400">
                  Click bar to inspect hour on map
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Row 2: Pairwise Overlap Comparison + Top Directed Corridors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card C: Pairwise Overlap */}
        <div className="gp-panel border border-slate-800 rounded-xl p-4 space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitCompare className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">
                Pairwise Shared Devices &amp; Geometric Overlap
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              {overlapSeries.length} pairs
            </span>
          </div>

          <div className="space-y-2">
            {overlapSeries.map((p) => (
              <div key={p.pairKey} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-200">
                    <span>{p.storeA}</span>
                    <span className="text-slate-500">&harr;</span>
                    <span>{p.storeB}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-sans ${
                        p.isIntersecting
                          ? 'bg-emerald-950 border border-emerald-800 text-emerald-300'
                          : 'bg-slate-900 border border-slate-800 text-slate-400'
                      }`}
                    >
                      {p.isIntersecting ? `${p.gorPct.toFixed(2)}% GOR` : 'Disjoint (0.00% GOR)'}
                    </span>
                  </div>
                  <span className="text-slate-300 text-[11px]">
                    <strong className="text-amber-400">{p.sharedDevices}</strong> shared devices
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      p.isIntersecting ? 'bg-emerald-500' : 'bg-slate-600'
                    }`}
                    style={{ width: `${Math.max(4, p.sharedBarPct).toFixed(1)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Card D: Top Directed Transitions */}
        <div className="gp-panel border border-slate-800 rounded-xl p-4 space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">
                Top Directed Transition Corridors (&le; 60m)
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Top {transitionSeries.length} by count
            </span>
          </div>

          <div className="space-y-2">
            {transitionSeries.map((t) => (
              <div key={t.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-200">
                    <span>{t.originStoreId}</span>
                    <span className="text-amber-400">&rarr;</span>
                    <span>{t.destinationStoreId}</span>
                    {t.medianMinutes != null && (
                      <span className="text-[10px] font-sans text-slate-400">
                        ({t.medianMinutes.toFixed(2)}m med)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-300 flex items-center gap-2">
                    <span>
                      <strong className="text-white">{t.totalTransitions}</strong> events
                    </span>
                    {t.pctr60Pct != null && (
                      <span className="text-amber-300 font-semibold">
                        {t.pctr60Pct.toFixed(2)}% PCTR
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-900 overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full"
                    style={{ width: `${Math.max(4, t.barPct).toFixed(1)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
