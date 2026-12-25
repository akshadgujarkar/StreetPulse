'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SITABULDI_LANES } from '@/lib/simulation/nagpurLanes';
import {
  resetSimState,
  setSimAdoptionRate,
  setSimDayType,
  setSimPaused,
  setSimSeedAndReset,
  setSimSpeed,
  triggerSimLocalEvent,
  triggerSimNonAppFlood,
  triggerSimRushHour,
  type SimState,
} from '@/lib/simulation/simClientStore';
import {
  formatSimIstClock,
  getAccuracyPercentages,
  getEffectiveSimTimeMs,
  getLaneComparisons,
  type SimSpeed,
} from '@/lib/simulation/trafficSim';
import { formatReportAge } from '@/lib/zones/filterAndRank';
import type { ConfidenceLevel, DayType, ParkingState } from '@/lib/zones/types';

interface DemoDashboardProps {
  simState: SimState;
  onSwitchToDriver?: () => void;
}

const STATE_BADGE: Record<ParkingState, string> = {
  LIKELY: 'bg-green-700 text-white border-green-700',
  UNCERTAIN: 'bg-amber-400 text-amber-950 border-amber-400',
  UNLIKELY: 'bg-red-600 text-white border-red-600',
};

const STATE_LABEL: Record<ParkingState, string> = {
  LIKELY: 'Likely',
  UNCERTAIN: 'Uncertain',
  UNLIKELY: 'Unlikely',
};

