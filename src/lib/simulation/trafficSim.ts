import {
  estimateFreeSpacesFromOccupancy,
  estimateLaneAvailability,
  type LaneEstimateResult,
  type LaneEstimatorEvent,
} from '@/lib/availability/estimator';
import type { AppEventKind, DayType, LaneDefinition } from '@/lib/zones/types';
import { getLaneUsualOccupancy, SITABULDI_LANES } from './nagpurLanes';

export type SimSpeed = 1 | 10 | 60;

export interface ParkedVehicle {
  id: number;
  isAppUser: boolean;
  leaveAtMs: number;
}

export interface SimEventRecord {
  id: string;
  laneId: string;
  laneName: string;
  kind: AppEventKind;
  timestampMs: number;
  source: 'APP_SIM' | 'APP_DRIVER';
  /** Internal sim-only flag for UI display; never passed to the estimation engine. */
  wasWrongEvent?: boolean;
}

export interface LaneAccuracyStats {
  totalChecks: number;
  engineCorrect: number;
  usualCorrect: number;
}

export interface TrafficSimState {
  seed: number;
  rngState: number;
  simTimeMs: number;
  paused: boolean;
  speed: SimSpeed;
  adoptionRate: number; // 0.05 .. 0.50 (default 0.20)
  halfLifeSeconds: number; // default 600 (10 min)
  dayType: DayType;
  rushHourActiveUntilMs: number | null;
  localEventActive: boolean;
  nonAppFloodLaneId: string | null;
  nonAppFloodRemaining: number;
  /** TRUE occupancy per lane (NEVER read by the estimation engine). */
  trueVehiclesByLane: Record<string, ParkedVehicle[]>;
  /** Only app-user events (plus any manual driver actions in the UI). */
  events: SimEventRecord[];
  /** Persistent wave factor per lane to create realistic non-stationary demand surges. */
  laneWaveByLane: Record<string, number>;
  nextVehicleId: number;
  pendingSimSeconds: number;
  lastAccuracyCheckMs: number;
  accuracy: LaneAccuracyStats;
}

export interface LaneComparisonSnapshot {
  lane: LaneDefinition;
  actualOccupied: number;
  actualFreeSpaces: number;
  actualOccupancy: number;
  actualHasFreeSpace: boolean;
  usualOccupancy: number;
  usualFreeSpaces: number;
  usualHasFreeSpace: boolean;
  estimate: LaneEstimateResult;
  engineHasFreeSpace: boolean;
  engineMatchesActual: boolean;
  usualMatchesActual: boolean;
}

export const WRONG_EVENT_RATE = 0.05;
export const DEFAULT_ADOPTION_RATE = 0.20;
export const DEFAULT_SEED = 20261225;
// 2026-12-25 08:30:00 IST (UTC+05:30)
export const DEFAULT_SIM_START_MS = Date.UTC(2026, 11, 25, 3, 0, 0);

const SUBSTEP_SECONDS = 15;
const SUBSTEP_MS = SUBSTEP_SECONDS * 1000;
const ACCURACY_INTERVAL_MS = 60 * 1000;
const MAX_STORED_EVENTS = 600;
const EVENT_RETENTION_MS = 95 * 60 * 1000;

export function nextPrng(state: number): { value: number; nextState: number } {
  const t = (state + 0x6d2b79f5) | 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: t };
}

export function getSimIstHour(simTimeMs: number): number {
  const istDate = new Date(simTimeMs + 330 * 60_000);
  return istDate.getUTCHours();
}

