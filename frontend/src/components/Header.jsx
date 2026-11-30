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
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">GeoPulse</h1>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-950 text-blue-400 border border-blue-800 font-mono">
              Week 3 Milestone
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Hyper-Local Retail Mobility Analytics — Cannibalization & Kepler.gl Spatial Intelligence
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
          <Database className="w-3.5 h-3.5 text-slate-400" />
          <span>Source:</span>
          <span className="font-semibold text-emerald-400">
            {dataSource === 'live-api' ? 'FastAPI + Snowflake Layer' : 'Verified Local Artifacts'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
          <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
          <span>Provenance:</span>
          <span className="font-mono text-slate-200">geopulse_synthetic_v1</span>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
          <Activity className="w-3.5 h-3.5 text-amber-400" />
          <span>Study Area:</span>
          <span className="font-mono text-slate-200">Bangalore (4 Stores)</span>
        </div>
      </div>
    </header>
  );
}
