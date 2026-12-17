'use client';

import type { Observation } from '@/lib/availability/estimator';
import type { UserRole } from '@/hooks/useAuth';
import {
  isValidPolygonGeometry,
  type AvailabilityItemDto,
  type LatLng,
  type VehicleGroup,
  type ZoneDto,
} from '@/lib/zones/types';
import { NAGPUR_PRESETS, type SimulatedFacility } from './nagpurFacilities';
import { ALL_NAGPUR_ZONES, NAGPUR_PROXY_ZONES } from './nagpurLanes';
import { computeSimulatedAvailability, type SimObsInput } from './simEngine';

const SIM_STORAGE_KEY = 'parkpulse:simulation-state:v2';
const SIM_CHANGE_EVENT = 'parkpulse:simulation-change';

export type SimRole = 'GUEST' | UserRole;
export type SimDataSource = 'excel' | 'proxy';
export type SimWorkflowStep = 'discover' | 'driving' | 'arrived' | 'parked' | 'expired' | 'vacated';

export interface SimZoneRecord extends SimulatedFacility {
  legalStatus: 'DRAFT' | 'VERIFIED' | 'SUSPENDED';
  sourceRef: string | null;
}

export interface SimFeedEvent {
  id: string;
  zoneId: string;
  zoneName: string;
  group: VehicleGroup;
  kind: Observation['kind'];
  source: Observation['source'];
  summary: string;
  createdAtMs: number;
}

export interface SimParkingSession {
  zoneId: string;
  zoneName: string;
  group: VehicleGroup;
  center: LatLng;
  geometry: SimulatedFacility['geometry'];
  durationSeconds: number;
  startedAtMs: number;
  expiresAtMs: number;
}

export interface SimState {
  enabled: boolean;
  dataSource: SimDataSource;
  liveFeedRunning: boolean;
  view3D: boolean;
  role: SimRole;
  staticPosition: LatLng;
  presetId: string;
  workflowStep: SimWorkflowStep;
  drivingTargetZoneId: string | null;
  observations: SimObsInput[];
  feedEvents: SimFeedEvent[];
  intent: { zoneId: string; group: VehicleGroup; expiresAtMs: number } | null;
  session: SimParkingSession | null;
  zones: SimZoneRecord[];
  proxyZones: SimZoneRecord[];
  attendantZoneIds: string[];
}

function toSimRecords(list: ReadonlyArray<SimulatedFacility>): SimZoneRecord[] {
  return list.map((f) => ({
    ...f,
    legalStatus: 'VERIFIED' as const,
    sourceRef: f.sourceNote || 'Parking_slots.xlsx',
  }));
}

