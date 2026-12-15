import React from 'react';
import { Store } from 'lucide-react';

export default function StoreTable({ data, stores = [], selectedStore, onSelectStore }) {
  if (!data || data.length === 0) return null;

  const colorMap = {};
  for (const s of stores || []) {
    if (s?.store_id) colorMap[s.store_id] = s.color;
  }

  return (
    <div className="gp-panel border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="px-4 sm:px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Store className="w-4 h-4 text-teal-400" />
          <h3 className="font-semibold text-white text-sm sm:text-base">
            Store-Level Synthetic Mobility Breakdown
          </h3>
        </div>
        <span className="text-xs text-slate-300 font-medium">
          Grain: store_id (4 Candidate Stores · Click row to filter)
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-slate-950/80 text-slate-300 text-[11px] uppercase tracking-wider font-semibold border-b border-slate-800">
            <tr>
              <th className="py-2.5 px-3.5 whitespace-nowrap">Store</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Total Pings</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Unique Devices</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Exclusive Devices</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Multi-Store Devices</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Multi-Store Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-200 font-sans tabular-nums">
            {data.map((row) => {
              const isSelected = selectedStore === row.store_id;
              const rate = row.store_multi_visit_percentage;
              const dotColor = colorMap[row.store_id] || '#38bdf8';

              return (
                <tr
                  key={row.store_id}
                  onClick={() => onSelectStore(isSelected ? null : row.store_id)}
                  className={`hover:bg-slate-900/90 cursor-pointer transition-colors ${
                    isSelected ? 'bg-teal-950/40 border-l-4 border-l-teal-500' : ''
                  }`}
                >
                  <td className="py-2.5 px-3.5 font-sans font-medium text-white whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectStore(isSelected ? null : row.store_id);
                      }}
                      aria-pressed={isSelected}
                      aria-label={`${isSelected ? 'Clear store filter for' : 'Filter dashboard by'} ${row.store_name} (${row.store_id})`}
                      className="flex items-center gap-2 text-left text-white font-sans font-medium rounded px-1 py-0.5 hover:text-slate-200 transition-colors"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-700">
                        {row.store_id}
                      </span>
                      <span>{row.store_name}</span>
                    </button>
                  </td>
                  <td className="py-2.5 px-3.5 text-right text-slate-200 whitespace-nowrap">
                    {row.total_pings?.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-semibold text-cyan-300 whitespace-nowrap">
                    {row.distinct_devices_store}
                  </td>
                  <td className="py-2.5 px-3.5 text-right text-sky-400 whitespace-nowrap">
                    {row.exclusive_devices_store}
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-semibold text-amber-400 whitespace-nowrap">
                    {row.multi_store_devices_store}
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-20 bg-slate-900 rounded-full h-1.5 overflow-hidden hidden sm:block border border-slate-800">
                        <div
                          className="bg-teal-500 h-full rounded-full"
                          style={{ width: `${Math.min(rate ?? 0, 100)}%` }}
                        />
                      </div>
                      <span className="font-bold text-teal-300">
                        {rate != null ? `${rate.toFixed(2)}%` : '—'}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
