import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import KeplerGl from '@kepler.gl/components';
import { addDataToMap, wrapTo } from '@kepler.gl/actions';
import { processGeojson } from '@kepler.gl/processors';
import { Map, Layers, RefreshCw, Eye } from 'lucide-react';

const MAP_ID = 'geopulse_map';

// Public demo token or empty string fallback for free Carto basemaps
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';

export default function KeplerGlMap({
  keplerDatasets,
  selectedStore,
  onSelectStore,
  width = 800,
  height = 540,
}) {
  const dispatch = useDispatch();
  const [dataLoaded, setDataLoaded] = useState(false);
  const containerRef = useRef(null);

  // Read kepler.gl instance state from Redux store
  const keplerState = useSelector((state) => state.keplerGl?.[MAP_ID]);

  useEffect(() => {
    if (!keplerDatasets || dataLoaded) return;

    try {
      const datasetsToLoad = [];

      // 1. Candidate Store Locations (Point FeatureCollection)
      if (keplerDatasets.stores?.features?.length) {
        datasetsToLoad.push({
          info: {
            id: 'candidate_stores',
            label: 'Candidate Retail Stores',
            color: [37, 99, 235],
          },
          data: processGeojson(keplerDatasets.stores),
        });
      }

      // 2. 500m Store Catchment Buffers (Regular 32-gon Polygon FeatureCollection)
      if (keplerDatasets.catchments?.features?.length) {
        datasetsToLoad.push({
          info: {
            id: 'store_catchments',
            label: '500m Catchments (32-gons)',
            color: [59, 130, 246],
          },
          data: processGeojson(keplerDatasets.catchments),
        });
      }

      // 3. Physical Overlap Lens (Intersection Polygon FeatureCollection)
      if (keplerDatasets.overlap_lens?.features?.length) {
        datasetsToLoad.push({
          info: {
            id: 'catchment_overlap_lens',
            label: 'Catchment Overlap Lens (Store A-B, 29,518 m²)',
            color: [16, 185, 129],
          },
          data: processGeojson(keplerDatasets.overlap_lens),
        });
      }

      // 4. Directed Cross-Catchment Transition Vectors (LineString FeatureCollection)
      if (keplerDatasets.transitions?.features?.length) {
        datasetsToLoad.push({
          info: {
            id: 'directed_transitions',
            label: 'Directed Cross-Catchment Transitions',
            color: [245, 158, 11],
          },
          data: processGeojson(keplerDatasets.transitions),
        });
      }

      // 5. Aggregated Mobility Footfall Observations
      if (keplerDatasets.mobility_observations?.features?.length) {
        datasetsToLoad.push({
          info: {
            id: 'mobility_observations',
            label: 'Aggregated Mobility Footfall',
            color: [168, 85, 247],
          },
          data: processGeojson(keplerDatasets.mobility_observations),
        });
      }

      if (datasetsToLoad.length > 0) {
        // Dispatch official Kepler.gl addDataToMap action wrapped to our map instance
        dispatch(
          wrapTo(
            MAP_ID,
            addDataToMap({
              datasets: datasetsToLoad,
              options: {
                centerMap: true,
                readOnly: false,
                keepExistingConfig: false,
              },
              config: {
                version: 'v1',
                config: {
                  mapState: {
                    latitude: 12.978,
                    longitude: 77.640,
                    zoom: 13.2,
                    pitch: 25.0,
                    bearing: 0,
                  },
                  mapStyle: {
                    styleType: 'dark',
                  },
                  visState: {
                    filters: [],
                    layers: [
                      {
                        id: 'catchments_layer',
                        type: 'geojson',
                        config: {
                          dataId: 'store_catchments',
                          label: '500m Catchment 32-gons',
                          color: [59, 130, 246],
                          columns: { geojson: '_geojson' },
                          isVisible: true,
                          visConfig: {
                            opacity: 0.30,
                            strokeOpacity: 0.85,
                            thickness: 2,
                            strokeColor: [37, 99, 235],
                            filled: true,
                            stroked: true,
                          },
                        },
                      },
                      {
                        id: 'stores_layer',
                        type: 'geojson',
                        config: {
                          dataId: 'candidate_stores',
                          label: 'Candidate Store Centroids',
                          color: [239, 68, 68],
                          columns: { geojson: '_geojson' },
                          isVisible: true,
                          visConfig: {
                            radius: 12,
                            opacity: 0.95,
                            filled: true,
                          },
                        },
                      },
                      {
                        id: 'transitions_layer',
                        type: 'geojson',
                        config: {
                          dataId: 'directed_transitions',
                          label: 'Directed Transitions (194 Events)',
                          color: [245, 158, 11],
                          columns: { geojson: '_geojson' },
                          isVisible: true,
                          visConfig: {
                            opacity: 0.75,
                            thickness: 3,
                            strokeColor: [245, 158, 11],
                          },
                        },
                      },
                    ],
                  },
                },
              },
            })
          )
        );
        setDataLoaded(true);
      }
    } catch (err) {
      console.warn('Kepler.gl data dispatch warning:', err);
    }
  }, [keplerDatasets, dataLoaded, dispatch]);

  return (
    <div
      ref={containerRef}
      className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden relative shadow-2xl flex flex-col min-h-[560px]"
    >
      {/* Top Map Toolbar */}
      <div className="bg-slate-950/80 border-b border-slate-800/80 px-4 py-2.5 flex items-center justify-between text-xs backdrop-blur-md z-10">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Map className="w-4 h-4 text-emerald-400" />
            Official Kepler.gl Geospatial Intelligence View
          </span>
          <span className="text-[10px] bg-emerald-950/70 border border-emerald-800 px-2 py-0.5 rounded text-emerald-300 font-mono">
            KeplerGl v3.2.6 (WebGL / deck.gl Engine)
          </span>
        </div>

        <div className="flex items-center gap-3 text-slate-400">
          <span className="text-[11px] font-mono hidden sm:inline">
            Bengaluru Corridor: 12.9780°N, 77.6400°E
          </span>
          <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded text-slate-300 font-mono">
            {keplerState ? 'Redux Synced' : 'Initializing Store...'}
          </span>
        </div>
      </div>

      {/* Official KeplerGl Component Container */}
      <div className="relative flex-1 w-full min-h-[500px]">
        <KeplerGl
          id={MAP_ID}
          mapboxApiAccessToken={MAPBOX_TOKEN}
          width={width}
          height={height}
        />
      </div>
    </div>
  );
}
