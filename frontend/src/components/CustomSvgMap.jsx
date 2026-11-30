import React, { useState, useMemo } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Info, Compass } from 'lucide-react';

// Study area geodetic bounding box (Bangalore Indiranagar / Koramangala retail corridor)
const BBOX = {
  minLon: 77.625,
  maxLon: 77.655,
  minLat: 12.970,
  maxLat: 12.992,
};

// Compute 32-gon vertices approximating 500m radius buffer
function compute32GonVertices(centerLon, centerLat, radiusMeters = 500) {
  const points = [];
  const numSides = 32;
  const latFactor = 111320; // meters per degree latitude
  const lonFactor = 111320 * Math.cos((centerLat * Math.PI) / 180);

  for (let i = 0; i <= numSides; i++) {
    const angle = (i * 2 * Math.PI) / numSides;
    const dx = radiusMeters * Math.cos(angle);
    const dy = radiusMeters * Math.sin(angle);
    points.push([centerLon + dx / lonFactor, centerLat + dy / latFactor]);
  }
  return points;
}

export default function KeplerMap({
  stores,
  cannibalizationData,
  transitions,
  selectedStore,
  onSelectStore,
  layerVisibility,
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredEntity, setHoveredEntity] = useState(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  // Map canvas dimensions
  const width = 800;
  const height = 520;
  const padding = 50;

  // Project longitude/latitude to SVG x/y
  const project = useMemo(() => {
    return (lon, lat) => {
      const xNorm = (lon - BBOX.minLon) / (BBOX.maxLon - BBOX.minLon);
      const yNorm = (lat - BBOX.minLat) / (BBOX.maxLat - BBOX.minLat);
      const x = padding + xNorm * (width - 2 * padding);
      const y = height - (padding + yNorm * (height - 2 * padding));
      return [x, y];
    };
  }, [width, height, padding]);

  // Generate 32-gon polygons for stores
  const storePolygons = useMemo(() => {
    return stores.map((s) => {
      const coords = compute32GonVertices(s.longitude, s.latitude, 500);
      const svgPath = coords
        .map((pt, idx) => {
          const [px, py] = project(pt[0], pt[1]);
          return `${idx === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`;
        })
        .join(' ') + ' Z';
      return { ...s, svgPath, coords };
    });
  }, [stores, project]);

  const cannibMap = useMemo(() => {
    const map = {};
    if (cannibalizationData) {
      cannibalizationData.forEach((c) => {
        map[c.store_id] = c;
      });
    }
    return map;
  }, [cannibalizationData]);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden relative shadow-2xl flex flex-col">
      {/* Top Map Toolbar */}
      <div className="bg-slate-950/80 border-b border-slate-800/80 px-4 py-2.5 flex items-center justify-between text-xs backdrop-blur-md z-10">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-blue-400" />
            Kepler.gl Catchment & Mobility Topology View
          </span>
          <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-400 font-mono">
            EPSG:4326 / EPSG:32643 Planar Projection
          </span>
        </div>

        {/* View Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setZoom((z) => Math.min(z + 0.25, 2.5))}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setZoom((z) => Math.max(z - 0.25, 0.75))}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Reset View"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* SVG Geospatial Canvas */}
      <div
        className="relative bg-slate-950 overflow-hidden cursor-crosshair flex-1 min-h-[460px]"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoveredEntity(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full select-none"
          style={{
            transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
            transformOrigin: 'center center',
            transition: 'transform 0.15s ease-out',
          }}
        >
          <defs>
            {/* Grid Pattern */}
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" strokeWidth="0.75" />
            </pattern>

            {/* Marker Arrowheads for Transition Arcs */}
            <marker
              id="arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" opacity="0.85" />
            </marker>

            {/* Pulsing glow filter */}
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Background Grid */}
          <rect width="100%" height="100%" fill="url(#grid)" />

          {/* Geographic Coordinates Axis Reference */}
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#334155" strokeDasharray="3 3" />
          <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="#334155" strokeDasharray="3 3" />

          {/* 1. Catchment Buffers (32-gons) */}
          {layerVisibility.catchments &&
            storePolygons.map((s) => {
              const isSelected = selectedStore === s.store_id || selectedStore === null;
              const isHovered = hoveredEntity?.type === 'store' && hoveredEntity.id === s.store_id;

              return (
                <path
                  key={`catchment_${s.store_id}`}
                  d={s.svgPath}
                  fill={s.color}
                  fillOpacity={isSelected ? (isHovered ? 0.35 : 0.20) : 0.06}
                  stroke={s.color}
                  strokeWidth={isSelected ? (isHovered ? 2.5 : 1.75) : 0.75}
                  strokeDasharray="4 2"
                  className="transition-all duration-200 cursor-pointer"
                  onClick={() => onSelectStore(selectedStore === s.store_id ? null : s.store_id)}
                  onMouseEnter={() =>
                    setHoveredEntity({
                      type: 'store',
                      id: s.store_id,
                      data: { ...s, ...(cannibMap[s.store_id] || {}) },
                    })
                  }
                />
              );
            })}

          {/* 2. Transition Arcs (Inter-Catchment Movements) */}
          {layerVisibility.transitions &&
            transitions &&
            transitions.map((t, idx) => {
              const orig = stores.find((s) => s.store_id === t.origin_store_id);
              const dest = stores.find((s) => s.store_id === t.destination_store_id);
              if (!orig || !dest) return null;

              const [x1, y1] = project(orig.longitude, orig.latitude);
              const [x2, y2] = project(dest.longitude, dest.latitude);

              // Curvature offset for directional differentiation
              const dx = x2 - x1;
              const dy = y2 - y1;
              const dist = Math.sqrt(dx * dx + dy * dy);
              const offset = 22 * (idx % 2 === 0 ? 1 : -1);
              const mx = (x1 + x2) / 2 - (dy / dist) * offset;
              const my = (y1 + y2) / 2 + (dx / dist) * offset;

              const isHighlighted =
                selectedStore === null ||
                selectedStore === t.origin_store_id ||
                selectedStore === t.destination_store_id;

              if (!isHighlighted) return null;

              const pathD = `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;

              return (
                <g key={`trans_${t.origin_store_id}_${t.destination_store_id}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth={Math.max(1.5, Math.min(t.total_transitions * 0.18, 4.5))}
                    strokeOpacity={0.7}
                    markerEnd="url(#arrow)"
                    className="hover:stroke-amber-300 hover:stroke-opacity-100 cursor-pointer transition-colors"
                    onMouseEnter={() =>
                      setHoveredEntity({
                        type: 'transition',
                        id: `${t.origin_store_id}_${t.destination_store_id}`,
                        data: t,
                      })
                    }
                  />
                </g>
              );
            })}

          {/* 3. Physical Shared Lens Intersection Areas (Highlight) */}
          {layerVisibility.overlapLens && (
            <g className="pointer-events-none">
              {/* Highlight intersection between Store A and Store B */}
              {(() => {
                const sA = stores.find((s) => s.store_id === 'STORE_A');
                const sB = stores.find((s) => s.store_id === 'STORE_B');
                if (sA && sB) {
                  const [ax, ay] = project(sA.longitude, sA.latitude);
                  const [bx, by] = project(sB.longitude, sB.latitude);
                  const midX = (ax + bx) / 2;
                  const midY = (ay + by) / 2;

                  return (
                    <g key="lens_ab">
                      <ellipse
                        cx={midX}
                        cy={midY}
                        rx="22"
                        ry="42"
                        fill="#10b981"
                        fillOpacity="0.35"
                        stroke="#34d399"
                        strokeWidth="2"
                        strokeDasharray="2 2"
                      />
                      <text
                        x={midX}
                        y={midY - 48}
                        fill="#34d399"
                        fontSize="9"
                        fontFamily="monospace"
                        textAnchor="middle"
                        fontWeight="600"
                      >
                        Lens Area: 29,518 m² (GOR: 0.0193)
                      </text>
                    </g>
                  );
                }
                return null;
              })()}
            </g>
          )}

          {/* 4. Store Location Pins & Centroids */}
          {stores.map((s) => {
            const [x, y] = project(s.longitude, s.latitude);
            const isSelected = selectedStore === s.store_id || selectedStore === null;
            const cMeta = cannibMap[s.store_id];

            return (
              <g
                key={`pin_${s.store_id}`}
                className="cursor-pointer transition-transform hover:scale-110"
                onClick={() => onSelectStore(selectedStore === s.store_id ? null : s.store_id)}
                onMouseEnter={() =>
                  setHoveredEntity({
                    type: 'store',
                    id: s.store_id,
                    data: { ...s, ...cMeta },
                  })
                }
              >
                {/* Outer halo */}
                <circle cx={x} cy={y} r="14" fill={s.color} fillOpacity="0.2" className="animate-pulse" />
                {/* Store Centroid Circle */}
                <circle
                  cx={x}
                  cy={y}
                  r="7"
                  fill={s.color}
                  stroke="#ffffff"
                  strokeWidth="2"
                  filter={isSelected ? 'url(#glow)' : undefined}
                />
                {/* Store Label */}
                <text
                  x={x}
                  y={y - 12}
                  fill="#f8fafc"
                  fontSize="11"
                  fontWeight="bold"
                  textAnchor="middle"
                  className="select-none shadow-sm"
                >
                  {s.store_id}
                </text>
                {/* Footfall badge */}
                {cMeta && (
                  <text
                    x={x}
                    y={y + 19}
                    fill="#94a3b8"
                    fontSize="9"
                    fontFamily="monospace"
                    textAnchor="middle"
                  >
                    {cMeta.distinct_devices_store} devs ({cMeta.store_multi_visit_percentage}%)
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {hoveredEntity && (
          <div
            className="absolute z-20 pointer-events-none bg-slate-900/95 border border-slate-700/80 rounded-lg p-3 text-xs shadow-xl backdrop-blur-sm max-w-xs transition-opacity duration-150"
            style={{
              left: Math.min(mousePos.x + 15, width - 240),
              top: Math.max(mousePos.y - 80, 10),
            }}
          >
            {hoveredEntity.type === 'store' && (
              <div>
                <div className="flex items-center gap-2 border-b border-slate-800 pb-1.5 mb-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: hoveredEntity.data.color }}
                  />
                  <span className="font-bold text-white">{hoveredEntity.data.store_name}</span>
                  <span className="font-mono text-slate-400">({hoveredEntity.data.store_id})</span>
                </div>
                <div className="space-y-1 text-slate-300">
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Total Pings:</span>
                    <span className="font-mono font-semibold text-white">
                      {hoveredEntity.data.total_pings?.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Distinct Devices:</span>
                    <span className="font-mono font-semibold text-blue-400">
                      {hoveredEntity.data.distinct_devices_store}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Exclusive Devices:</span>
                    <span className="font-mono font-semibold text-purple-400">
                      {hoveredEntity.data.exclusive_devices_store}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Multi-Store Visitors:</span>
                    <span className="font-mono font-semibold text-amber-400">
                      {hoveredEntity.data.multi_store_devices_store}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 border-t border-slate-800 pt-1 mt-1">
                    <span className="text-slate-400">Multi-Store Rate:</span>
                    <span className="font-mono font-bold text-emerald-400">
                      {hoveredEntity.data.store_multi_visit_percentage}%
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 font-mono">
                    Coord: {hoveredEntity.data.latitude?.toFixed(4)}°N, {hoveredEntity.data.longitude?.toFixed(4)}°E
                  </div>
                </div>
              </div>
            )}

            {hoveredEntity.type === 'transition' && (
              <div>
                <div className="font-bold text-amber-400 border-b border-slate-800 pb-1 mb-1.5 flex items-center gap-1.5">
                  <span>
                    {hoveredEntity.data.origin_name} → {hoveredEntity.data.destination_name}
                  </span>
                </div>
                <div className="space-y-1 text-slate-300">
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Total Valid Transitions:</span>
                    <span className="font-mono font-semibold text-white">
                      {hoveredEntity.data.total_transitions}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">60-Min PCTR Rate:</span>
                    <span className="font-mono font-semibold text-emerald-400">
                      {(hoveredEntity.data.pctr_60m * 100).toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Mean Duration:</span>
                    <span className="font-mono font-semibold text-slate-200">
                      {hoveredEntity.data.mean_duration_minutes} min
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Mean Speed:</span>
                    <span className="font-mono font-semibold text-slate-200">
                      {hoveredEntity.data.mean_transit_speed_mps} m/s
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Kepler Map Floating Legend */}
        <div className="absolute bottom-3 left-3 bg-slate-900/90 border border-slate-800/80 rounded-lg p-2.5 text-[11px] text-slate-300 backdrop-blur-md shadow-lg space-y-1.5">
          <div className="font-semibold text-slate-200 text-xs flex items-center gap-1">
            <Info className="w-3 h-3 text-blue-400" />
            <span>Map Layers Legend</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full border-2 border-white bg-blue-600 inline-block" />
            <span>Candidate Store Centroids</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-2 rounded border border-blue-400/80 bg-blue-500/20 inline-block" />
            <span>500m Buffer (Regular 32-gon)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-2 rounded border border-emerald-400/80 bg-emerald-500/30 inline-block" />
            <span>Physical Overlap Lens</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-0.5 bg-amber-500 inline-block" />
            <span>Directed Transit Vectors</span>
          </div>
        </div>
      </div>
    </div>
  );
}
