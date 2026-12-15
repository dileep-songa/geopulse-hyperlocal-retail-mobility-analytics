import React, { useEffect, useState, useMemo } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Info, Compass, ChevronDown, ChevronUp } from 'lucide-react';
import {
  getTransitionStoreNames,
  getVisibleOverlapLenses,
  getStoreLabelPlacement,
  getStoreLabelDisplay,
  getStoreTooltipDetails,
  computeFloatingTooltipPosition,
} from '../utils/mapHelpers.js';
import { getH3BoundaryLngLat } from '../utils/h3Helpers.js';
import { CorridorSitesBar, MapDetailInspector } from './MapFeatureInspector';

const H3_SEQ_COLORS = ['#0F766E', '#14B8A6', '#22D3EE', '#FACC15', '#F97316', '#EF4444'];

function pickH3Color(totalPings, maxPings) {
  if (!totalPings || maxPings <= 0) {
    return '#334155';
  }
  const ratio = Math.min(1, Math.max(0, totalPings / maxPings));
  const idx = Math.min(H3_SEQ_COLORS.length - 1, Math.floor(ratio * H3_SEQ_COLORS.length));
  return H3_SEQ_COLORS[idx];
}

// Canonical study area geodetic bounding box (Indiranagar, Bengaluru; EPSG:4326)
const BBOX = {
  minLon: 77.625,
  maxLon: 77.655,
  minLat: 12.965,
  maxLat: 12.990,
};

