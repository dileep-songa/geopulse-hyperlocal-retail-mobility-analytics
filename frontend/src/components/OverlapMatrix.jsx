import React from 'react';
import { Crosshair } from 'lucide-react';

export default function OverlapMatrix({ pairs, stores = [], selectedStore }) {
  if (!Array.isArray(pairs)) return null;

  const colorMap = {};
  for (const s of stores || []) {
    if (s?.store_id) colorMap[s.store_id] = s.color;
  }

  const filteredPairs = selectedStore
    ? pairs.filter((p) => p.store_id_a === selectedStore || p.store_id_b === selectedStore)
    : pairs;

  return (
    <div className="gp-panel border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="px-4 sm:px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-emerald-400" />
          <h3 className="font-semibold text-white text-sm sm:text-base">
            Symmetric Store-Pair Overlap &amp; Catchment Geometry
          </h3>
        </div>
        <span className="text-xs text-slate-300 font-medium">
          Grain: (store_a, store_b) — {filteredPairs.length} Pairs
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-slate-950/80 text-slate-300 text-[11px] uppercase tracking-wider font-semibold border-b border-slate-800">
            <tr>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Store Pair</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Lens Area (m²)</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">GOR (Area)</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Shared Devices</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">DJI (Jaccard)</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">DOC (Simpson)</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Shared Pings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-200 font-sans tabular-nums">
            {filteredPairs.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 px-4 text-center text-xs text-slate-400">
                  No matching overlap records{selectedStore ? ` for ${selectedStore}` : ''}.
                </td>
              </tr>
            ) : (
              filteredPairs.map((p) => (
              <tr key={`${p.store_id_a}_${p.store_id_b}`} className="hover:bg-slate-900/90 transition-colors">
                <td className="py-2.5 px-3.5 font-sans font-medium text-white whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs px-1.5 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-700">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: colorMap[p.store_id_a] || '#38bdf8' }}
                      />
                      {p.store_id_a}
                    </span>
                    <span className="text-slate-400">↔</span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs px-1.5 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-700">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: colorMap[p.store_id_b] || '#38bdf8' }}
                      />
                      {p.store_id_b}
                    </span>
                  </div>
                </td>
                <td className="py-2.5 px-3.5 text-right text-slate-200 whitespace-nowrap">
                  {p.lens_intersection_area_m2 > 0 ? (
                    <span className="text-emerald-400 font-semibold">
                      {p.lens_intersection_area_m2.toLocaleString()}
                    </span>
                  ) : (
                    <span className="text-slate-400">0.00</span>
                  )}
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  {p.geometric_overlap_ratio != null && p.geometric_overlap_ratio > 0 ? (
                    <span className="text-emerald-400 font-semibold">
                      {(p.geometric_overlap_ratio * 100).toFixed(2)}%
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {p.geometric_overlap_ratio != null ? '0.00%' : '—'}
                    </span>
                  )}
                </td>
                <td className="py-2.5 px-3.5 text-right font-semibold text-amber-400 whitespace-nowrap">
                  {p.shared_unique_devices}
                </td>
                <td className="py-2.5 px-3.5 text-right text-cyan-300 font-semibold whitespace-nowrap">
                  {p.device_jaccard_index != null ? p.device_jaccard_index.toFixed(4) : '—'}
                </td>
                <td className="py-2.5 px-3.5 text-right text-sky-400 font-semibold whitespace-nowrap">
                  {p.overlap_coefficient != null ? p.overlap_coefficient.toFixed(4) : '—'}
                </td>
                <td className="py-2.5 px-3.5 text-right text-slate-200 whitespace-nowrap">
                  {p.total_shared_lens_pings}
                </td>
              </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
