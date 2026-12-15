import React, { useState, useEffect, useMemo } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import Header from './components/Header';
import KPIBanner from './components/KPIBanner';
import FilterBar from './components/FilterBar';
import H3TimeControls from './components/H3TimeControls';
import KeplerMap from './components/KeplerMap';
import StoreTable from './components/StoreTable';
import OverlapMatrix from './components/OverlapMatrix';
import TransitionsPanel from './components/TransitionsPanel';
import AnalyticsInsights from './components/AnalyticsInsights';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorBoundary from './components/ErrorBoundary';
import { api } from './services/api';
import { formatObservationWindow } from './utils/formatters';
import {
  DEFAULT_H3_DATE,
  DEFAULT_H3_HOUR,
  DEFAULT_H3_RESOLUTION,
  getPreferredHourForDate,
  indexH3HourlyRows,
  sliceH3HourlyFrame,
  stepH3Hour,
} from './utils/h3Helpers';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dataSource, setDataSource] = useState('loading');
  const [retryNonce, setRetryNonce] = useState(0);

  const [stores, setStores] = useState([]);
  const [kpis, setKpis] = useState(null);
  const [cannibalizationData, setCannibalizationData] = useState([]);
  const [pairwiseOverlap, setPairwiseOverlap] = useState([]);
  const [transitions, setTransitions] = useState([]);
  const [keplerDatasets, setKeplerDatasets] = useState(null);

  // Week 4 H3 spatial-temporal state
  const [h3Indexed, setH3Indexed] = useState(null);
  const [h3Status, setH3Status] = useState('loading');
  const [h3StatusMessage, setH3StatusMessage] = useState(null);
  const [h3Resolution, setH3Resolution] = useState(DEFAULT_H3_RESOLUTION);
  const [h3Date, setH3Date] = useState(DEFAULT_H3_DATE);
  const [h3Hour, setH3Hour] = useState(DEFAULT_H3_HOUR);
  const [h3IncludeZero, setH3IncludeZero] = useState(false);
  const [h3Playing, setH3Playing] = useState(false);

  // Filter & map engine state
  const [selectedStore, setSelectedStore] = useState(null);
  const [activeEngine, setActiveEngine] = useState('kepler');
  const [layerVisibility, setLayerVisibility] = useState({
    catchments: true,
    transitions: true,
    overlapLens: true,
    h3Hexagons: true,
  });

  const toggleLayer = (layerName) => {
    setLayerVisibility((prev) => ({
      ...prev,
      [layerName]: !prev[layerName],
    }));
  };

  useEffect(() => {
    let active = true;

    async function loadData() {
      let configuredMode = null;
      try {
        setLoading(true);
        // Query backend health to inspect mode ('mock' or 'snowflake') and real connection state
        const health = await api.getHealth();
        if (!active) return;

        configuredMode = health.data_source_mode;

        if (configuredMode === 'snowflake') {
          setDataSource(health.snowflake_connected ? 'snowflake-live' : 'snowflake-connecting');
        } else if (configuredMode === 'mock') {
          setDataSource('mock');
        } else {
          setDataSource('unavailable');
        }

        let storesData;
        if (configuredMode === 'snowflake' && !health.snowflake_connected) {
          // Establish single OAuth session sequentially before dispatching parallel queries
          storesData = await api.getStores();
        }

        const [resolvedStores, kpiData, cannibData, overlapData, transData, keplerData, h3Result] =
          await Promise.all([
            storesData ? Promise.resolve(storesData) : api.getStores(),
            api.getCannibalizationKPIs(),
            api.getStoreCannibalization(),
            api.getPairwiseOverlap(),
            api.getCrossCatchmentTransitions(),
            api.getKeplerDatasets(),
            api.getH3HourlyActivity().catch((h3Err) => ({ __h3Error: h3Err })),
          ]);

        if (!active) return;

        if (configuredMode === 'snowflake') {
          const verifiedHealth = await api.getHealth();
          if (!active) return;
          setDataSource(verifiedHealth.snowflake_connected ? 'snowflake-live' : 'snowflake-unavailable');
        }

        setStores(resolvedStores);
        setKpis(kpiData);
        setCannibalizationData(cannibData);
        setPairwiseOverlap(overlapData);
        setTransitions(transData);
        setKeplerDatasets(keplerData);

        if (h3Result && !h3Result.__h3Error && Array.isArray(h3Result.rows)) {
          const indexed = indexH3HourlyRows(h3Result.rows);
          const initRes = indexed.resolutions.includes(DEFAULT_H3_RESOLUTION)
            ? DEFAULT_H3_RESOLUTION
            : indexed.resolutions[0] || DEFAULT_H3_RESOLUTION;
          const resDates = indexed.datesByResolution[initRes] || [DEFAULT_H3_DATE];
          const initDate = resDates.includes(DEFAULT_H3_DATE) ? DEFAULT_H3_DATE : resDates[0];
          const initHour = getPreferredHourForDate(indexed, initRes, initDate, DEFAULT_H3_HOUR);
          setH3Indexed(indexed);
          setH3Resolution(initRes);
          setH3Date(initDate);
          setH3Hour(initHour);
          setH3Status('ready');
          setH3StatusMessage(null);
        } else {
          setH3Indexed(null);
          setH3Status('unavailable');
          setH3StatusMessage(
            h3Result?.__h3Error?.message || 'H3 hourly endpoint unavailable in current mode.'
          );
        }

        setError(null);
      } catch (err) {
        if (!active) return;
        console.error('Failed to load analytics data:', err);
        setDataSource(configuredMode === 'snowflake' ? 'snowflake-unavailable' : 'unavailable');
        setError(err.message || 'Failed to connect to analytics services.');
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadData();
    return () => {
      active = false;
    };
  }, [retryNonce]);

  // 24-hour IST playback timer
  useEffect(() => {
    if (!h3Playing || h3Status !== 'ready') {
      return undefined;
    }
    const timer = setInterval(() => {
      setH3Hour((prev) => stepH3Hour(prev, 1));
    }, 900);
    return () => clearInterval(timer);
  }, [h3Playing, h3Status]);

  const availableH3Dates = useMemo(() => {
    if (!h3Indexed) return [DEFAULT_H3_DATE];
    return h3Indexed.datesByResolution?.[h3Resolution] || [DEFAULT_H3_DATE];
  }, [h3Indexed, h3Resolution]);

  const observedHoursForSlot = useMemo(() => {
    if (!h3Indexed) return [];
    return h3Indexed.observedHoursMap?.[`${h3Resolution}|${h3Date}`] || [];
  }, [h3Indexed, h3Resolution, h3Date]);

  const h3Slice = useMemo(() => {
    if (h3Status !== 'ready' || !h3Indexed) {
      return null;
    }
    return sliceH3HourlyFrame(h3Indexed, {
      resolution: h3Resolution,
      localDate: h3Date,
      hourOfDay: h3Hour,
      selectedStore,
      includeZeroObservation: h3IncludeZero,
    });
  }, [h3Status, h3Indexed, h3Resolution, h3Date, h3Hour, selectedStore, h3IncludeZero]);

  const handleChangeH3Resolution = (nextRes) => {
    setH3Resolution(nextRes);
    const dates = h3Indexed?.datesByResolution?.[nextRes] || [DEFAULT_H3_DATE];
    if (!dates.includes(h3Date) && dates[0]) {
      setH3Date(dates[0]);
    }
  };

  const handleChangeH3Date = (nextDate) => {
    setH3Playing(false);
    setH3Date(nextDate);
    if (h3Indexed) {
      const nextObserved = h3Indexed.observedHoursMap?.[`${h3Resolution}|${nextDate}`] || [];
      if (!nextObserved.includes(h3Hour) && nextObserved.length > 0) {
        setH3Hour(getPreferredHourForDate(h3Indexed, h3Resolution, nextDate, h3Hour));
      }
    }
  };

  const handleResetH3 = () => {
    setH3Playing(false);
    setH3Resolution(DEFAULT_H3_RESOLUTION);
    setH3Date(DEFAULT_H3_DATE);
    setH3Hour(DEFAULT_H3_HOUR);
    setH3IncludeZero(false);
  };

  return (
    <div className="min-h-screen gp-shell-body text-slate-100 flex flex-col font-sans">
      <Header dataSource={dataSource} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 space-y-5">
        <ErrorBoundary>
          {loading ? (
            <LoadingSpinner />
          ) : error ? (
            <div
              role="alert"
              className="bg-red-950/40 border border-red-800 rounded-xl p-6 text-center text-slate-200 my-4 space-y-3"
            >
              <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-base font-bold text-white">
                  Analytics API Connection Unavailable
                </h2>
                <p className="text-xs text-red-300 font-mono">{error}</p>
                <p className="text-xs text-slate-300">
                  Start the FastAPI backend on port 8000 (default offline mock mode) or verify configured Snowflake connectivity.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDataSource('loading');
                  setRetryNonce((n) => n + 1);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-800 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry Connection</span>
              </button>
            </div>
          ) : (
            <>
              {/* 1. Compact Telemetry KPI Strip */}
              <KPIBanner kpis={kpis} />

              {/* 2. Map-First Spatial Intelligence Workspace */}
              <section id="spatial-workspace" aria-label="Interactive spatial workspace" className="space-y-3">
                <FilterBar
                  stores={stores}
                  selectedStore={selectedStore}
                  onSelectStore={setSelectedStore}
                  layerVisibility={layerVisibility}
                  onToggleLayer={toggleLayer}
                  activeEngine={activeEngine}
                  onChangeEngine={setActiveEngine}
                />

                <KeplerMap
                  stores={stores}
                  cannibalizationData={cannibalizationData}
                  transitions={transitions}
                  keplerDatasets={keplerDatasets}
                  selectedStore={selectedStore}
                  onSelectStore={setSelectedStore}
                  layerVisibility={layerVisibility}
                  h3Slice={h3Slice}
                  h3Enabled={h3Status === 'ready'}
                  activeEngine={activeEngine}
                  onChangeEngine={setActiveEngine}
                />

                <H3TimeControls
                  resolution={h3Resolution}
                  onChangeResolution={handleChangeH3Resolution}
                  availableResolutions={h3Indexed?.resolutions}
                  localDate={h3Date}
                  onChangeDate={handleChangeH3Date}
                  availableDates={availableH3Dates}
                  hourOfDay={h3Hour}
                  onChangeHour={(nextH) => {
                    setH3Playing(false);
                    setH3Hour(nextH);
                  }}
                  observedHours={observedHoursForSlot}
                  isPlaying={h3Playing}
                  onTogglePlay={() => setH3Playing((p) => !p)}
                  onPrevHour={() => {
                    setH3Playing(false);
                    setH3Hour((h) => stepH3Hour(h, -1));
                  }}
                  onNextHour={() => {
                    setH3Playing(false);
                    setH3Hour((h) => stepH3Hour(h, 1));
                  }}
                  onReset={handleResetH3}
                  includeZeroObservation={h3IncludeZero}
                  onToggleIncludeZeroObservation={setH3IncludeZero}
                  summary={h3Slice?.summary || null}
                  h3Status={h3Status}
                  h3StatusMessage={h3StatusMessage}
                  selectedStore={selectedStore}
                />
              </section>

              {/* 3. Meaningful Corridor Analytics Visualizations */}
              <AnalyticsInsights
                stores={stores}
                cannibalizationData={cannibalizationData}
                pairwiseOverlap={pairwiseOverlap}
                transitions={transitions}
                h3Indexed={h3Indexed}
                h3Resolution={h3Resolution}
                h3Date={h3Date}
                h3Hour={h3Hour}
                h3Status={h3Status}
                selectedStore={selectedStore}
                onSelectStore={setSelectedStore}
                onSelectHour={(nextH) => {
                  setH3Playing(false);
                  setH3Hour(nextH);
                }}
              />

              {/* 4. Full-Width Unclipped Metric Tables */}
              <section id="metric-tables" aria-label="Canonical analytical metric tables" className="space-y-4">
                <StoreTable
                  data={cannibalizationData}
                  stores={stores}
                  selectedStore={selectedStore}
                  onSelectStore={setSelectedStore}
                />
                <OverlapMatrix pairs={pairwiseOverlap} stores={stores} selectedStore={selectedStore} />
                <TransitionsPanel transitions={transitions} stores={stores} selectedStore={selectedStore} />
              </section>
            </>
          )}
        </ErrorBoundary>
      </main>

      <footer className="gp-header border-t border-slate-800/80 py-4 px-4 sm:px-6 text-xs text-slate-300">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="font-semibold text-white text-sm tracking-tight">
              GeoPulse · Hyper-Local Retail Mobility Analytics
            </div>
            <p className="text-slate-300 leading-relaxed">
              Candidate stores and pings are synthetic constructs (geopulse_synthetic_v1).
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Basemap tiles © CARTO · Map data © OpenStreetMap contributors.
            </p>
          </div>

          <div className="space-y-1 lg:text-right">
            {kpis && (
              <div className="text-slate-200 leading-relaxed">
                <span className="text-slate-400 font-medium">Observation Window:</span>{' '}
                <span className="font-medium text-white tabular-nums">
                  {formatObservationWindow(
                    kpis.observation_window_start_ist,
                    kpis.observation_window_end_ist,
                    kpis.observation_timezone
                  )}
                </span>
              </div>
            )}
            <p className="text-[11px] text-slate-400 leading-relaxed">
              <span className="font-medium text-amber-400/80">Methodology Disclaimer:</span> Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
