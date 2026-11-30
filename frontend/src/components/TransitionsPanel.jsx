import React from 'react';
import { ArrowRight, Zap } from 'lucide-react';

export default function TransitionsPanel({ transitions, selectedStore }) {
  if (!transitions || transitions.length === 0) return null;

  const filtered = selectedStore
    ? transitions.filter(
        (t) => t.origin_store_id === selectedStore || t.destination_store_id === selectedStore
      )
    : transitions;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-400" />
          <h3 className="font-semibold text-white text-sm">Directional Cross-Catchment Mobility Transitions</h3>
        </div>
        <span className="text-xs text-slate-400 font-mono">12 Ordered Store Pairs</span>
      </div>

      <div className="overflow-x-auto max-h-72 overflow-y-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950/60 text-slate-400 font-semibold uppercase tracking-wider border-b border-slate-800 sticky top-0 backdrop-blur-md">
            <tr>
              <th className="py-2.5 px-4">Direction</th>
              <th className="py-2.5 px-4 text-right">Transitions</th>
              <th className="py-2.5 px-4 text-right">15m Rate</th>
              <th className="py-2.5 px-4 text-right">30m Rate</th>
              <th className="py-2.5 px-4 text-right">60m PCTR</th>
              <th className="py-2.5 px-4 text-right">Mean Duration</th>
              <th className="py-2.5 px-4 text-right">Transit Speed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-300 font-mono">
            {filtered.map((t) => (
              <tr
                key={`${t.origin_store_id}_${t.destination_store_id}`}
                className="hover:bg-slate-800/40 transition-colors"
              >
                <td className="py-2.5 px-4 font-sans font-medium text-white flex items-center gap-2">
                  <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
                    {t.origin_store_id}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
                    {t.destination_store_id}
                  </span>
                </td>
                <td className="py-2.5 px-4 text-right font-semibold text-white">
                  {t.total_transitions}
                </td>
                <td className="py-2.5 px-4 text-right text-slate-400">
                  {(t.pctr_15m * 100).toFixed(2)}%
                </td>
                <td className="py-2.5 px-4 text-right text-slate-400">
                  {(t.pctr_30m * 100).toFixed(2)}%
                </td>
                <td className="py-2.5 px-4 text-right font-bold text-amber-400">
                  {(t.pctr_60m * 100).toFixed(2)}%
                </td>
                <td className="py-2.5 px-4 text-right text-slate-300">
                  {t.mean_duration_minutes} min
                </td>
                <td className="py-2.5 px-4 text-right text-slate-300">
                  {t.mean_transit_speed_mps} m/s
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
