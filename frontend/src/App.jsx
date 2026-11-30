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
    async function loadData() {
      try {
        setLoading(true);
        const [storesRes, kpiRes, cannibRes, overlapRes, transRes, keplerRes] = await Promise.all([
          api.getStores(),
          api.getCannibalizationKPIs(),
          api.getStoreCannibalization(),
          api.getPairwiseOverlap(),
          api.getCrossCatchmentTransitions(),
          api.getKeplerDatasets(),
        ]);

        setStores(storesRes.data);
        setKpis(kpiRes.data);
        setCannibalizationData(cannibRes.data);
        setPairwiseOverlap(overlapRes.data);
        setTransitions(transRes.data);
        setKeplerDatasets(keplerRes.data);
        setDataSource(kpiRes.source);
        setError(null);
      } catch (err) {
        console.error('Failed to load analytics data:', err);
        setError(err.message || 'Failed to connect to analytics services.');
      } finally {
        setLoading(false);
      }
    }

    loadData();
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

      <footer className="bg-slate-900 border-t border-slate-800 py-4 px-6 text-center text-xs text-slate-500">
        GeoPulse: Hyper-Local Retail Mobility Analytics — Week 3 Milestone • Candidate stores and pings are synthetic constructs (geopulse_synthetic_v1).
      </footer>
    </div>
  );
}
