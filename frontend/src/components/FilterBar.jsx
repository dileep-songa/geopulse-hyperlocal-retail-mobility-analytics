import React from 'react';
import { Filter, Layers } from 'lucide-react';

export default function FilterBar({
  stores,
  selectedStore,
  onSelectStore,
  layerVisibility,
  onToggleLayer,
}) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 text-xs">
      {/* Store Filter Selector */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold whitespace-nowrap mr-1">
          <Filter className="w-3.5 h-3.5 text-blue-400" />
          <span>Filter Store:</span>
        </div>

        <button
          onClick={() => onSelectStore(null)}
          className={`px-3 py-1.5 rounded-lg font-medium border transition-all ${
            selectedStore === null
              ? 'bg-blue-600 text-white border-blue-500 shadow-sm shadow-blue-500/20'
              : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
          }`}
        >
          All 4 Stores
        </button>

        {stores.map((s) => (
          <button
            key={s.store_id}
            onClick={() => onSelectStore(s.store_id)}
            className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 border transition-all whitespace-nowrap ${
              selectedStore === s.store_id
                ? 'bg-slate-700 text-white border-blue-500 ring-2 ring-blue-500 shadow-sm'
                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700 hover:text-white'
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: s.color }}
            />
            <span>{s.store_id}</span>
          </button>
        ))}
      </div>

      {/* Map Layer Visibility Toggles */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 text-slate-300 font-semibold whitespace-nowrap mr-1">
          <Layers className="w-3.5 h-3.5 text-amber-400" />
          <span>Kepler Layers:</span>
        </div>

        <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/60 hover:bg-slate-800 cursor-pointer text-slate-200 select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={layerVisibility.catchments}
            onChange={() => onToggleLayer('catchments')}
            className="rounded border-slate-700 text-blue-600 focus:ring-0 w-3.5 h-3.5 bg-slate-900"
          />
          <span>500m Catchments (32-gon)</span>
        </label>

        <label className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800/60 hover:bg-slate-800 cursor-pointer text-slate-300 select-none">
          <input
            type="checkbox"
            checked={layerVisibility.transitions}
            onChange={() => onToggleLayer('transitions')}
            className="rounded border-slate-700 text-amber-500 focus:ring-0 w-3.5 h-3.5 bg-slate-900"
          />
          <span>Transition Arcs</span>
        </label>

        <label className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800/60 hover:bg-slate-800 cursor-pointer text-slate-300 select-none">
          <input
            type="checkbox"
            checked={layerVisibility.overlapLens}
            onChange={() => onToggleLayer('overlapLens')}
            className="rounded border-slate-700 text-emerald-500 focus:ring-0 w-3.5 h-3.5 bg-slate-900"
          />
          <span>Shared Lens Area</span>
        </label>

        {typeof layerVisibility.h3Hexagons === 'boolean' && (
          <label className="flex items-center gap-1.5 px-2 py-1 rounded bg-teal-950/60 border border-teal-800/60 hover:bg-teal-900/50 cursor-pointer text-teal-200 select-none">
            <input
              type="checkbox"
              checked={layerVisibility.h3Hexagons}
              onChange={() => onToggleLayer('h3Hexagons')}
              className="rounded border-slate-700 text-teal-500 focus:ring-0 w-3.5 h-3.5 bg-slate-900"
            />
            <span>3D H3 Hexagons</span>
          </label>
        )}
      </div>
    </div>
  );
}