const CONFIDENCE_BADGE: Record<ConfidenceLevel, string> = {
  high: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  medium: 'bg-amber-50 text-amber-900 border-amber-200',
  low: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function DemoDashboard({ simState, onSwitchToDriver }: DemoDashboardProps) {
  const { trafficSim } = simState;
  const [seedInput, setSeedInput] = useState(() => String(trafficSim.seed));
  const [floodLaneId, setFloodLaneId] = useState(SITABULDI_LANES[0].id);

  const comparisons = useMemo(() => getLaneComparisons(trafficSim), [trafficSim]);
  const accuracy = useMemo(
    () => getAccuracyPercentages(trafficSim.accuracy),
    [trafficSim.accuracy],
  );
  const simClock = formatSimIstClock(getEffectiveSimTimeMs(trafficSim));
  const adoptionPct = Math.round(trafficSim.adoptionRate * 100);
  const recentEvents = useMemo(() => [...trafficSim.events].reverse().slice(0, 12), [trafficSim.events]);
  const wrongEventsCount = useMemo(
    () => trafficSim.events.filter((e) => e.wasWrongEvent).length,
    [trafficSim.events],
  );
  const rushActive =
    trafficSim.rushHourActiveUntilMs !== null &&
    trafficSim.rushHourActiveUntilMs > trafficSim.simTimeMs;

  return (
    <div className="min-h-dvh bg-[#f4f7fb] pb-24 text-slate-900 md:pb-10">
      <div className="mx-auto max-w-[1440px] space-y-4 px-3 pt-3 sm:px-6 sm:pt-5">
        {/* Header / SIMULATED Banner */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-blue-800">
              SIMULATED DATA
            </span>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">
              ParkPulse · Live Estimator vs True Occupancy Demo
            </h1>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-800">
              {simClock}
            </span>
            {rushActive && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                Rush hour surge active
              </span>
            )}
            {trafficSim.localEventActive && (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-900">
                Local event active
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onSwitchToDriver ? (
              <button
                type="button"
                onClick={onSwitchToDriver}
                className="min-h-10 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
              >
                ← Driver screen
              </button>
            ) : (
              <Link
                href="/"
                className="inline-flex min-h-10 items-center rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
              >
                ← Driver screen
              </Link>
            )}
          </div>
        </header>

        {/* Live Accuracy Panel */}
        <section aria-label="Live accuracy metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
              Estimation engine accuracy
            </p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-950">
              {accuracy.engineAccuracyPct !== null ? `${accuracy.engineAccuracyPct}%` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {trafficSim.accuracy.engineCorrect} / {trafficSim.accuracy.totalChecks} checks correct
              (blind to true occupancy)
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Usual occupancy alone
            </p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-950">
              {accuracy.usualAccuracyPct !== null ? `${accuracy.usualAccuracyPct}%` : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {trafficSim.accuracy.usualCorrect} / {trafficSim.accuracy.totalChecks} checks using
              hourly baseline only
            </p>
          </div>

          <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
              App events added value
            </p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-950">
              {accuracy.liftPct !== null
                ? `${accuracy.liftPct >= 0 ? '+' : ''}${accuracy.liftPct}%`
                : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Accuracy gain over usual occupancy alone at {adoptionPct}% adoption
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              App-user event stream
            </p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-950">
              {trafficSim.events.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Active window events ({wrongEventsCount} noisy / ~5% wrong events)
            </p>
          </div>
        </section>

        {/* Controls + Scenario Triggers */}
        <section
          aria-label="Simulator controls and triggers"
          className="grid gap-4 lg:grid-cols-12"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
              Simulation Controls
            </h2>

            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {/* Adoption slider */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <div className="flex items-center justify-between">
                  <label htmlFor="adoption-slider" className="text-xs font-bold text-slate-700">
                    App-user adoption share
                  </label>
                  <span className="rounded-md bg-blue-600 px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {adoptionPct}%
                  </span>
                </div>
                <input
                  id="adoption-slider"
                  type="range"
                  min={5}
                  max={50}
                  step={1}
                  value={adoptionPct}
                  onChange={(e) => setSimAdoptionRate(Number(e.target.value) / 100)}
                  className="mt-2.5 w-full accent-blue-600"
                />
                <div className="mt-1 flex justify-between text-[11px] font-semibold text-slate-400">
                  <span>5%</span>
                  <span>20% default</span>
                  <span>50%</span>
                </div>
              </div>

              {/* Pause & Speed */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <span className="block text-xs font-bold text-slate-700">Playback &amp; speed</span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSimPaused(!trafficSim.paused)}
                    className={`min-h-10 rounded-xl px-3.5 text-xs font-bold text-white transition ${
                      trafficSim.paused
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    {trafficSim.paused ? 'Resume' : 'Pause'}
                  </button>
                  {([1, 10, 60] as const satisfies ReadonlyArray<SimSpeed>).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      aria-pressed={trafficSim.speed === spd}
                      onClick={() => setSimSpeed(spd)}
                      className={`min-h-10 rounded-xl border px-3 text-xs font-bold transition ${
                        trafficSim.speed === spd
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Day type */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <span className="block text-xs font-bold text-slate-700">Day profile</span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(['weekday', 'weekend', 'event'] as const satisfies ReadonlyArray<DayType>).map(
                    (dt) => (
                      <button
                        key={dt}
                        type="button"
                        aria-pressed={trafficSim.dayType === dt}
                        onClick={() => setSimDayType(dt)}
                        className={`min-h-10 rounded-xl border px-3 text-xs font-bold capitalize transition ${
                          trafficSim.dayType === dt
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {dt}
                      </button>
                    ),
                  )}
                </div>
              </div>

              {/* Fixed random seed */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(seedInput);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    setSimSeedAndReset(parsed);
                  }
                }}
                className="rounded-xl border border-slate-100 bg-slate-50/80 p-3"
              >
                <label htmlFor="sim-seed-input" className="block text-xs font-bold text-slate-700">
                  Fixed random seed
                </label>
                <div className="mt-2 flex gap-1.5">
                  <input
                    id="sim-seed-input"
                    type="number"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-xs font-bold text-slate-900"
                  />
                  <button
                    type="submit"
                    className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 hover:bg-slate-100"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => resetSimState()}
                    className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    Reset
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Scenario Triggers */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
              Scenario Triggers
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Test how the blind estimation engine reacts to sudden real-world surges.
            </p>

            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => triggerSimRushHour()}
                  className="min-h-11 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-950 transition hover:bg-amber-100"
                >
                  Trigger rush hour
                </button>
                <button
                  type="button"
                  onClick={() => triggerSimLocalEvent()}
                  aria-pressed={trafficSim.localEventActive}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                    trafficSim.localEventActive
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-rose-300 bg-rose-50 text-rose-950 hover:bg-rose-100'
                  }`}
                >
                  {trafficSim.localEventActive ? 'Local event ON' : 'Trigger local event'}
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <label
                  htmlFor="flood-lane-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                >
                  Non-app vehicle surge on one lane
                </label>
                <div className="mt-1.5 flex gap-2">
                  <select
                    id="flood-lane-select"
                    value={floodLaneId}
                    onChange={(e) => setFloodLaneId(e.target.value)}
                    className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-900"
                  >
                    {SITABULDI_LANES.map((lane) => (
                      <option key={lane.id} value={lane.id}>
                        {lane.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => triggerSimNonAppFlood(floodLaneId)}
                    className="min-h-10 shrink-0 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-slate-800"
                  >
                    Fill lane (non-app)
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Side-by-side Actual vs Estimated Table */}
        <section
          aria-label="Actual vs estimated per lane"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
                Actual vs Estimated per Lane (Sitabuldi · 8 Lanes · SIMULATED)
              </h2>
              <p className="text-xs text-slate-500">
                The estimator never reads true occupancy; it uses only hourly usual patterns and
                app-user events.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              Half-life: {Math.round(trafficSim.halfLifeSeconds / 60)} min
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-2.5">Lane</th>
                  <th className="px-4 py-2.5">Actual (TRUE · SIMULATED)</th>
                  <th className="px-4 py-2.5">Estimated (Blind Engine)</th>
                  <th className="px-4 py-2.5">Usual Pattern</th>
                  <th className="px-4 py-2.5">Confidence &amp; Update</th>
                  <th className="px-4 py-2.5">Free-Space Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparisons.map((row) => {
                  const actualPct = Math.round(row.actualOccupancy * 100);
                  const estPct = Math.round(row.estimate.estimatedOccupancy * 100);
                  const usualPct = Math.round(row.usualOccupancy * 100);
                  return (
                    <tr key={row.lane.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-950">{row.lane.name}</p>
                        <p className="text-xs text-slate-500">Capacity: {row.lane.laneCapacity} spaces</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-between gap-2 text-xs font-bold">
                          <span className="tabular-nums text-slate-900">
                            {row.actualFreeSpaces} free ({row.actualOccupied}/{row.lane.laneCapacity})
                          </span>
                          <span className="font-mono text-slate-600">{actualPct}%</span>
                        </div>
                        <div className="mt-1 h-2 w-40 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${
                              row.actualFreeSpaces === 0 ? 'bg-red-600' : 'bg-slate-800'
                            }`}
                            style={{ width: `${actualPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-extrabold ${
                              STATE_BADGE[row.estimate.state]
                            }`}
                          >
                            {STATE_LABEL[row.estimate.state]} · {row.estimate.chanceOfParking}%
                          </span>
                          <span className="text-xs font-bold tabular-nums text-slate-700">
                            ~{row.estimate.estimatedFreeSpaces} free ({estPct}%)
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-44 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${
                              row.estimate.state === 'LIKELY'
                                ? 'bg-green-600'
                                : row.estimate.state === 'UNCERTAIN'
                                  ? 'bg-amber-500'
                                  : 'bg-red-600'
                            }`}
                            style={{ width: `${estPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold tabular-nums text-slate-700">
                        {usualPct}% occ · ~{row.usualFreeSpaces} free
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold capitalize ${
                            CONFIDENCE_BADGE[row.estimate.confidence]
                          }`}
                        >
                          {row.estimate.confidence}
                        </span>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatReportAge(row.estimate.latestReportAgeSeconds)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs font-bold">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                            row.engineMatchesActual
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-rose-50 text-rose-800'
                          }`}
                        >
                          {row.engineMatchesActual ? '✓ Engine match' : '✕ Engine miss'}
                        </span>
                        <p className="mt-1 text-[11px] font-medium text-slate-500">
                          Usual alone: {row.usualMatchesActual ? '✓ match' : '✕ miss'}
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent App Events */}
        <section
          aria-label="Recent simulated app events"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
        >
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
            Recent App-User Events (SIMULATED)
          </h2>
          {recentEvents.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No app events emitted yet. Keep simulation running or trigger rush hour.
            </p>
          ) : (
            <ul className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {recentEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">{ev.laneName}</p>
                    <p className="text-[11px] text-slate-500">
                      {formatSimIstClock(ev.timestampMs)}
                      {ev.wasWrongEvent ? ' · simulated 5% wrong event' : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                      ev.kind === 'LEFT'
                        ? 'bg-emerald-100 text-emerald-900'
                        : ev.kind === 'PARKED'
                          ? 'bg-blue-100 text-blue-900'
                          : 'bg-rose-100 text-rose-900'
                    }`}
                  >
                    {ev.kind}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="text-center text-xs text-slate-500">
          All data shown is SIMULATED (software-only, no sensors/cameras/attendants). Automatic park
          and leave detection on real phones is future work requiring a mobile app.
        </p>
      </div>
    </div>
  );
}
