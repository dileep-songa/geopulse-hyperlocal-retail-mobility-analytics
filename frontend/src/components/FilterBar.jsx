import React from 'react';
import { Filter, Layers, Sparkles } from 'lucide-react';

export default function FilterBar({
  stores,
  selectedStore,
  onSelectStore,
  layerVisibility,
  onToggleLayer,
  activeEngine = 'kepler',
  onChangeEngine = null,
}) {
  return (
    <div
      className="gp-panel border border-slate-800 rounded-xl px-2.5 py-2 flex flex-col xl:flex-row xl:items-center justify-between gap-2 text-[11px]"
      role="region"
      aria-label="Spatial workspace command bar"
    >
      {/* Store Focus Filter Pills */}
      <div className="flex flex-wrap items-center gap-1 shrink-0">
        <div className="flex items-center gap-1 text-slate-400 font-semibold whitespace-nowrap mr-0.5 text-[10px] uppercase tracking-wider">
          <Filter className="w-3 h-3 text-teal-400" />
          <span>Focus:</span>
        </div>

        <button
          type="button"
          onClick={() => onSelectStore(null)}
          aria-pressed={selectedStore === null}
          className={`px-2 py-1 rounded-md font-medium border transition-colors whitespace-nowrap ${
            selectedStore === null
              ? 'bg-teal-600 text-white border-teal-500 shadow-sm'
              : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white'
          }`}
        >
          All 4 Stores
        </button>

        {stores.map((s) => {
          const active = selectedStore === s.store_id;
          return (
            <button
              key={s.store_id}
              type="button"
              onClick={() => onSelectStore(active ? null : s.store_id)}
              aria-pressed={active}
              className={`px-1.5 py-1 rounded-md font-medium flex items-center gap-1 border transition-colors whitespace-nowrap ${
                active
                  ? 'bg-slate-800 text-white border-teal-500 ring-1 ring-teal-500/40'
                  : 'bg-slate-900 text-slate-200 border-slate-800 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full inline-block shrink-0"
                style={{ backgroundColor: s.color }}
              />
              <span className="font-mono text-[11px]">{s.store_id}</span>
            </button>
          );
        })}
      </div>

      {/* Layer Toggles & Map Engine Selector */}
      <div className="flex flex-wrap items-center justify-between xl:justify-end gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <div className="flex items-center gap-1 text-slate-400 font-semibold whitespace-nowrap mr-0.5 text-[10px] uppercase tracking-wider">
            <Layers className="w-3 h-3 text-cyan-300" />
            <span>Layers:</span>
          </div>

          <label className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-slate-900 border border-slate-800 hover:bg-slate-800 cursor-pointer text-slate-200 select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={layerVisibility.catchments}
              onChange={() => onToggleLayer('catchments')}
              className="rounded border-slate-700 accent-teal-500 focus:ring-0 w-3 h-3 bg-slate-950"
            />
            <span>Catchments</span>
          </label>

          <label className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-slate-900 border border-slate-800 hover:bg-slate-800 cursor-pointer text-slate-200 select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={layerVisibility.transitions}
              onChange={() => onToggleLayer('transitions')}
              className="rounded border-slate-700 accent-teal-500 focus:ring-0 w-3 h-3 bg-slate-950"
            />
            <span>Transitions</span>
          </label>

          <label className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-slate-900 border border-slate-800 hover:bg-slate-800 cursor-pointer text-slate-200 select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={layerVisibility.overlapLens}
              onChange={() => onToggleLayer('overlapLens')}
              className="rounded border-slate-700 accent-teal-500 focus:ring-0 w-3 h-3 bg-slate-950"
            />
            <span>Overlap Lens</span>
          </label>

          {typeof layerVisibility.h3Hexagons === 'boolean' && (
            <label className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-teal-950/60 border border-teal-800/60 hover:bg-teal-900/50 cursor-pointer text-teal-200 select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={layerVisibility.h3Hexagons}
                onChange={() => onToggleLayer('h3Hexagons')}
                className="rounded border-slate-700 accent-teal-500 focus:ring-0 w-3 h-3 bg-slate-950"
              />
              <span>3D H3 Hexagons</span>
            </label>
          )}
        </div>

        {onChangeEngine && (
          <div
            className="inline-flex items-center gap-1 bg-slate-950 border border-slate-800 p-0.5 rounded-lg shrink-0"
            role="group"
            aria-label="Map rendering engine selector"
          >
            <button
              type="button"
              aria-pressed={activeEngine === 'kepler'}
              onClick={() => onChangeEngine('kepler')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${
                activeEngine === 'kepler'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-transparent text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Official Kepler.gl</span>
            </button>
            <button
              type="button"
              aria-pressed={activeEngine === 'vector'}
              onClick={() => onChangeEngine('vector')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                activeEngine === 'vector'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-transparent text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <span>Vector Topology (SVG)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
