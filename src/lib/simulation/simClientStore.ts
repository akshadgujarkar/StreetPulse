'use client';

import type {
  AppEventKind,
  AvailabilityItemDto,
  DayType,
  LatLng,
  VehicleGroup,
  ZoneDto,
} from '@/lib/zones/types';
import { NAGPUR_PRESETS } from './nagpurFacilities';
import { LOW_WALK_DEMO_ZONES, SITABULDI_LANES } from './nagpurLanes';
import { computeSimulatedAvailability } from './simEngine';
import {
  advanceTrafficSim,
  createTrafficSimState,
  DEFAULT_SEED,
  recordManualDriverEvent,
  type SimSpeed,
  type TrafficSimState,
  triggerLocalEvent,
  triggerNonAppFlood,
  triggerRushHour,
} from './trafficSim';

const SIM_STORAGE_KEY = 'parkpulse:simulation-state:v3';
const SIM_CHANGE_EVENT = 'parkpulse:simulation-change';

export type SimWorkflowStep = 'discover' | 'driving' | 'arrived' | 'parked';

export interface SimParkedVehicleInfo {
  zoneId: string;
  zoneName: string;
  group: VehicleGroup;
  center: LatLng;
  geometry: ZoneDto['geometry'];
  parkedAtMs: number;
}

export interface SimState {
  view3D: boolean;
  staticPosition: LatLng;
  presetId: string;
  workflowStep: SimWorkflowStep;
  drivingTargetZoneId: string | null;
  intent: { zoneId: string; group: VehicleGroup; expiresAtMs: number } | null;
  parkedAt: SimParkedVehicleInfo | null;
  trafficSim: TrafficSimState;
}

export function createDefaultSimState(options?: {
  seed?: number;
  adoptionRate?: number;
  dayType?: DayType;
  speed?: SimSpeed;
}): SimState {
  return {
    view3D: false,
    staticPosition: NAGPUR_PRESETS[0].coords,
    presetId: NAGPUR_PRESETS[0].id,
    workflowStep: 'discover',
    drivingTargetZoneId: null,
    intent: null,
    parkedAt: null,
    trafficSim: createTrafficSimState(options),
  };
}

const DEFAULT_SIM_STATE: SimState = createDefaultSimState();

export function getServerSimSnapshot(): SimState {
  return DEFAULT_SIM_STATE;
}

let cachedRaw: string | null = null;
let cachedParsed: SimState = DEFAULT_SIM_STATE;

export function readSimState(): SimState {
  if (typeof window === 'undefined') return DEFAULT_SIM_STATE;
  try {
    const raw = localStorage.getItem(SIM_STORAGE_KEY);
    if (!raw) return DEFAULT_SIM_STATE;
    if (raw === cachedRaw) return cachedParsed;
    const parsed = JSON.parse(raw) as Partial<SimState>;
    if (!parsed.trafficSim || !parsed.trafficSim.trueVehiclesByLane) {
      return DEFAULT_SIM_STATE;
    }
    cachedRaw = raw;
    cachedParsed = {
      ...DEFAULT_SIM_STATE,
      ...parsed,
    };
    return cachedParsed;
  } catch {
    return DEFAULT_SIM_STATE;
  }
}

