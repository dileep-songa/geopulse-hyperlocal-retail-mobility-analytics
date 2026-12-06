/**
 * GeoPulse Kepler Map Viewer Container.
 * Renders the authentic official Kepler.gl component (KeplerGl) by default,
 * with seamless toggle access to the verified SVG Vector topology view.
 */

import React, { useState } from 'react';
import KeplerGlMap from './KeplerGlMap';
import CustomSvgMap from './CustomSvgMap';
import { Layers, Sparkles } from 'lucide-react';

export default function KeplerMap({
  stores,
  cannibalizationData,
  transitions,
  keplerDatasets,
  selectedStore,
  onSelectStore,
  layerVisibility,
  h3Slice = null,
  h3Enabled = false,
}) {
  // Mode selection: 'kepler' (Official WebGL/deck.gl) vs 'vector' (SVG topology)
  const [activeEngine, setActiveEngine] = useState('kepler');

  return (
    <div className="space-y-2">
      {/* Engine Switcher Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <Layers className="w-3.5 h-3.5 text-blue-400" />
          <span>Active Geospatial Engine:</span>
          <span className="font-semibold text-white">
            {activeEngine === 'kepler'
              ? 'Official Kepler.gl 3.2 (deck.gl / WebGL Core)'
              : 'Deterministic SVG Vector Topology (Planar Canvas)'}
          </span>
        </div>

        <div
          className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-lg"
          role="group"
          aria-label="Map rendering engine selector"
        >
          <button
            type="button"
            aria-pressed={activeEngine === 'kepler'}
            onClick={() => setActiveEngine('kepler')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1 ${
              activeEngine === 'kepler'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-transparent text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            Official Kepler.gl
          </button>
          <button
            type="button"
            aria-pressed={activeEngine === 'vector'}
            onClick={() => setActiveEngine('vector')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              activeEngine === 'vector'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-transparent text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            Vector Topology (SVG)
          </button>
        </div>
      </div>

      {/* Render Selected Engine */}
      {activeEngine === 'kepler' ? (
        <KeplerGlMap
          stores={stores}
          cannibalizationData={cannibalizationData}
          keplerDatasets={keplerDatasets}
          selectedStore={selectedStore}
          onSelectStore={onSelectStore}
          layerVisibility={layerVisibility}
          h3Slice={h3Slice}
          h3Enabled={h3Enabled}
        />
      ) : (
        <CustomSvgMap
          stores={stores}
          cannibalizationData={cannibalizationData}
          transitions={transitions}
          keplerDatasets={keplerDatasets}
          selectedStore={selectedStore}
          onSelectStore={onSelectStore}
          layerVisibility={layerVisibility}
          h3Slice={h3Slice}
        />
      )}
    </div>
  );
}
