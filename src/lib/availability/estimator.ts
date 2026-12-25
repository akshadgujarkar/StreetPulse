import type { AppEventKind, ConfidenceLevel, ParkingState } from '@/lib/zones/types';

export interface LaneEstimatorEvent {
  kind: AppEventKind;
  timestampMs: number;
}

export interface EstimatorConfig {
  /** Half-life for event decay toward the hourly usual occupancy (default: 600s = 10 min). */
  halfLifeSeconds: number;
  /** Maximum age beyond which old events are ignored (default: 5400s = 90 min). */
  maxEventAgeSeconds: number;
}

export const DEFAULT_ESTIMATOR_CONFIG: EstimatorConfig = {
  halfLifeSeconds: 10 * 60,
  maxEventAgeSeconds: 90 * 60,
};

export interface LaneEstimateInput {
  capacity: number;
  /** Historical/usual occupancy [0..1] for this lane, day type, and hour. */
  usualOccupancy: number;
  /** App-user events ONLY. Never pass true occupancy into the estimator. */
  events: ReadonlyArray<LaneEstimatorEvent>;
  nowMs: number;
  headingThere?: number;
  config?: Partial<EstimatorConfig>;
}

export interface LaneEstimateResult {
  usualOccupancy: number;
  estimatedOccupancy: number;
  estimatedFreeSpaces: number;
  chanceOfParking: number; // 0..100 integer
  p: number; // 0..1
  state: ParkingState;
  confidence: ConfidenceLevel;
  lastUpdatedMs: number | null;
  latestReportAgeSeconds: number | null;
  eventCount: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

export function estimateFreeSpacesFromOccupancy(occupancy: number, capacity: number): number {
  const safeCapacity = Math.max(1, Math.round(capacity));
  return Math.max(0, Math.min(safeCapacity, Math.round((1 - clamp01(occupancy)) * safeCapacity)));
}

export function occupancyToChancePercent(occupancy: number, estimatedFreeSpaces: number): number {
  const occ = clamp01(occupancy);
  if (estimatedFreeSpaces <= 0) {
    return Math.min(15, Math.max(0, Math.round((1 - occ) * 200)));
  }
  const raw = 1 - Math.pow(occ, 3.8);
  return Math.max(0, Math.min(100, Math.round(raw * 100)));
}

export function classifyParkingState(
  chanceOfParking: number,
  estimatedFreeSpaces: number,
): ParkingState {
  if (estimatedFreeSpaces <= 0 || chanceOfParking < 35) {
    return 'UNLIKELY';
  }
  if (chanceOfParking >= 65 && estimatedFreeSpaces >= 2) {
    return 'LIKELY';
  }
  return 'UNCERTAIN';
}

/**
 * Pure estimation engine.
 * Starts from hourly usual occupancy, applies decayed PARKED / LEFT / PASSED_WITHOUT_PARKING
 * app events (with configurable 10-min half-life fading back toward usual occupancy),
 * and outputs free spaces, parking chance (0..100), confidence, and last updated timestamp.
 * Never reads true occupancy.
 */
export function estimateLaneAvailability(input: LaneEstimateInput): LaneEstimateResult {
  const capacity = Math.max(1, Math.round(input.capacity));
  const usual = clamp01(input.usualOccupancy);
  const halfLifeSeconds = Math.max(
    1,
    input.config?.halfLifeSeconds ?? DEFAULT_ESTIMATOR_CONFIG.halfLifeSeconds,
  );
  const maxEventAgeSeconds = Math.max(
    halfLifeSeconds,
    input.config?.maxEventAgeSeconds ?? DEFAULT_ESTIMATOR_CONFIG.maxEventAgeSeconds,
  );

  let parkedWeight = 0;
  let leftWeight = 0;
  let passedWeight = 0;
  let totalWeight = 0;
  let latestPassTimestampMs: number | null = null;
  let lastUpdatedMs: number | null = null;
  let eventCount = 0;

  for (const ev of input.events) {
    if (ev.timestampMs > input.nowMs) continue;
    const ageSeconds = (input.nowMs - ev.timestampMs) / 1000;
    if (ageSeconds > maxEventAgeSeconds) continue;

    eventCount += 1;
    if (lastUpdatedMs === null || ev.timestampMs > lastUpdatedMs) {
      lastUpdatedMs = ev.timestampMs;
    }

    const decay = Math.pow(0.5, ageSeconds / halfLifeSeconds);
    totalWeight += decay;

    if (ev.kind === 'PARKED') {
      parkedWeight += decay;
    } else if (ev.kind === 'LEFT') {
      leftWeight += decay;
    } else if (ev.kind === 'PASSED_WITHOUT_PARKING') {
      passedWeight += decay;
      if (latestPassTimestampMs === null || ev.timestampMs > latestPassTimestampMs) {
        latestPassTimestampMs = ev.timestampMs;
      }
    }
  }

  // Only departures occurring after the latest pass-without-parking relieve the full-lane signal.
  let leftAfterLatestPassWeight = 0;
  if (latestPassTimestampMs !== null) {
    for (const ev of input.events) {
      if (ev.kind !== 'LEFT') continue;
      if (ev.timestampMs <= latestPassTimestampMs || ev.timestampMs > input.nowMs) continue;
      const ageSeconds = (input.nowMs - ev.timestampMs) / 1000;
      if (ageSeconds > maxEventAgeSeconds) continue;
      leftAfterLatestPassWeight += Math.pow(0.5, ageSeconds / halfLifeSeconds);
    }
  }

  // Scale single-event impact cleanly by lane capacity; fades smoothly toward usual as weights -> 0.
  const stepPerEvent = Math.max(0.06, Math.min(0.18, 2.4 / capacity));
  const netFlow = parkedWeight - leftWeight;
  let flowOcc = usual;
  if (netFlow > 0) {
    const push = 1 - Math.exp(-netFlow * stepPerEvent * 1.45);
    flowOcc = usual + (1 - usual) * push;
  } else if (netFlow < 0) {
    const pull = 1 - Math.exp(-Math.abs(netFlow) * stepPerEvent * 1.45);
    flowOcc = usual * (1 - pull);
  }

  // Repeated PASSED_WITHOUT_PARKING pushes estimated occupancy toward full (1.0),
  // while a single isolated pass only nudges moderately to resist 5% noisy reports.
  const effectivePassed = Math.max(0, passedWeight - 0.45 * leftAfterLatestPassWeight);
  const passPull =
    effectivePassed > 0
      ? (effectivePassed * effectivePassed) / (effectivePassed * effectivePassed + 0.75)
      : 0;

  const estimatedOccupancy = clamp01(flowOcc + (1 - flowOcc) * passPull);
  const estimatedFreeSpaces = estimateFreeSpacesFromOccupancy(estimatedOccupancy, capacity);

  let chanceOfParking = occupancyToChancePercent(estimatedOccupancy, estimatedFreeSpaces);
  if ((input.headingThere ?? 0) > 0) {
    const crowd = Math.min(1, (input.headingThere ?? 0) / capacity);
    chanceOfParking = Math.round(chanceOfParking * (1 - 0.25 * crowd));
  }

  const state = classifyParkingState(chanceOfParking, estimatedFreeSpaces);
  const latestReportAgeSeconds =
    lastUpdatedMs !== null ? Math.max(0, Math.round((input.nowMs - lastUpdatedMs) / 1000)) : null;

  const confidence: ConfidenceLevel =
    latestReportAgeSeconds !== null && totalWeight >= 2.5 && latestReportAgeSeconds <= halfLifeSeconds
      ? 'high'
      : latestReportAgeSeconds !== null &&
          totalWeight >= 0.75 &&
          latestReportAgeSeconds <= halfLifeSeconds * 2.5
        ? 'medium'
        : 'low';

  return {
    usualOccupancy: usual,
    estimatedOccupancy: Number(estimatedOccupancy.toFixed(4)),
    estimatedFreeSpaces,
    chanceOfParking,
    p: Number((chanceOfParking / 100).toFixed(4)),
    state,
    confidence,
    lastUpdatedMs,
    latestReportAgeSeconds,
    eventCount,
  };
}

/** Expected seconds until parked and at the destination. Lower is better. */
export function expectedCostSeconds(driveMetres: number, walkMetres: number, p: number): number {
  const ROAD_FACTOR = 1.3;
  const DRIVE_MPS = 4.2;
  const WALK_MPS = 1.2;
  const MISS_PENALTY_S = 360;
  return (
    (driveMetres * ROAD_FACTOR) / DRIVE_MPS +
    (walkMetres * ROAD_FACTOR) / WALK_MPS +
    (1 - clamp01(p)) * MISS_PENALTY_S
  );
}