export function writeSimState(updater: (prev: SimState) => SimState): SimState {
  const prev = readSimState();
  const next = updater(prev);
  cachedParsed = next;
  if (typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(next);
      cachedRaw = serialized;
      localStorage.setItem(SIM_STORAGE_KEY, serialized);
      window.dispatchEvent(new Event(SIM_CHANGE_EVENT));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function subscribeSimState(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', callback);
  window.addEventListener(SIM_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(SIM_CHANGE_EVENT, callback);
  };
}

export function getSimLanes(): ZoneDto[] {
  return [...SITABULDI_LANES];
}

export function getLowWalkSimLanes(): ZoneDto[] {
  return [...LOW_WALK_DEMO_ZONES];
}

export function getSimAvailability(state: SimState): AvailabilityItemDto[] {
  const { trafficSim } = state;
  const intents = state.intent ? [state.intent] : [];
  const effectiveDayType: DayType = trafficSim.localEventActive ? 'event' : trafficSim.dayType;
  return computeSimulatedAvailability(
    SITABULDI_LANES,
    trafficSim.events.map((e) => ({
      laneId: e.laneId,
      kind: e.kind,
      timestampMs: e.timestampMs,
    })),
    intents,
    trafficSim.simTimeMs,
    effectiveDayType,
    trafficSim.halfLifeSeconds,
  );
}

export function getLowWalkSimAvailability(state: SimState): AvailabilityItemDto[] {
  const { trafficSim } = state;
  const intents = state.intent ? [state.intent] : [];
  const effectiveDayType: DayType = trafficSim.localEventActive ? 'event' : trafficSim.dayType;
  return computeSimulatedAvailability(
    LOW_WALK_DEMO_ZONES,
    trafficSim.events.map((e) => ({
      laneId: e.laneId,
      kind: e.kind,
      timestampMs: e.timestampMs,
    })),
    intents,
    trafficSim.simTimeMs,
    effectiveDayType,
    trafficSim.halfLifeSeconds,
  );
}

export function stepTrafficSimTick(dtRealSeconds: number): void {
  writeSimState((prev) => {
    if (prev.trafficSim.paused) return prev;
    const dtSimSeconds = dtRealSeconds * prev.trafficSim.speed;
    return {
      ...prev,
      trafficSim: advanceTrafficSim(prev.trafficSim, dtSimSeconds),
    };
  });
}

export function setSimPaused(paused: boolean): void {
  writeSimState((prev) => ({
    ...prev,
    trafficSim: { ...prev.trafficSim, paused },
  }));
}

export function setSimSpeed(speed: SimSpeed): void {
  writeSimState((prev) => ({
    ...prev,
    trafficSim: { ...prev.trafficSim, speed },
  }));
}

export function setSimAdoptionRate(adoptionRate: number): void {
  const clamped = Math.max(0.05, Math.min(0.50, adoptionRate));
  writeSimState((prev) => ({
    ...prev,
    trafficSim: { ...prev.trafficSim, adoptionRate: clamped },
  }));
}

export function setSimDayType(dayType: DayType): void {
  writeSimState((prev) => ({
    ...prev,
    trafficSim: {
      ...prev.trafficSim,
      dayType,
      localEventActive: dayType === 'event',
    },
  }));
}

export function setSimSeedAndReset(seed: number): void {
  const cleanSeed = Math.floor(seed) || DEFAULT_SEED;
  writeSimState((prev) => ({
    ...createDefaultSimState({
      seed: cleanSeed,
      adoptionRate: prev.trafficSim.adoptionRate,
      dayType: prev.trafficSim.dayType,
      speed: prev.trafficSim.speed,
    }),
    view3D: prev.view3D,
    presetId: prev.presetId,
    staticPosition: prev.staticPosition,
  }));
}

export function triggerSimRushHour(): void {
  writeSimState((prev) => ({
    ...prev,
    trafficSim: triggerRushHour(prev.trafficSim, 45),
  }));
}

export function triggerSimLocalEvent(): void {
  writeSimState((prev) => ({
    ...prev,
    trafficSim: triggerLocalEvent(prev.trafficSim, !prev.trafficSim.localEventActive),
  }));
}

export function triggerSimNonAppFlood(laneId: string): void {
  writeSimState((prev) => ({
    ...prev,
    trafficSim: triggerNonAppFlood(prev.trafficSim, laneId),
  }));
}

export function emitDriverAppEvent(laneId: string, kind: AppEventKind): void {
  writeSimState((prev) => ({
    ...prev,
    trafficSim: recordManualDriverEvent(prev.trafficSim, laneId, kind),
    intent: kind === 'PARKED' || kind === 'PASSED_WITHOUT_PARKING' ? null : prev.intent,
  }));
}

export function setSimIntent(zoneId: string, group: VehicleGroup): void {
  writeSimState((prev) => ({
    ...prev,
    intent: {
      zoneId,
      group,
      expiresAtMs: prev.trafficSim.simTimeMs + 15 * 60 * 1000,
    },
  }));
}

export function resetSimState(): void {
  writeSimState((prev) =>
    createDefaultSimState({
      seed: prev.trafficSim.seed,
      adoptionRate: prev.trafficSim.adoptionRate,
      dayType: prev.trafficSim.dayType,
      speed: prev.trafficSim.speed,
    }),
  );
}
