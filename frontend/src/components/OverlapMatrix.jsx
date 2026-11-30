import React from 'react';
import { Layers, Crosshair } from 'lucide-react';

export default function OverlapMatrix({ pairs, selectedStore }) {
  if (!pairs || pairs.length === 0) return null;

  const filteredPairs = selectedStore
    ? pairs.filter((p) => p.store_id_a === selectedStore || p.store_id_b === selectedStore)
    : pairs;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-emerald-400" />
          <h3 className="font-semibold text-white text-sm">Symmetric Store-Pair Overlap & Competition</h3>
        </div>
        <span className="text-xs text-slate-400 font-mono">Grain: (store_a, store_b) — 6 Pairs</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950/60 text-slate-400 font-semibold uppercase tracking-wider border-b border-slate-800">
            <tr>
              <th className="py-3 px-4">Store Pair</th>
              <th className="py-3 px-4 text-right">Lens Area (m²)</th>
              <th className="py-3 px-4 text-right">GOR (Area)</th>
              <th className="py-3 px-4 text-right">Shared Devices</th>
              <th className="py-3 px-4 text-right">DJI (Jaccard)</th>
              <th className="py-3 px-4 text-right">DOC (Simpson)</th>
              <th className="py-3 px-4 text-right">Shared Pings</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-300 font-mono">
            {filteredPairs.map((p) => (
              <tr key={`${p.store_id_a}_${p.store_id_b}`} className="hover:bg-slate-800/40 transition-colors">
                <td className="py-3 px-4 font-sans font-medium text-white flex items-center gap-1.5">
                  <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-900">
                    {p.store_id_a}
                  </span>
                  <span className="text-slate-500">↔</span>
                  <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-900">
                    {p.store_id_b}
                  </span>
                </td>
                <td className="py-3 px-4 text-right text-slate-300">
                  {p.lens_intersection_area_m2 > 0 ? (
                    <span className="text-emerald-400 font-semibold">
                      {p.lens_intersection_area_m2.toLocaleString()}
                    </span>
                  ) : (
                    <span className="text-slate-500">0.00</span>
                  )}
                </td>
                <td className="py-3 px-4 text-right">
                  {p.geometric_overlap_ratio > 0 ? (
                    <span className="text-emerald-400 font-semibold">
                      {(p.geometric_overlap_ratio * 100).toFixed(2)}%
                    </span>
                  ) : (
                    <span className="text-slate-500">0.00%</span>
                  )}
                </td>
                <td className="py-3 px-4 text-right font-semibold text-amber-400">
                  {p.shared_unique_devices}
                </td>
                <td className="py-3 px-4 text-right text-blue-400 font-semibold">
                  {p.device_jaccard_index.toFixed(4)}
                </td>
                <td className="py-3 px-4 text-right text-purple-400 font-semibold">
                  {p.overlap_coefficient.toFixed(4)}
                </td>
                <td className="py-3 px-4 text-right text-slate-400">
                  {p.total_shared_lens_pings}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
