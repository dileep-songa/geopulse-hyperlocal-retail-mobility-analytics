import React from 'react';
import { Store, TrendingUp } from 'lucide-react';

export default function StoreTable({ data, selectedStore, onSelectStore }) {
  if (!data || data.length === 0) return null;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Store className="w-4 h-4 text-blue-400" />
          <h3 className="font-semibold text-white text-base">Store-Level Cannibalization Breakdown</h3>
        </div>
        <span className="text-xs text-slate-300 font-medium">Grain: store_id (4 Stores)</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-slate-950/60 text-slate-300 text-xs font-semibold border-b border-slate-800">
            <tr>
              <th className="py-3 px-4 whitespace-nowrap">Store</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Total Pings</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Unique Devices</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Exclusive Visitors</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Multi-Store Visitors</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Multi-Visit Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-200 font-sans tabular-nums">
            {data.map((row) => {
              const isSelected = selectedStore === row.store_id;
              const rate = row.store_multi_visit_percentage;

              return (
                <tr
                  key={row.store_id}
                  onClick={() => onSelectStore(isSelected ? null : row.store_id)}
                  className={`hover:bg-slate-800/50 cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-950/40 border-l-4 border-l-blue-500' : ''
                  }`}
                >
                  <td className="py-3 px-4 font-sans font-medium text-white flex items-center gap-2 whitespace-nowrap">
                    <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">
                      {row.store_id}
                    </span>
                    <span>{row.store_name}</span>
                  </td>
                  <td className="py-3 px-4 text-right text-slate-300 whitespace-nowrap">
                    {row.total_pings?.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-blue-400 whitespace-nowrap">
                    {row.distinct_devices_store}
                  </td>
                  <td className="py-3 px-4 text-right text-purple-300 whitespace-nowrap">
                    {row.exclusive_devices_store}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-amber-400 whitespace-nowrap">
                    {row.multi_store_devices_store}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-16 bg-slate-800 rounded-full h-1.5 overflow-hidden hidden sm:block">
                        <div
                          className="bg-emerald-500 h-full rounded-full"
                          style={{ width: `${Math.min(rate ?? 0, 100)}%` }}
                        />
                      </div>
                      <span className="font-bold text-emerald-400">
                        {rate != null ? `${rate.toFixed(2)}%` : "—"}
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
