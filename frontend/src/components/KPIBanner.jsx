import React from 'react';
import { Users, Shuffle, PieChart, Clock, AlertCircle } from 'lucide-react';

export default function KPIBanner({ kpis }) {
  if (!kpis) return null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Distinct Devices */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Observed Devices</span>
            <Users className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">
            {kpis.distinct_devices_observed_in_any_store?.toLocaleString()}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Distinct devices observed in any candidate store catchment
          </p>
        </div>

        {/* KPI 2: Multi-Store Devices */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Multi-Store Visitors</span>
            <Shuffle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">
            {kpis.distinct_devices_visiting_2_or_more_stores?.toLocaleString()}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Devices active in ≥ 2 distinct store catchments
          </p>
        </div>

        {/* KPI 3: Multi-Store Percentage */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Multi-Store Rate</span>
            <PieChart className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400 font-mono">
            {kpis.multi_store_device_percentage?.toFixed(2)}%
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {kpis.distinct_devices_visiting_2_or_more_stores} / {kpis.distinct_devices_observed_in_any_store} devices
          </p>
        </div>

        {/* KPI 4: Single-Store Exclusives */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Exclusive Visitors</span>
            <Clock className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-purple-400 font-mono">
            {kpis.distinct_devices_visiting_single_store?.toLocaleString()}
            <span className="text-xs text-slate-400 ml-1.5 font-normal">
              ({kpis.single_store_device_percentage?.toFixed(2)}%)
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Devices strictly visiting a single store catchment
          </p>
        </div>
      </div>

      {/* Observation Window & Disclaimer Banner */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-lg px-4 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span>
            <strong className="text-slate-300">Observation Window:</strong>{" "}
            {kpis.observation_window_start_ist} — {kpis.observation_window_end_ist} ({kpis.observation_timezone})
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-amber-400/90 bg-amber-950/40 px-2 py-0.5 rounded border border-amber-800/40">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          <span>Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization.</span>
        </div>
      </div>
    </div>
  );
}