// Compute 32-gon vertices approximating 500m radius buffer for SVG preview only
// (Authoritative metric geometry lives in the backend/PySpark/dbt EPSG:32643 pipeline)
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
  keplerDatasets,
  selectedStore,
  onSelectStore,
  layerVisibility,
  h3Slice = null,
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredEntity, setHoveredEntity] = useState(null);
  const [inspectedEntity, setInspectedEntity] = useState(null);
  const [legendExpanded, setLegendExpanded] = useState(false);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 520 });

  useEffect(() => {
    if (!inspectedEntity) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setInspectedEntity(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectedEntity]);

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

  const h3SvgPolygons = useMemo(() => {
    if (!h3Slice?.rows?.length || layerVisibility?.h3Hexagons === false) {
      return [];
    }
    const maxPings = h3Slice?.summary?.maxCellPings || 1;
    return h3Slice.rows
      .map((row) => {
        const ring = getH3BoundaryLngLat(row.hex_id);
        if (!ring || ring.length < 3) return null;
        const svgPath =
          ring
            .map(([lon, lat], idx) => {
              const [px, py] = project(lon, lat);
              return `${idx === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`;
            })
            .join(' ') + ' Z';
        return {
          ...row,
          svgPath,
          fillColor: row.total_pings > 0 ? pickH3Color(row.total_pings, maxPings) : 'transparent',
        };
      })
      .filter(Boolean);
  }, [h3Slice, layerVisibility?.h3Hexagons, project]);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (rect.width > 0 && rect.height > 0) {
      setCanvasSize({ width: rect.width, height: rect.height });
    }
  };

  return (
    <div className="gp-panel border border-slate-800 rounded-xl overflow-hidden relative shadow-lg flex flex-col">
      {/* Top Map Toolbar */}
      <div className="bg-slate-950/80 border-b border-slate-800/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs backdrop-blur-md z-10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-white text-xs sm:text-sm flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-cyan-300" />
            SVG Vector Topology Fallback (Visualization Approximation)
          </span>
          <span className="text-[11px] bg-slate-900 border border-slate-700/80 px-2 py-0.5 rounded text-slate-300 font-medium">
            EPSG:4326 Visualization Approximation
          </span>
        </div>

        {/* View Controls */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] bg-slate-900 border border-slate-700/80 px-2 py-0.5 rounded text-slate-200 font-medium">
            {selectedStore ? `Focus: ${selectedStore}` : 'Focus: All 4 Stores'}
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(z + 0.25, 2.5))}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(z - 0.25, 0.75))}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Reset View"
            aria-label="Reset View"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Store Legend & Quick Focus Strip (shared with Kepler view) */}
      <CorridorSitesBar
        stores={stores}
        selectedStore={selectedStore}
        onSelectStore={onSelectStore}
      />

      {/* SVG Geospatial Canvas */}
      <div
        className="relative w-full bg-slate-950 overflow-hidden cursor-default"
        style={{ height: 'clamp(420px, 56vh, 560px)', minHeight: '420px' }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoveredEntity(null)}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full select-none"
          style={{
            maxHeight: '100%',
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

          {/* Background Grid (click empty canvas to close feature inspector) */}
          <rect
            width="100%"
            height="100%"
            fill="url(#grid)"
            onClick={() => setInspectedEntity(null)}
          />

          {/* Geographic Coordinates Axis Reference */}
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#334155" strokeDasharray="3 3" />
          <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="#334155" strokeDasharray="3 3" />

          {/* 1. Catchment Buffers (32-gons) */}
          {layerVisibility.catchments &&
            storePolygons.map((s) => {
              const isSelected = selectedStore === s.store_id || selectedStore === null;
              const isActiveFocus = selectedStore === s.store_id;
              const isHovered = hoveredEntity?.type === 'store' && hoveredEntity.id === s.store_id;
              const storePayload = { ...s, ...(cannibMap[s.store_id] || {}) };

              return (
                <path
                  key={`catchment_${s.store_id}`}
                  d={s.svgPath}
                  fill={s.color}
                  fillOpacity={isSelected ? (isHovered ? 0.14 : 0.05) : 0.02}
                  stroke={s.color}
                  strokeWidth={isSelected ? (isHovered || isActiveFocus ? 2.5 : 1.75) : 0.75}
                  strokeDasharray="4 2"
                  cursor="pointer"
                  className="transition-all duration-200 cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    const nextStore = isActiveFocus ? null : s.store_id;
                    onSelectStore(nextStore);
                    setInspectedEntity(nextStore ? { type: 'store', id: s.store_id, data: storePayload } : null);
                  }}
                  onMouseEnter={() =>
                    setHoveredEntity({
                      type: 'store',
                      id: s.store_id,
                      data: storePayload,
                    })
                  }
                  onMouseLeave={() => setHoveredEntity(null)}
                />
              );
            })}

          {/* 1B. H3 Activity Hexagons (rendered above catchment fills so inside-catchment hover works) */}
          {h3SvgPolygons.length > 0 && (
            <g data-layer="svg-h3-layer">
              {h3SvgPolygons.map((cell) => {
                const isEmpty = cell.total_pings === 0;
                const isHovered = hoveredEntity?.type === 'h3' && hoveredEntity.id === cell.hex_id;
                const isInspected = inspectedEntity?.type === 'h3' && inspectedEntity.id === cell.hex_id;
                return (
                  <path
                    key={`svg_h3_${cell.hex_id}`}
                    data-h3-hex={cell.hex_id}
                    d={cell.svgPath}
                    fill={cell.fillColor}
                    fillOpacity={isEmpty ? 0 : isHovered || isInspected ? 0.85 : 0.56}
                    stroke={isInspected ? '#22d3ee' : isHovered ? '#f8fafc' : isEmpty ? '#334155' : '#94a3b8'}
                    strokeWidth={isInspected ? 2.25 : isHovered ? 1.75 : 0.75}
                    strokeDasharray={isEmpty ? '2 2' : undefined}
                    cursor="pointer"
                    className="cursor-pointer transition-opacity duration-150"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectedEntity({
                        type: 'h3',
                        id: cell.hex_id,
                        data: cell,
                      });
                    }}
                    onMouseEnter={() =>
                      setHoveredEntity({
                        type: 'h3',
                        id: cell.hex_id,
                        data: cell,
                      })
                    }
                    onMouseLeave={() => setHoveredEntity(null)}
                  />
                );
              })}
            </g>
          )}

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
              const dist = Math.sqrt(dx * dx + dy * dy) || 1;
              const offset = 22 * (idx % 2 === 0 ? 1 : -1);
              const mx = (x1 + x2) / 2 - (dy / dist) * offset;
              const my = (y1 + y2) / 2 + (dx / dist) * offset;

              const isHighlighted =
                selectedStore === null ||
                selectedStore === t.origin_store_id ||
                selectedStore === t.destination_store_id;

              if (!isHighlighted) return null;

              const pathD = `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`;

              const transKey = `${t.origin_store_id}_${t.destination_store_id}`;
              const isInspected = inspectedEntity?.type === 'transition' && inspectedEntity.id === transKey;

              return (
                <g key={`trans_${transKey}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isInspected ? '#fde68a' : '#f59e0b'}
                    strokeWidth={Math.max(1.5, Math.min(t.total_transitions * 0.18, 4.5)) + (isInspected ? 1.5 : 0)}
                    strokeOpacity={isInspected ? 1 : 0.7}
                    markerEnd="url(#arrow)"
                    cursor="pointer"
                    className="hover:stroke-amber-300 hover:stroke-opacity-100 cursor-pointer transition-colors"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectedEntity({
                        type: 'transition',
                        id: transKey,
                        data: t,
                      });
                    }}
                    onMouseEnter={() =>
                      setHoveredEntity({
                        type: 'transition',
                        id: transKey,
                        data: t,
                      })
                    }
                    onMouseLeave={() => setHoveredEntity(null)}
                  />
                </g>
              );
            })}

          {/* 3. Physical Shared Lens Intersection Areas (Rendered from supplied GeoJSON lenses) */}
          {layerVisibility.overlapLens && (
            <g>
              {getVisibleOverlapLenses(keplerDatasets, selectedStore).map((lens) => {
                const ring = lens.geometry.coordinates[0];
                const lensPath =
                  ring
                    .map(([lon, lat], idx) => {
                      const [px, py] = project(lon, lat);
                      return `${idx === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`;
                    })
                    .join(' ') + ' Z';
                const projectedPts = ring.slice(0, -1).map(([lon, lat]) => project(lon, lat));
                const centroidPts = projectedPts.length > 0 ? projectedPts : ring.map(([lon, lat]) => project(lon, lat));
                const cx = centroidPts.reduce((acc, pt) => acc + pt[0], 0) / centroidPts.length;
                const cy = centroidPts.reduce((acc, pt) => acc + pt[1], 0) / centroidPts.length;
                const isHovered = hoveredEntity?.type === 'lens' && hoveredEntity.id === lens.id;
                const isInspected = inspectedEntity?.type === 'lens' && inspectedEntity.id === lens.id;

                return (
                  <g key={lens.id} data-lens-id={lens.id}>
                    <path
                      d={lensPath}
                      fill="#10b981"
                      fillOpacity={isHovered || isInspected ? 0.55 : 0.35}
                      stroke={isInspected ? '#a7f3d0' : '#34d399'}
                      strokeWidth={isHovered || isInspected ? 2.5 : 1.75}
                      strokeDasharray="2 2"
                      cursor="pointer"
                      className="cursor-pointer transition-all duration-150"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectedEntity({
                          type: 'lens',
                          id: lens.id,
                          data: lens.properties,
                        });
                      }}
                      onMouseEnter={() =>
                        setHoveredEntity({
                          type: 'lens',
                          id: lens.id,
                          data: lens.properties,
                        })
                      }
                      onMouseLeave={() => setHoveredEntity(null)}
                    />
                    <text
                      x={cx}
                      y={cy}
                      fill="#6ee7b7"
                      stroke="#020617"
                      strokeWidth="3"
                      paintOrder="stroke"
                      fontSize="10"
                      fontFamily="Inter, sans-serif"
                      textAnchor="middle"
                      fontWeight="600"
                      className="pointer-events-none select-none"
                    >
                      {`${Math.round(lens.properties.lens_intersection_area_m2).toLocaleString()} m²`}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* 4. Store Location Pins, Focus Halos & Permanent Labels */}
          {stores.map((s) => {
            const [x, y] = project(s.longitude, s.latitude);
            const hasSelection = selectedStore !== null;
            const isActiveFocus = selectedStore === s.store_id;
            const isSelected = !hasSelection || isActiveFocus;
            const cMeta = cannibMap[s.store_id];
            const placement = getStoreLabelPlacement(s.store_id);
            const { storeId, storeName } = getStoreLabelDisplay(s);
            const pillW = Math.max(122, storeName.length * 6.8 + 20);
            const pillH = 31;
            const labelCenterX = Math.max(
              pillW / 2 + 8,
              Math.min(width - pillW / 2 - 8, x + placement.dx)
            );
            const rawPillY =
              placement.position === 'below'
                ? y + placement.dy - 4
                : y + placement.dy - pillH + 10;
            const pillX = labelCenterX - pillW / 2;
            const pillY = Math.max(8, Math.min(height - pillH - 8, rawPillY));

            const pinData = { ...s, ...(cMeta || {}) };

            return (
              <g
                key={`pin_${s.store_id}`}
                cursor="pointer"
                className="cursor-pointer"
                opacity={isSelected ? 1 : 0.6}
                onClick={(e) => {
                  e.stopPropagation();
                  const nextStore = isActiveFocus ? null : s.store_id;
                  onSelectStore(nextStore);
                  setInspectedEntity(nextStore ? { type: 'store', id: s.store_id, data: pinData } : null);
                }}
                onMouseEnter={() =>
                  setHoveredEntity({
                    type: 'store',
                    id: s.store_id,
                    data: pinData,
                  })
                }
                onMouseLeave={() => setHoveredEntity(null)}
              >
                {/* Outer focus ring / halo */}
                <circle
                  cx={x}
                  cy={y}
                  r={isActiveFocus ? 18 : 14}
                  fill={s.color}
                  fillOpacity={isActiveFocus ? 0.35 : 0.2}
                  stroke={isActiveFocus ? '#f8fafc' : 'none'}
                  strokeWidth={isActiveFocus ? 1.5 : 0}
                  className={isSelected ? 'animate-pulse' : undefined}
                />
                {/* Store Centroid Circle */}
                <circle
                  cx={x}
                  cy={y}
                  r={isActiveFocus ? 9 : 7}
                  fill={s.color}
                  stroke="#ffffff"
                  strokeWidth={isActiveFocus ? 2.5 : 2}
                  filter={isSelected ? 'url(#glow)' : undefined}
                />
                {/* Connector between pin and label pill */}
                <line
                  x1={x}
                  y1={placement.position === 'below' ? y + 8 : y - 8}
                  x2={labelCenterX}
                  y2={placement.position === 'below' ? pillY : pillY + pillH}
                  stroke={isActiveFocus ? '#93c5fd' : '#475569'}
                  strokeWidth="1"
                  className="pointer-events-none"
                />
                {/* Permanent high-contrast label background */}
                <rect
                  x={pillX}
                  y={pillY}
                  width={pillW}
                  height={pillH}
                  rx="6"
                  fill="#0f172a"
                  fillOpacity="0.94"
                  stroke={isActiveFocus ? s.color : '#475569'}
                  strokeWidth={isActiveFocus ? 1.75 : 1}
                />
                {/* Store Code (STORE_A..STORE_D) */}
                <text
                  x={labelCenterX}
                  y={pillY + 12.5}
                  fill="#f8fafc"
                  fontSize="11"
                  fontFamily="monospace"
                  fontWeight="bold"
                  textAnchor="middle"
                  className="select-none"
                >
                  {storeId}
                </text>
                {/* Store Display Name */}
                <text
                  x={labelCenterX}
                  y={pillY + 25}
                  fill="#e2e8f0"
                  fontSize="10"
                  fontFamily="Inter, sans-serif"
                  fontWeight="500"
                  textAnchor="middle"
                  className="select-none"
                >
                  {storeName}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Concise Edge-Aware Floating Hover Pill */}
        {hoveredEntity && (() => {
          const tooltipPos = computeFloatingTooltipPosition(mousePos, canvasSize, {
            width: 228,
            height: 96,
          });
          return (
            <div
              className="absolute z-20 pointer-events-none bg-slate-900/95 border border-slate-700/80 rounded-lg px-2.5 py-2 text-[11px] shadow-xl backdrop-blur-sm max-w-[230px] transition-opacity duration-150"
              style={{
                left: tooltipPos.left,
                top: tooltipPos.top,
              }}
            >
              {hoveredEntity.type === 'store' && (() => {
                const details = getStoreTooltipDetails(hoveredEntity.data);
                if (!details) return null;
                return (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 border-b border-slate-800 pb-1">
                      <span
                        className="w-2 h-2 rounded-full shrink-0 inline-block"
                        style={{ backgroundColor: details.color }}
                      />
                      <span className="font-semibold text-white truncate">{details.storeName}</span>
                      <span className="font-mono text-[10px] text-slate-400">({details.storeId})</span>
                    </div>
                    <div className="space-y-0.5 text-slate-300 tabular-nums">
                      {details.visitorCount != null && (
                        <div className="flex justify-between gap-3">
                          <span className="text-slate-400">Unique Devices</span>
                          <span className="font-mono font-semibold text-cyan-300">
                            {details.visitorCount.toLocaleString()}
                          </span>
                        </div>
                      )}
                      {details.multiVisitPct != null && (
                        <div className="flex justify-between gap-3">
                          <span className="text-slate-400">Multi-Store Rate</span>
                          <span className="font-mono font-semibold text-teal-300">
                            {Number(details.multiVisitPct).toFixed(2)}%
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 pt-0.5">
                      Click pin to inspect &amp; filter
                    </div>
                  </div>
                );
              })()}

              {hoveredEntity.type === 'transition' && (() => {
                const { originStoreName, destinationStoreName } = getTransitionStoreNames(hoveredEntity.data);
                return (
                  <div className="space-y-1">
                    <div className="font-semibold text-amber-300 border-b border-slate-800 pb-1 truncate">
                      {originStoreName} → {destinationStoreName}
                    </div>
                    <div className="space-y-0.5 text-slate-300 tabular-nums">
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-400">Transitions</span>
                        <span className="font-mono font-semibold text-white">
                          {hoveredEntity.data.total_transitions}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-400">60m PCTR</span>
                        <span className="font-mono font-semibold text-emerald-400">
                          {hoveredEntity.data.pctr_60m != null
                            ? `${(hoveredEntity.data.pctr_60m * 100).toFixed(2)}%`
                            : '—'}
                        </span>
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 pt-0.5">
                      Click corridor for full telemetry
                    </div>
                  </div>
                );
              })()}

              {hoveredEntity.type === 'lens' && (
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-400 border-b border-slate-800 pb-1">
                    Overlap Lens: {hoveredEntity.data.pair_id}
                  </div>
                  <div className="space-y-0.5 text-slate-300 tabular-nums">
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-400">Lens Area</span>
                      <span className="font-mono font-semibold text-emerald-400">
                        {hoveredEntity.data.lens_intersection_area_m2?.toLocaleString()} m²
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-400">Shared Devices</span>
                      <span className="font-mono font-semibold text-amber-400">
                        {hoveredEntity.data.shared_unique_devices}
                      </span>
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-400 pt-0.5">
                    Click lens for GOR &amp; ping breakdown
                  </div>
                </div>
              )}

              {hoveredEntity.type === 'h3' && (
                <div className="space-y-1">
                  <div className="font-semibold text-teal-400 border-b border-slate-800 pb-1 font-mono truncate">
                    H3 Res {hoveredEntity.data.h3_resolution} · {hoveredEntity.data.hour_label_ist}
                  </div>
                  <div className="space-y-0.5 text-slate-300 tabular-nums">
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-400">Hex ID</span>
                      <span className="font-mono text-cyan-300 truncate">
                        {hoveredEntity.data.hex_id}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-400">Pings / Devices</span>
                      <span className="font-mono font-semibold text-white">
                        {hoveredEntity.data.total_pings} / {hoveredEntity.data.distinct_devices}
                      </span>
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-400 pt-0.5">
                    Click hex cell for detailed metrics
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Docked Bottom-Right Detailed Feature Inspector (on click) */}
        <MapDetailInspector
          inspectedFeature={inspectedEntity}
          selectedStore={selectedStore}
          onSelectStore={onSelectStore}
          onClose={() => setInspectedEntity(null)}
        />

        {/* Compact Collapsible Map Legend (stays unobtrusive off central corridor) */}
        <div className="absolute bottom-3 left-3 z-10 bg-slate-900/90 border border-slate-800/80 rounded-lg px-2.5 py-1.5 text-[10px] text-slate-200 backdrop-blur-md shadow-lg space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Info className="w-3 h-3 text-cyan-300 shrink-0" />
              <span>Legend:</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-white bg-blue-600 inline-block shrink-0" />
              <span>Stores</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-2 rounded border border-blue-400/80 bg-blue-500/20 inline-block shrink-0" />
              <span>500m</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-2 rounded border border-emerald-400/80 bg-emerald-500/30 inline-block shrink-0" />
              <span>Overlap</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-0.5 bg-amber-500 inline-block shrink-0" />
              <span>Transit</span>
            </span>
            {layerVisibility?.h3Hexagons !== false && h3Slice && (
              <span className="inline-flex items-center gap-1" data-legend-item="h3-cells">
                <span className="w-3.5 h-2 rounded-sm border border-slate-400/80 bg-gradient-to-r from-teal-600 via-cyan-400 to-amber-500 inline-block shrink-0" />
                <span>H3 Res {h3Slice.summary?.resolution || 9}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setLegendExpanded((v) => !v)}
              aria-expanded={legendExpanded}
              aria-label={legendExpanded ? 'Collapse legend details' : 'Expand legend details'}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            >
              <span>{legendExpanded ? 'Less' : 'Details'}</span>
              {legendExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            </button>
          </div>
          {legendExpanded && (
            <div className="pt-1 border-t border-slate-800/80 text-[10px] text-slate-400 space-y-0.5">
              <div>Click pins, hexagons, lenses, or arcs to inspect detailed metrics; click canvas or press Esc to close.</div>
              <div>SVG visualization approximation only; backend/dbt compute authoritative metric geometry.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
