import React from 'react';
import { Users, Shuffle, PieChart, Compass, Clock } from 'lucide-react';
import { formatObservationWindow } from '../utils/formatters';

export function isCanonicalSyntheticDataset(kpis) {
  return Boolean(
    kpis &&
      kpis.data_provenance === 'geopulse_synthetic_v1' &&
      kpis.study_area_id === 'GEOPULSE_STUDY_AREA' &&
      Number(kpis.total_monitored_stores) === 4 &&
      Number(kpis.total_membership_pings) === 4051 &&
      Number(kpis.distinct_devices_observed_in_any_store) === 350 &&
      Number(kpis.distinct_devices_visiting_single_store) === 216 &&
      Number(kpis.distinct_devices_visiting_2_or_more_stores) === 134
  );
}

export default function KPIBanner({ kpis }) {
  if (!kpis) return null;

  const isCanonicalSynthetic = isCanonicalSyntheticDataset(kpis);
  const formattedWindow = formatObservationWindow(
    kpis.observation_window_start_ist,
    kpis.observation_window_end_ist,
    kpis.observation_timezone
  );

  return (
    <section aria-label="Study-area synthetic mobility KPIs" className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* KPI 1: Catchment-Reached Devices */}
        <div className="gp-panel border border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Catchment-Reached Devices
            </div>
            <div className="text-2xl font-bold text-white font-sans tabular-nums tracking-tight mt-0.5">
              {kpis.distinct_devices_observed_in_any_store?.toLocaleString()}
              {isCanonicalSynthetic && (
                <span className="text-xs font-medium text-slate-300 ml-1.5">
                  of 500 generated devices
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {isCanonicalSynthetic
                ? '150 generated devices not observed in any candidate 500 m catchment'
                : 'Distinct devices observed in candidate 500 m catchments'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300 shrink-0">
            <Users className="w-4 h-4" />
          </div>
        </div>

        {/* KPI 2: Multi-Store Devices */}
        <div className="gp-panel border border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Multi-Store Devices
            </div>
            <div className="text-2xl font-bold text-white font-sans tabular-nums tracking-tight mt-0.5">
              {kpis.distinct_devices_visiting_2_or_more_stores?.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Active in &ge; 2 candidate catchments (of {kpis.distinct_devices_observed_in_any_store} reached)
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-amber-400 shrink-0">
            <Shuffle className="w-4 h-4" />
          </div>
        </div>

        {/* KPI 3: Multi-Store Rate */}
        <div className="gp-panel border border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Multi-Store Rate
            </div>
            <div className="text-2xl font-bold text-teal-300 font-sans tabular-nums tracking-tight mt-0.5">
              {kpis.multi_store_device_percentage != null
                ? `${kpis.multi_store_device_percentage.toFixed(2)}%`
                : '—'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              {kpis.distinct_devices_visiting_2_or_more_stores} multi-store + {kpis.distinct_devices_visiting_single_store} exclusive = {kpis.distinct_devices_observed_in_any_store}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-teal-400 shrink-0">
            <PieChart className="w-4 h-4" />
          </div>
        </div>

        {/* KPI 4: Exclusive Devices */}
        <div className="gp-panel border border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Exclusive Devices
            </div>
            <div className="text-2xl font-bold text-sky-400 font-sans tabular-nums tracking-tight mt-0.5">
              {kpis.distinct_devices_visiting_single_store?.toLocaleString()}
              <span className="text-xs text-slate-300 ml-1.5 font-medium">
                ({kpis.single_store_device_percentage != null
                  ? `${kpis.single_store_device_percentage.toFixed(2)}%`
                  : '—'})
              </span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Single-catchment only ({kpis.distinct_devices_visiting_single_store} of {kpis.distinct_devices_observed_in_any_store} reached)
            </div>
          </div>
          <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-sky-400 shrink-0">
            <Compass className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Slim Observation Window Strip */}
      <div className="bg-slate-900/70 border border-slate-800/80 rounded-lg px-3.5 py-2 flex items-center gap-2 text-xs text-slate-300">
        <Clock className="w-3.5 h-3.5 text-teal-400 shrink-0" />
        <span>
          <strong className="text-slate-200 font-semibold">Observation Window:</strong>{' '}
          <span className="font-medium text-white tabular-nums">{formattedWindow}</span>
        </span>
      </div>
    </section>
  );
}
