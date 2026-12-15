import React from 'react';
import { ShieldCheck, MapPin, Database } from 'lucide-react';

export default function Header({ dataSource }) {
  return (
    <header className="gp-header border-b border-slate-800/80 px-4 sm:px-6 py-2.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sticky top-0 z-20 backdrop-blur-md">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          {/* Custom Hexagonal-Catchment GeoPulse Emblem */}
          <div
            className="w-8 h-8 rounded-lg bg-teal-950/80 border border-teal-500/40 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <svg viewBox="0 0 32 32" className="w-5 h-5">
              <polygon
                points="16,3 27,9.5 27,22.5 16,29 5,22.5 5,9.5"
                fill="none"
                stroke="#14b8a6"
                strokeWidth="1.75"
              />
              <circle cx="16" cy="16" r="6.5" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="2.5 1.5" />
              <circle cx="16" cy="16" r="2.5" fill="#2dd4bf" />
            </svg>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">GeoPulse</h1>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-950/80 text-teal-300 border border-teal-800/70 font-medium">
                Spatial Intelligence Dashboard
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              Hyper-Local Retail Mobility Analytics — Indiranagar, Bengaluru
            </p>
          </div>
        </div>

        {/* Section Quick-Jump Navigation (Desktop & Tablet) */}
        <nav aria-label="Workspace sections" className="hidden md:flex items-center gap-1 text-xs">
          <a
            href="#spatial-workspace"
            className="gp-nav-link px-2.5 py-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors"
          >
            Spatial Map
          </a>
          <a
            href="#analytics-insights"
            className="gp-nav-link px-2.5 py-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors"
          >
            Corridor Insights
          </a>
          <a
            href="#metric-tables"
            className="gp-nav-link px-2.5 py-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors"
          >
            Metric Tables
          </a>
        </nav>
      </div>

      {/* Telemetry Source & Study Area Pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-slate-300">
          <Database className="w-3 h-3 text-slate-400" />
          <span className="text-slate-400">Source:</span>
          {dataSource === 'snowflake-live' ? (
            <span className="font-semibold text-emerald-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              SNOWFLAKE LIVE
            </span>
          ) : dataSource === 'snowflake-connecting' ? (
            <span className="font-semibold text-sky-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
              SNOWFLAKE (Connecting)
            </span>
          ) : dataSource === 'snowflake-unavailable' ? (
            <span className="font-semibold text-rose-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              SNOWFLAKE UNAVAILABLE
            </span>
          ) : dataSource === 'mock' ? (
            <span className="font-semibold text-amber-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              MOCK DATA (Deterministic)
            </span>
          ) : dataSource === 'loading' ? (
            <span className="font-semibold text-slate-300 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-slate-400 animate-pulse" />
              Checking...
            </span>
          ) : (
            <span className="font-semibold text-rose-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              BACKEND UNAVAILABLE
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-slate-200">
          <ShieldCheck className="w-3 h-3 text-teal-400" />
          <span className="font-mono text-slate-200">geopulse_synthetic_v1</span>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-slate-200">
          <MapPin className="w-3 h-3 text-cyan-300" />
          <span className="font-medium text-slate-200">Bengaluru (4 Stores)</span>
        </div>
      </div>
    </header>
  );
}
