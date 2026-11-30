import React from 'react';
import { Store, TrendingUp } from 'lucide-react';

export default function StoreTable({ data, selectedStore, onSelectStore }) {
  if (!data || data.length === 0) return null;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Store className="w-4 h-4 text-blue-400" />
          <h3 className="font-semibold text-white text-sm">Store-Level Cannibalization Breakdown</h3>
        </div>
        <span className="text-xs text-slate-400 font-mono">Grain: store_id (4 Stores)</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950/60 text-slate-400 font-semibold uppercase tracking-wider border-b border-slate-800">
            <tr>
              <th className="py-3 px-4">Store</th>
              <th className="py-3 px-4 text-right">Total Pings</th>
              <th className="py-3 px-4 text-right">Unique Devices</th>
              <th className="py-3 px-4 text-right">Exclusive Visitors</th>
              <th className="py-3 px-4 text-right">Multi-Store Visitors</th>
              <th className="py-3 px-4 text-right">Multi-Visit Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-300 font-mono">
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
                  <td className="py-3 px-4 font-sans font-medium text-white flex items-center gap-2">
                    <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                      {row.store_id}
                    </span>
                    <span>{row.store_name}</span>
                  </td>
                  <td className="py-3 px-4 text-right text-slate-400">
                    {row.total_pings?.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-blue-400">
                    {row.distinct_devices_store}
                  </td>
                  <td className="py-3 px-4 text-right text-purple-400">
                    {row.exclusive_devices_store}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-amber-400">
                    {row.multi_store_devices_store}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-16 bg-slate-800 rounded-full h-1.5 overflow-hidden hidden sm:block">
                        <div
                          className="bg-emerald-500 h-full rounded-full"
                          style={{ width: `${Math.min(rate, 100)}%` }}
                        />
                      </div>
                      <span className="font-bold text-emerald-400">{rate?.toFixed(2)}%</span>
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