export function formatSimIstClock(simTimeMs: number): string {
  const istDate = new Date(simTimeMs + 330 * 60_000);
  const hh = String(istDate.getUTCHours()).padStart(2, '0');
  const mm = String(istDate.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} IST`;
}

function drawPrng(sim: { rngState: number }): number {
  const { value, nextState } = nextPrng(sim.rngState);
  sim.rngState = nextState;
  return value;
}

function clampAdoptionRate(rate: number): number {
  if (!Number.isFinite(rate)) return DEFAULT_ADOPTION_RATE;
  return Math.max(0.05, Math.min(0.50, rate));
}

export function createTrafficSimState(options?: {
  seed?: number;
  adoptionRate?: number;
  dayType?: DayType;
  speed?: SimSpeed;
  startTimeMs?: number;
  halfLifeSeconds?: number;
}): TrafficSimState {
  const seed = Math.floor(options?.seed ?? DEFAULT_SEED) || DEFAULT_SEED;
  const adoptionRate = clampAdoptionRate(options?.adoptionRate ?? DEFAULT_ADOPTION_RATE);
  const dayType: DayType = options?.dayType ?? 'weekday';
  const simTimeMs = options?.startTimeMs ?? DEFAULT_SIM_START_MS;
  const hour = getSimIstHour(simTimeMs);

  const rngHolder = { rngState: seed >>> 0 };
  const trueVehiclesByLane: Record<string, ParkedVehicle[]> = {};
  const laneWaveByLane: Record<string, number> = {};
  let nextVehicleId = 1;

  for (const lane of SITABULDI_LANES) {
    const usual = getLaneUsualOccupancy(lane, dayType, hour);
    // Start true occupancy slightly perturbed around the usual hourly curve
    const jitter = (drawPrng(rngHolder) - 0.5) * 0.22;
    const initOcc = Math.max(0.05, Math.min(1, usual + jitter));
    const count = Math.round(initOcc * lane.laneCapacity);
    const vehicles: ParkedVehicle[] = [];
    for (let i = 0; i < count; i++) {
      vehicles.push({
        id: nextVehicleId++,
        isAppUser: drawPrng(rngHolder) < adoptionRate,
        leaveAtMs: simTimeMs + Math.round((8 + drawPrng(rngHolder) * 48) * 60_000),
      });
    }
    trueVehiclesByLane[lane.id] = vehicles;
    laneWaveByLane[lane.id] = 1 + (drawPrng(rngHolder) - 0.5) * 0.35;
  }

  return {
    seed,
    rngState: rngHolder.rngState,
    simTimeMs,
    paused: false,
    speed: options?.speed ?? 1,
    adoptionRate,
    halfLifeSeconds: options?.halfLifeSeconds ?? 600,
    dayType,
    rushHourActiveUntilMs: null,
    localEventActive: dayType === 'event',
    nonAppFloodLaneId: null,
    nonAppFloodRemaining: 0,
    trueVehiclesByLane,
    events: [],
    laneWaveByLane,
    nextVehicleId,
    pendingSimSeconds: 0,
    lastAccuracyCheckMs: simTimeMs,
    accuracy: {
      totalChecks: 0,
      engineCorrect: 0,
      usualCorrect: 0,
    },
  };
}

function maybeCorruptEventKind(
  intended: AppEventKind,
  rngHolder: { rngState: number },
): { kind: AppEventKind; wasWrongEvent: boolean } {
  if (drawPrng(rngHolder) >= WRONG_EVENT_RATE) {
    return { kind: intended, wasWrongEvent: false };
  }
  const alternatives: AppEventKind[] = (
    ['PARKED', 'LEFT', 'PASSED_WITHOUT_PARKING'] as const
  ).filter((k) => k !== intended);
  const pick = alternatives[Math.floor(drawPrng(rngHolder) * alternatives.length)];
  return { kind: pick, wasWrongEvent: true };
}

function appendEvent(
  events: SimEventRecord[],
  lane: LaneDefinition,
  kind: AppEventKind,
  timestampMs: number,
  source: 'APP_SIM' | 'APP_DRIVER',
  wasWrongEvent = false,
): void {
  events.push({
    id: `${timestampMs}-${lane.id.slice(-3)}-${events.length}-${kind}`,
    laneId: lane.id,
    laneName: lane.name,
    kind,
    timestampMs,
    source,
    wasWrongEvent,
  });
}

function estimateSingleLane(
  lane: LaneDefinition,
  events: ReadonlyArray<SimEventRecord>,
  dayType: DayType,
  simTimeMs: number,
  halfLifeSeconds: number,
): LaneEstimateResult {
  const hour = getSimIstHour(simTimeMs);
  const usualOccupancy = getLaneUsualOccupancy(lane, dayType, hour);
  const laneEvents: LaneEstimatorEvent[] = [];
  for (const ev of events) {
    if (ev.laneId === lane.id) {
      laneEvents.push({ kind: ev.kind, timestampMs: ev.timestampMs });
    }
  }
  return estimateLaneAvailability({
    capacity: lane.laneCapacity,
    usualOccupancy,
    events: laneEvents,
    nowMs: simTimeMs,
    config: { halfLifeSeconds },
  });
}

/**
 * Pure step advancing the traffic simulator by `dtSimSeconds` simulated seconds.
 * Advances in 15-second sub-steps for deterministic consistency across 1x, 10x, 60x speeds.
 */
export function advanceTrafficSim(
  prev: TrafficSimState,
  dtSimSeconds: number,
): TrafficSimState {
  if (prev.paused || dtSimSeconds <= 0) return prev;

  const totalPending = (prev.pendingSimSeconds ?? 0) + dtSimSeconds;
  const steps = Math.floor(totalPending / SUBSTEP_SECONDS);
  const pendingSimSeconds = totalPending - steps * SUBSTEP_SECONDS;
  if (steps <= 0) {
    return {
      ...prev,
      pendingSimSeconds,
    };
  }

  const rngHolder = { rngState: prev.rngState };
  let simTimeMs = prev.simTimeMs;
  let nextVehicleId = prev.nextVehicleId;
  let rushHourActiveUntilMs = prev.rushHourActiveUntilMs;
  let nonAppFloodLaneId = prev.nonAppFloodLaneId;
  let nonAppFloodRemaining = prev.nonAppFloodRemaining;
  let lastAccuracyCheckMs = prev.lastAccuracyCheckMs;
  const accuracy: LaneAccuracyStats = { ...prev.accuracy };

  const trueVehiclesByLane: Record<string, ParkedVehicle[]> = {};
  for (const lane of SITABULDI_LANES) {
    trueVehiclesByLane[lane.id] = [...(prev.trueVehiclesByLane[lane.id] ?? [])];
  }
  const laneWaveByLane: Record<string, number> = { ...prev.laneWaveByLane };
  const events: SimEventRecord[] = prev.events.filter(
    (e) => simTimeMs - e.timestampMs <= EVENT_RETENTION_MS,
  );

  for (let s = 0; s < steps; s++) {
    simTimeMs += SUBSTEP_MS;
    if (rushHourActiveUntilMs !== null && simTimeMs > rushHourActiveUntilMs) {
      rushHourActiveUntilMs = null;
    }

    const hour = getSimIstHour(simTimeMs);
    const effectiveDayType: DayType = prev.localEventActive ? 'event' : prev.dayType;

    // 1) Process scheduled departures
    for (const lane of SITABULDI_LANES) {
      const list = trueVehiclesByLane[lane.id];
      const remaining: ParkedVehicle[] = [];
      for (const v of list) {
        if (v.leaveAtMs <= simTimeMs) {
          if (v.isAppUser) {
            const emitted = maybeCorruptEventKind('LEFT', rngHolder);
            appendEvent(events, lane, emitted.kind, simTimeMs, 'APP_SIM', emitted.wasWrongEvent);
          }
        } else {
          remaining.push(v);
        }
      }
      trueVehiclesByLane[lane.id] = remaining;
    }

    // 2) Process non-app burst flood on a single lane if triggered
    if (nonAppFloodLaneId && nonAppFloodRemaining > 0) {
      const floodLane = SITABULDI_LANES.find((l) => l.id === nonAppFloodLaneId);
      if (floodLane) {
        const list = trueVehiclesByLane[floodLane.id];
        const batch = Math.min(3, nonAppFloodRemaining);
        for (let b = 0; b < batch; b++) {
          if (list.length < floodLane.laneCapacity) {
            list.push({
              id: nextVehicleId++,
              isAppUser: false, // non-app drivers do NOT emit app events
              leaveAtMs: simTimeMs + Math.round((30 + drawPrng(rngHolder) * 45) * 60_000),
            });
          }
        }
        nonAppFloodRemaining -= batch;
      } else {
        nonAppFloodRemaining = 0;
      }
      if (nonAppFloodRemaining <= 0) {
        nonAppFloodLaneId = null;
      }
    }

    // 3) Drift per-lane demand waves gently so real traffic diverges from static hourly averages
    for (const lane of SITABULDI_LANES) {
      const currentWave = laneWaveByLane[lane.id] ?? 1;
      const shock = (drawPrng(rngHolder) - 0.5) * 0.14;
      laneWaveByLane[lane.id] = Math.max(0.55, Math.min(1.65, currentWave * 0.96 + 0.04 + shock));
    }

    // 4) Virtual driver arrivals per lane
    const isRushPeak =
      (hour >= 9 && hour <= 11) ||
      (hour >= 17 && hour <= 20) ||
      rushHourActiveUntilMs !== null;
    const rushFactor = rushHourActiveUntilMs !== null ? 1.85 : isRushPeak ? 1.25 : 1.0;
    const eventFactor = prev.localEventActive || effectiveDayType === 'event' ? 1.45 : 1.0;

    for (const lane of SITABULDI_LANES) {
      const usual = getLaneUsualOccupancy(lane, effectiveDayType, hour);
      const wave = laneWaveByLane[lane.id] ?? 1;
      // Mean stay ~35 min => equilibrium turnover rate ~ usual * capacity / 35 min
      const meanStayMin = prev.localEventActive ? 48 : 32;
      const targetOcc = Math.min(1.22, usual * wave * rushFactor * eventFactor);
      const arrivalsPerSubstep =
        ((targetOcc * lane.laneCapacity) / (meanStayMin * 60)) * SUBSTEP_SECONDS;

      // Poisson-like draw (up to 3 arrivals per lane per 15s substep)
      let arrivalCount = Math.floor(arrivalsPerSubstep);
      if (drawPrng(rngHolder) < arrivalsPerSubstep - arrivalCount) {
        arrivalCount += 1;
      }

      for (let a = 0; a < arrivalCount; a++) {
        const isAppUser = drawPrng(rngHolder) < prev.adoptionRate;
        // App users sometimes divert if the estimator already reports 0 free spaces
        let targetLane = lane;
        if (isAppUser) {
          const est = estimateSingleLane(
            lane,
            events,
            effectiveDayType,
            simTimeMs,
            prev.halfLifeSeconds,
          );
          if (est.estimatedFreeSpaces === 0 && drawPrng(rngHolder) < 0.45) {
            const altIdx = Math.floor(drawPrng(rngHolder) * SITABULDI_LANES.length);
            targetLane = SITABULDI_LANES[altIdx];
          }
        }

        const occupiedList = trueVehiclesByLane[targetLane.id];
        if (occupiedList.length < targetLane.laneCapacity) {
          occupiedList.push({
            id: nextVehicleId++,
            isAppUser,
            leaveAtMs:
              simTimeMs +
              Math.round(((prev.localEventActive ? 25 : 16) + drawPrng(rngHolder) * 34) * 60_000),
          });
          if (isAppUser) {
            const emitted = maybeCorruptEventKind('PARKED', rngHolder);
            appendEvent(
              events,
              targetLane,
              emitted.kind,
              simTimeMs,
              'APP_SIM',
              emitted.wasWrongEvent,
            );
          }
        } else {
          // Lane is full: driver passes without parking
          if (isAppUser) {
            const emitted = maybeCorruptEventKind('PASSED_WITHOUT_PARKING', rngHolder);
            appendEvent(
              events,
              targetLane,
              emitted.kind,
              simTimeMs,
              'APP_SIM',
              emitted.wasWrongEvent,
            );
          }
          // Try 1 nearby spillover lane
          const spillover =
            SITABULDI_LANES[
              (SITABULDI_LANES.indexOf(targetLane) + 1 + Math.floor(drawPrng(rngHolder) * 3)) %
                SITABULDI_LANES.length
            ];
          const spillList = trueVehiclesByLane[spillover.id];
          if (spillList.length < spillover.laneCapacity) {
            spillList.push({
              id: nextVehicleId++,
              isAppUser,
              leaveAtMs: simTimeMs + Math.round((18 + drawPrng(rngHolder) * 32) * 60_000),
            });
            if (isAppUser) {
              const emitted = maybeCorruptEventKind('PARKED', rngHolder);
              appendEvent(
                events,
                spillover,
                emitted.kind,
                simTimeMs,
                'APP_SIM',
                emitted.wasWrongEvent,
              );
            }
          } else if (isAppUser) {
            const emitted = maybeCorruptEventKind('PASSED_WITHOUT_PARKING', rngHolder);
            appendEvent(
              events,
              spillover,
              emitted.kind,
              simTimeMs,
              'APP_SIM',
              emitted.wasWrongEvent,
            );
          }
        }
      }
    }

    // 5) Accuracy check every 1 simulated minute across all 8 lanes
    if (simTimeMs - lastAccuracyCheckMs >= ACCURACY_INTERVAL_MS) {
      lastAccuracyCheckMs = simTimeMs;
      for (const lane of SITABULDI_LANES) {
        const actualOccupied = trueVehiclesByLane[lane.id].length;
        const actualHasFree = actualOccupied < lane.laneCapacity;

        const est = estimateSingleLane(
          lane,
          events,
          effectiveDayType,
          simTimeMs,
          prev.halfLifeSeconds,
        );
        const engineHasFree = est.estimatedFreeSpaces >= 1;
        const usual = getLaneUsualOccupancy(lane, effectiveDayType, hour);
        const usualHasFree = estimateFreeSpacesFromOccupancy(usual, lane.laneCapacity) >= 1;

        accuracy.totalChecks += 1;
        if (engineHasFree === actualHasFree) accuracy.engineCorrect += 1;
        if (usualHasFree === actualHasFree) accuracy.usualCorrect += 1;
      }
    }
  }

  return {
    ...prev,
    rngState: rngHolder.rngState,
    simTimeMs,
    rushHourActiveUntilMs,
    nonAppFloodLaneId,
    nonAppFloodRemaining,
    trueVehiclesByLane,
    events: events.slice(-MAX_STORED_EVENTS),
    laneWaveByLane,
    nextVehicleId,
    pendingSimSeconds,
    lastAccuracyCheckMs,
    accuracy,
  };
}

export function getLaneComparisons(state: TrafficSimState): LaneComparisonSnapshot[] {
  const hour = getSimIstHour(state.simTimeMs);
  const effectiveDayType: DayType = state.localEventActive ? 'event' : state.dayType;

  return SITABULDI_LANES.map((lane) => {
    const actualOccupied = (state.trueVehiclesByLane[lane.id] ?? []).length;
    const actualFreeSpaces = Math.max(0, lane.laneCapacity - actualOccupied);
    const actualOccupancy = Number((actualOccupied / lane.laneCapacity).toFixed(4));
    const actualHasFreeSpace = actualFreeSpaces >= 1;

    const usualOccupancy = getLaneUsualOccupancy(lane, effectiveDayType, hour);
    const usualFreeSpaces = estimateFreeSpacesFromOccupancy(usualOccupancy, lane.laneCapacity);
    const usualHasFreeSpace = usualFreeSpaces >= 1;

    const estimate = estimateSingleLane(
      lane,
      state.events,
      effectiveDayType,
      state.simTimeMs,
      state.halfLifeSeconds,
    );
    const engineHasFreeSpace = estimate.estimatedFreeSpaces >= 1;

    return {
      lane,
      actualOccupied,
      actualFreeSpaces,
      actualOccupancy,
      actualHasFreeSpace,
      usualOccupancy,
      usualFreeSpaces,
      usualHasFreeSpace,
      estimate,
      engineHasFreeSpace,
      engineMatchesActual: engineHasFreeSpace === actualHasFreeSpace,
      usualMatchesActual: usualHasFreeSpace === actualHasFreeSpace,
    };
  });
}

export function triggerRushHour(state: TrafficSimState, durationMinutes = 45): TrafficSimState {
  const nextWaves = { ...state.laneWaveByLane };
  for (const lane of SITABULDI_LANES) {
    nextWaves[lane.id] = Math.max(1.25, nextWaves[lane.id] ?? 1.25);
  }
  return {
    ...state,
    rushHourActiveUntilMs: state.simTimeMs + durationMinutes * 60_000,
    laneWaveByLane: nextWaves,
  };
}

export function triggerLocalEvent(state: TrafficSimState, active = true): TrafficSimState {
  return {
    ...state,
    localEventActive: active,
    dayType: active ? 'event' : state.dayType === 'event' ? 'weekday' : state.dayType,
  };
}

export function triggerNonAppFlood(
  state: TrafficSimState,
  laneId: string = SITABULDI_LANES[0].id,
): TrafficSimState {
  const target = SITABULDI_LANES.find((l) => l.id === laneId) ?? SITABULDI_LANES[0];
  const existing = state.trueVehiclesByLane[target.id] ?? [];
  const needed = Math.max(0, target.laneCapacity - existing.length);
  const immediateAddCount = Math.min(needed, Math.ceil(target.laneCapacity * 0.85));
  const updatedList = [...existing];
  let nextVehicleId = state.nextVehicleId;
  const rngHolder = { rngState: state.rngState };

  for (let i = 0; i < immediateAddCount; i++) {
    updatedList.push({
      id: nextVehicleId++,
      isAppUser: false,
      leaveAtMs: state.simTimeMs + Math.round((35 + drawPrng(rngHolder) * 40) * 60_000),
    });
  }

  return {
    ...state,
    rngState: rngHolder.rngState,
    nextVehicleId,
    nonAppFloodLaneId: target.id,
    nonAppFloodRemaining: Math.max(0, needed - immediateAddCount) + 6,
    trueVehiclesByLane: {
      ...state.trueVehiclesByLane,
      [target.id]: updatedList,
    },
  };
}

export function recordManualDriverEvent(
  state: TrafficSimState,
  laneId: string,
  kind: AppEventKind,
): TrafficSimState {
  const lane = SITABULDI_LANES.find((l) => l.id === laneId);
  if (!lane) return state;

  const list = [...(state.trueVehiclesByLane[lane.id] ?? [])];
  let nextVehicleId = state.nextVehicleId;

  if (kind === 'PARKED' && list.length < lane.laneCapacity) {
    list.push({
      id: nextVehicleId++,
      isAppUser: true,
      leaveAtMs: state.simTimeMs + 35 * 60_000,
    });
  } else if (kind === 'LEFT' && list.length > 0) {
    const idx = list.findIndex((v) => v.isAppUser);
    list.splice(idx >= 0 ? idx : 0, 1);
  }

  const events = [...state.events];
  appendEvent(events, lane, kind, state.simTimeMs, 'APP_DRIVER', false);

  return {
    ...state,
    nextVehicleId,
    trueVehiclesByLane: {
      ...state.trueVehiclesByLane,
      [lane.id]: list,
    },
    events: events.slice(-MAX_STORED_EVENTS),
  };
}

export function getEffectiveSimTimeMs(state: Pick<TrafficSimState, 'simTimeMs' | 'pendingSimSeconds'>): number {
  return state.simTimeMs + Math.round((state.pendingSimSeconds ?? 0) * 1000);
}

export function getAccuracyPercentages(accuracy: LaneAccuracyStats): {
  engineAccuracyPct: number | null;
  usualAccuracyPct: number | null;
  liftPct: number | null;
} {
  if (accuracy.totalChecks === 0) {
    return { engineAccuracyPct: null, usualAccuracyPct: null, liftPct: null };
  }
  const engineAccuracyPct = Number(
    ((accuracy.engineCorrect / accuracy.totalChecks) * 100).toFixed(1),
  );
  const usualAccuracyPct = Number(
    ((accuracy.usualCorrect / accuracy.totalChecks) * 100).toFixed(1),
  );
  const liftPct = Number((engineAccuracyPct - usualAccuracyPct).toFixed(1));
  return { engineAccuracyPct, usualAccuracyPct, liftPct };
}

export function runAdoptionBenchmark(options?: {
  seed?: number;
  minutes?: number;
  adoptionRates?: readonly number[];
}) {
  const seed = options?.seed ?? DEFAULT_SEED;
  const minutes = options?.minutes ?? 720; // 12 hours (08:30 -> 20:30)
  const rates = options?.adoptionRates ?? [0.05, 0.20, 0.50];

  return rates.map((adoptionRate) => {
    let sim = createTrafficSimState({ seed, adoptionRate });
    for (let m = 0; m < minutes; m++) {
      // Inject realistic mid-day rush and non-app burst at fixed simulated times
      if (m === 180) sim = triggerRushHour(sim, 45);
      if (m === 360) sim = triggerNonAppFlood(sim, SITABULDI_LANES[1].id);
      sim = advanceTrafficSim(sim, 60);
    }
    const pct = getAccuracyPercentages(sim.accuracy);
    return {
      adoptionPct: Math.round(adoptionRate * 100),
      totalChecks: sim.accuracy.totalChecks,
      eventsEmitted: sim.events.length,
      ...pct,
    };
  });
}
