import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import KPIBanner from './components/KPIBanner';
import FilterBar from './components/FilterBar';
import KeplerMap from './components/KeplerMap';
import StoreTable from './components/StoreTable';
import OverlapMatrix from './components/OverlapMatrix';
import TransitionsPanel from './components/TransitionsPanel';
import LoadingSpinner from './components/LoadingSpinner';
import ErrorBoundary from './components/ErrorBoundary';
import { api } from './services/api';
import { formatObservationWindow } from './utils/formatters';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dataSource, setDataSource] = useState('loading');

  const [stores, setStores] = useState([]);
  const [kpis, setKpis] = useState(null);
  const [cannibalizationData, setCannibalizationData] = useState([]);
  const [pairwiseOverlap, setPairwiseOverlap] = useState([]);
  const [transitions, setTransitions] = useState([]);
  const [keplerDatasets, setKeplerDatasets] = useState(null);

  // Filter state
  const [selectedStore, setSelectedStore] = useState(null);
  const [layerVisibility, setLayerVisibility] = useState({
    catchments: true,
    transitions: true,
    overlapLens: true,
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

        const [resolvedStores, kpiData, cannibData, overlapData, transData, keplerData] = await Promise.all([
          storesData ? Promise.resolve(storesData) : api.getStores(),
          api.getCannibalizationKPIs(),
          api.getStoreCannibalization(),
          api.getPairwiseOverlap(),
          api.getCrossCatchmentTransitions(),
          api.getKeplerDatasets(),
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
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Header dataSource={dataSource} />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6">
        <ErrorBoundary>
          {loading ? (
            <LoadingSpinner />
          ) : error ? (
            <div className="bg-red-950/40 border border-red-800 rounded-xl p-6 text-center text-red-200">
              <p className="font-semibold">{error}</p>
            </div>
          ) : (
            <>
              {/* 1. KPI Summary Banner */}
              <KPIBanner kpis={kpis} />

              {/* 2. Interactive Store & Layer Filter Bar */}
              <FilterBar
                stores={stores}
                selectedStore={selectedStore}
                onSelectStore={setSelectedStore}
                layerVisibility={layerVisibility}
                onToggleLayer={toggleLayer}
              />

              {/* 3. Kepler.gl Map Topology Visualization */}
              <KeplerMap
                stores={stores}
                cannibalizationData={cannibalizationData}
                transitions={transitions}
                keplerDatasets={keplerDatasets}
                selectedStore={selectedStore}
                onSelectStore={setSelectedStore}
                layerVisibility={layerVisibility}
              />

              {/* 4. Store Cannibalization Table */}
              <StoreTable
                data={cannibalizationData}
                selectedStore={selectedStore}
                onSelectStore={setSelectedStore}
              />

              {/* 5. Lower Grid: Overlap Matrix & Transitions Panel */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <OverlapMatrix pairs={pairwiseOverlap} selectedStore={selectedStore} />
                <TransitionsPanel transitions={transitions} selectedStore={selectedStore} />
              </div>
            </>
          )}
        </ErrorBoundary>
      </main>

      <footer className="bg-slate-900 border-t border-slate-800 py-5 px-4 sm:px-6 text-xs text-slate-300">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="font-semibold text-white text-sm tracking-tight">
              GeoPulse · Hyper-Local Retail Mobility Analytics
            </div>
            <p className="text-slate-300 leading-relaxed">
              Candidate stores and pings are synthetic constructs (geopulse_synthetic_v1).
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
            <p className="text-amber-300 leading-relaxed">
              <span className="font-semibold">Methodology Disclaimer:</span> Synthetic mobility trajectory overlap; not indicative of commercial revenue cannibalization.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
