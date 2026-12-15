import React from 'react';
import {
  Clock,
  Hexagon,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  AlertCircle,
} from 'lucide-react';
import { formatIstHourLabel, SUPPORTED_H3_RESOLUTIONS } from '../utils/h3Helpers.js';

export default function H3TimeControls({
  resolution = 9,
  onChangeResolution,
  availableResolutions = SUPPORTED_H3_RESOLUTIONS,
  localDate = '2026-11-16',
  onChangeDate,
  availableDates = ['2026-11-16', '2026-11-17'],
  hourOfDay = 9,
  onChangeHour,
  observedHours = [],
  isPlaying = false,
  onTogglePlay,
  onPrevHour,
  onNextHour,
  onReset,
  includeZeroObservation = false,
  onToggleIncludeZeroObservation,
  summary = null,
  h3Status = 'ready', // 'loading' | 'ready' | 'unavailable' | 'error'
  h3StatusMessage = null,
  selectedStore = null,
}) {
  const observedHourSet = new Set(observedHours || []);
  const resList =
    Array.isArray(availableResolutions) && availableResolutions.length > 0
      ? availableResolutions
      : SUPPORTED_H3_RESOLUTIONS;
  const dateList =
    Array.isArray(availableDates) && availableDates.length > 0
      ? availableDates
      : ['2026-11-16', '2026-11-17'];

  const handleSliderKeyDown = (e) => {
    if (e.key === 'Home') {
      e.preventDefault();
      onChangeHour?.(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChangeHour?.(23);
    }
  };

  return (
    <section
      id="h3-timeline"
      aria-label="GeoPulse H3 Spatial-Temporal Explorer"
      className="gp-panel border border-slate-800 rounded-xl p-3.5 sm:p-4 space-y-2.5 text-xs shadow-lg"
    >
      {/* Top Row: Title, Resolution Switcher, Date Switcher, and Transport Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
            <Hexagon className="w-4 h-4 text-teal-400" />
            <span>H3 24-Hour Spatial-Temporal Controls</span>
          </div>
          <span className="px-2 py-0.5 rounded bg-teal-950/80 border border-teal-800 text-teal-300 font-mono font-semibold">
            {formatIstHourLabel(hourOfDay)}
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono">
            Asia/Kolkata (IST)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Resolution Switcher */}
          <div
            role="group"
            aria-label="H3 Resolution Selector"
            className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5"
          >
            {resList.map((resVal) => {
              const active = Number(resolution) === Number(resVal);
              return (
                <button
                  key={resVal}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeResolution?.(Number(resVal))}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    active
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  Res {resVal} {Number(resVal) === 9 ? '(~174m)' : '(~66m)'}
                </button>
              );
            })}
          </div>

          {/* Date Selector */}
          <div
            role="group"
            aria-label="Local Date Selector"
            className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5"
          >
            {dateList.map((d) => {
              const active = localDate === d;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeDate?.(d)}
                  className={`px-2.5 py-1 rounded-md font-mono font-medium transition-colors ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>

          {/* Playback Controls */}
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={onPrevHour}
              aria-label="Previous hour"
              title="Previous hour"
              className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition-colors"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-pressed={isPlaying}
              aria-label={isPlaying ? 'Pause 24-hour animation' : 'Play 24-hour animation'}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                isPlaying
                  ? 'bg-amber-600 border-amber-500 text-white hover:bg-amber-500'
                  : 'bg-teal-600 border-teal-500 text-white hover:bg-teal-500'
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play 24h'}</span>
            </button>
            <button
              type="button"
              onClick={onNextHour}
              aria-label="Next hour"
              title="Next hour"
              className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onReset}
              aria-label="Reset H3 timeline"
              title="Reset to 2026-11-16 09:00 IST (Res 9)"
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 inline-flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Availability / Error Banner if not ready */}
      {h3Status !== 'ready' && (
        <div
          role="status"
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
        >
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {h3Status === 'loading'
              ? 'Loading H3 hourly mobility cells...'
              : h3StatusMessage ||
                'H3 hourly telemetry is unavailable for the current backend data source.'}
          </span>
        </div>
      )}

      {/* 24-Hour IST Range Slider + Interactive Hour Ticks */}
      {h3Status === 'ready' && (
        <>
          <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1 font-medium text-slate-300">
                <Clock className="w-3 h-3 text-teal-400" />
                <span>Slide IST Hour (00:00 – 23:00)</span>
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300 select-none">
                <input
                  type="checkbox"
                  checked={includeZeroObservation}
                  onChange={(e) => onToggleIncludeZeroObservation?.(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-teal-500 w-3.5 h-3.5"
                />
                <span>Include empty footprint cells (no_observation)</span>
              </label>
            </div>

            <input
              type="range"
              min={0}
              max={23}
              step={1}
              value={hourOfDay}
              aria-label="Hour of day in Asia/Kolkata (IST)"
              aria-valuetext={`${formatIstHourLabel(hourOfDay)} on ${localDate}`}
              onChange={(e) => onChangeHour?.(Number(e.target.value))}
              onKeyDown={handleSliderKeyDown}
              className="w-full accent-teal-500 cursor-pointer"
            />

            {/* 24 Clickable Hour Ticks distinguishing observed vs no_observation hours */}
            <div
              className="grid grid-cols-6 sm:grid-cols-12 lg:grid-cols-[repeat(24,minmax(0,1fr))] gap-1"
              role="group"
              aria-label="Quick IST hour ticks"
            >
              {Array.from({ length: 24 }, (_, h) => {
                const isSelected = Number(hourOfDay) === h;
                const hasData = observedHourSet.has(h);
                return (
                  <button
                    key={h}
                    type="button"
                    aria-label={`${String(h).padStart(2, '0')}:00 IST (${hasData ? 'observed' : 'no observation'})`}
                    aria-pressed={isSelected}
                    onClick={() => onChangeHour?.(h)}
                    className={`py-1 rounded text-[10px] font-mono transition-colors border ${
                      isSelected
                        ? 'bg-teal-600 border-teal-400 text-white font-bold shadow-sm'
                        : hasData
                          ? 'bg-slate-900 border-teal-800/70 text-teal-300 hover:bg-slate-800'
                          : 'bg-slate-950/70 border-dashed border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                    title={`${String(h).padStart(2, '0')}:00 IST — ${
                      hasData ? 'Observed synthetic pings' : 'no_observation (empty hour)'
                    }`}
                  >
                    {String(h).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Honest Slot Telemetry Summary Strip */}
          {summary && (
            <div
              className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-3 ${
                summary.isEmptyHour
                  ? 'bg-amber-950/20 border-amber-800/50 text-amber-200'
                  : 'bg-slate-950/60 border-slate-800 text-slate-200'
              }`}
            >
              {summary.isEmptyHour ? (
                <div className="flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    <strong>No observation</strong> at{' '}
                    <span className="font-mono">{summary.hourLabelIst}</span> on{' '}
                    <span className="font-mono">{summary.localDate}</span> (Res {summary.resolution}
                    {selectedStore ? `, Store ${selectedStore}` : ''}) —{' '}
                    <span className="font-mono">{summary.totalCellsInFootprint}</span> footprint cells have{' '}
                    <span className="font-mono">0</span> pings and <span className="font-mono">NULL</span> movement ratios.
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs w-full justify-between">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>
                      <span className="text-slate-400">Active Cells:</span>{' '}
                      <strong className="font-mono text-teal-300">
                        {summary.observedCells} / {summary.totalCellsInFootprint}
                      </strong>
                    </span>
                    <span>
                      <span className="text-slate-400">Hourly Pings:</span>{' '}
                      <strong className="font-mono text-white">{summary.totalPings}</strong>
                    </span>
                    <span>
                      <span className="text-slate-400">Non-Vehicular Share:</span>{' '}
                      <strong className="font-mono text-cyan-300">
                        {summary.nonVehicularShareDisplay}
                      </strong>
                    </span>
                    <span>
                      <span className="text-slate-400">Dwell Ratio:</span>{' '}
                      <strong className="font-mono text-emerald-300">
                        {summary.stationaryDwellRatioDisplay}
                      </strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                    <span>
                      Catchment Served:{' '}
                      <strong className="font-mono text-blue-300">
                        {summary.exclusiveObservedCells + summary.multiObservedCells}
                      </strong>{' '}
                      ({summary.multiObservedCells} multi-store)
                    </span>
                    <span>
                      Unserved Observed:{' '}
                      <strong className="font-mono text-amber-300">
                        {summary.unservedObservedCells}
                      </strong>
                    </span>
                    <span>
                      Empty (<span className="font-mono">no_observation</span>):{' '}
                      <strong className="font-mono text-slate-400">{summary.emptyCells}</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
