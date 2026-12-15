import React from 'react';
import { Loader2 } from 'lucide-react';

export default function LoadingSpinner() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="gp-panel border border-slate-800 rounded-xl flex flex-col items-center justify-center p-12 text-slate-300 gap-3"
    >
      <Loader2 className="w-8 h-8 animate-spin text-teal-400" aria-hidden="true" />
      <div className="text-center space-y-1">
        <p className="text-sm font-semibold text-white">
          Loading GeoPulse Spatial Intelligence...
        </p>
        <p className="text-xs text-slate-400">
          Synchronizing synthetic catchment metrics, H3 cells, and map layers
        </p>
      </div>
    </div>
  );
}
