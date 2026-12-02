import React from 'react';
import { MapPin, ShieldCheck, Activity, Database } from 'lucide-react';

export default function Header({ dataSource }) {
  return (
    <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="bg-blue-600/20 p-2.5 rounded-xl border border-blue-500/30 text-blue-400">
          <MapPin className="w-6 h-6" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">GeoPulse</h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800 font-medium">
              Spatial Intelligence Dashboard
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5 leading-snug">
            Hyper-Local Retail Mobility Analytics — Cannibalization & Kepler.gl Spatial Intelligence
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
          <Database className="w-3.5 h-3.5 text-slate-400" />
          <span>Source:</span>
          {dataSource === 'snowflake-live' ? (
            <span className="font-semibold text-emerald-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              SNOWFLAKE LIVE
            </span>
          ) : dataSource === 'snowflake-connecting' ? (
            <span className="font-semibold text-sky-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse"></span>
              SNOWFLAKE CONFIGURED (Connecting...)
            </span>
          ) : dataSource === 'snowflake-unavailable' ? (
            <span className="font-semibold text-rose-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-400"></span>
              SNOWFLAKE UNAVAILABLE
            </span>
          ) : dataSource === 'mock' ? (
            <span className="font-semibold text-amber-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              MOCK DATA (Deterministic)
            </span>
          ) : dataSource === 'loading' ? (
            <span className="font-semibold text-slate-300 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-slate-400 animate-pulse"></span>
              Checking Source...
            </span>
          ) : (
            <span className="font-semibold text-rose-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-400"></span>
              BACKEND UNAVAILABLE
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
          <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
          <span className="text-slate-400">Provenance:</span>
          <span className="font-mono text-slate-100">geopulse_synthetic_v1</span>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
          <Activity className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-slate-400">Study Area:</span>
          <span className="font-medium text-slate-100">Bangalore (4 Stores)</span>
        </div>
      </div>
    </header>
  );
}