export function createDefaultSimState(): SimState {
  return {
    enabled: true,
    dataSource: 'excel',
    liveFeedRunning: true,
    view3D: true,
    role: 'DRIVER',
    staticPosition: NAGPUR_PRESETS[0].coords,
    presetId: NAGPUR_PRESETS[0].id,
    workflowStep: 'discover',
    drivingTargetZoneId: null,
    observations: [],
    feedEvents: [],
    intent: null,
    session: null,
    zones: toSimRecords(ALL_NAGPUR_ZONES),
    proxyZones: toSimRecords(NAGPUR_PROXY_ZONES),
    attendantZoneIds: ALL_NAGPUR_ZONES.slice(0, 4).map((z) => z.id),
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
    if (!raw) {
      return DEFAULT_SIM_STATE;
    }
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    const parsed = JSON.parse(raw) as Partial<SimState>;
    cachedRaw = raw;
    cachedParsed = {
      ...DEFAULT_SIM_STATE,
      ...parsed,
      zones:
        Array.isArray(parsed.zones) && parsed.zones.length > 0
          ? parsed.zones
          : DEFAULT_SIM_STATE.zones,
      proxyZones:
        Array.isArray(parsed.proxyZones) && parsed.proxyZones.length > 0
          ? parsed.proxyZones
          : DEFAULT_SIM_STATE.proxyZones,
      observations: Array.isArray(parsed.observations) ? parsed.observations : [],
      feedEvents: Array.isArray(parsed.feedEvents) ? parsed.feedEvents : [],
      attendantZoneIds: Array.isArray(parsed.attendantZoneIds)
        ? parsed.attendantZoneIds
        : DEFAULT_SIM_STATE.attendantZoneIds,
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

export function getActivePool(state: SimState): SimZoneRecord[] {
  return state.dataSource === 'proxy' ? state.proxyZones : state.zones;
}

export function getSimVerifiedZones(state: SimState): ZoneDto[] {
  return getActivePool(state).filter(
    (z) => z.legalStatus === 'VERIFIED' && isValidPolygonGeometry(z.geometry),
  );
}

export function getSimAvailability(state: SimState, nowMs: number): AvailabilityItemDto[] {
  const verified = getSimVerifiedZones(state);
  const intents = state.intent ? [state.intent] : [];
  return computeSimulatedAvailability(verified, state.observations, intents, nowMs);
}

const KIND_SUMMARY: Record<Observation['kind'], string> = {
  PARKED: 'parked in zone',
  COULD_NOT_PARK: 'reported full',
  LEFT: 'left zone (space opened)',
  SEEN_PLENTY: 'saw plenty of space',
  SEEN_FEW: 'saw a few spaces',
  SEEN_FULL: 'saw zone full',
};

export function addSimObservation(
  zoneId: string,
  group: VehicleGroup,
  kind: Observation['kind'],
  source: Observation['source'],
  nowMs: number = Date.now(),
): void {
  writeSimState((prev) => {
    const zone = getActivePool(prev).find((z) => z.id === zoneId);
    const zoneName = zone?.name ?? 'Nagpur zone';
    const actorLabel = source === 'ATTENDANT' ? 'Attendant (6x)' : group === 'TWO_WHEELER' ? '2W driver' : '4W driver';
    const event: SimFeedEvent = {
      id: `${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      zoneId,
      zoneName,
      group,
      kind,
      source,
      summary: `${actorLabel} ${KIND_SUMMARY[kind]} at ${zoneName}`,
      createdAtMs: nowMs,
    };

    return {
      ...prev,
      observations: [
        ...prev.observations.slice(-240),
        { zoneId, group, kind, source, createdAtMs: nowMs },
      ],
      feedEvents: [event, ...prev.feedEvents].slice(0, 12),
      intent: kind === 'PARKED' || kind === 'COULD_NOT_PARK' ? null : prev.intent,
    };
  });
}

export function seedInitialLiveFeed(nowMs: number): void {
  writeSimState((prev) => {
    if (prev.observations.length > 0) return prev;
    const pool = getActivePool(prev).filter((z) => z.legalStatus === 'VERIFIED');
    if (pool.length === 0) return prev;

    const seededObs: SimObsInput[] = [];
    const seededEvents: SimFeedEvent[] = [];
    const patterns: Array<{ kind: Observation['kind']; source: Observation['source']; ageMs: number }> = [
      { kind: 'SEEN_PLENTY', source: 'DRIVER', ageMs: 60_000 },
      { kind: 'SEEN_FEW', source: 'DRIVER', ageMs: 120_000 },
      { kind: 'SEEN_FULL', source: 'ATTENDANT', ageMs: 90_000 },
      { kind: 'LEFT', source: 'DRIVER', ageMs: 45_000 },
      { kind: 'PARKED', source: 'DRIVER', ageMs: 180_000 },
      { kind: 'SEEN_PLENTY', source: 'ATTENDANT', ageMs: 150_000 },
    ];

    pool.slice(0, 8).forEach((zone, idx) => {
      const cap = zone.capacity[0];
      if (!cap) return;
      const p = patterns[idx % patterns.length];
      const ts = nowMs - p.ageMs;
      seededObs.push({
        zoneId: zone.id,
        group: cap.group,
        kind: p.kind,
        source: p.source,
        createdAtMs: ts,
      });
      seededEvents.push({
        id: `seed-${idx}`,
        zoneId: zone.id,
        zoneName: zone.name,
        group: cap.group,
        kind: p.kind,
        source: p.source,
        summary: `${p.source === 'ATTENDANT' ? 'Attendant (6x)' : 'Driver'} ${KIND_SUMMARY[p.kind]} at ${zone.name}`,
        createdAtMs: ts,
      });
    });

    return {
      ...prev,
      observations: seededObs,
      feedEvents: seededEvents,
    };
  });
}

export function emitRandomLiveFeedTick(nowMs: number, preferredAreaZones?: ZoneDto[]): void {
  writeSimState((prev) => {
    const pool = (preferredAreaZones && preferredAreaZones.length > 0
      ? preferredAreaZones
      : getSimVerifiedZones(prev)
    ).filter((z) => z.capacity.length > 0);
    if (pool.length === 0) return prev;

    const zone = pool[Math.floor(Math.random() * pool.length)];
    const cap = zone.capacity[Math.floor(Math.random() * zone.capacity.length)];
    const kinds: Array<{ kind: Observation['kind']; source: Observation['source'] }> = [
      { kind: 'LEFT', source: 'DRIVER' },
      { kind: 'PARKED', source: 'DRIVER' },
      { kind: 'SEEN_PLENTY', source: 'DRIVER' },
      { kind: 'SEEN_FEW', source: 'DRIVER' },
      { kind: 'COULD_NOT_PARK', source: 'DRIVER' },
      { kind: 'SEEN_PLENTY', source: 'ATTENDANT' },
    ];
    const pick = kinds[Math.floor(Math.random() * kinds.length)];
    const actorLabel =
      pick.source === 'ATTENDANT'
        ? 'Attendant (6x)'
        : cap.group === 'TWO_WHEELER'
          ? '2W driver'
          : '4W driver';

    const event: SimFeedEvent = {
      id: `${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      zoneId: zone.id,
      zoneName: zone.name,
      group: cap.group,
      kind: pick.kind,
      source: pick.source,
      summary: `${actorLabel} ${KIND_SUMMARY[pick.kind]} at ${zone.name}`,
      createdAtMs: nowMs,
    };

    return {
      ...prev,
      observations: [
        ...prev.observations.slice(-240),
        {
          zoneId: zone.id,
          group: cap.group,
          kind: pick.kind,
          source: pick.source,
          createdAtMs: nowMs,
        },
      ],
      feedEvents: [event, ...prev.feedEvents].slice(0, 12),
    };
  });
}

export function setSimIntent(zoneId: string, group: VehicleGroup, nowMs: number = Date.now()): void {
  writeSimState((prev) => ({
    ...prev,
    intent: {
      zoneId,
      group,
      expiresAtMs: nowMs + 15 * 60 * 1000,
    },
  }));
}

export function resetSimState(): void {
  const fresh = createDefaultSimState();
  writeSimState(() => fresh);
}
