import { estimateLaneAvailability } from '@/lib/availability/estimator';
import { encodeGeohash6 } from '@/lib/geo/geohash';
import type { AppEventKind, AvailabilityItemDto, DayType, LaneDefinition, ZoneDto } from '@/lib/zones/types';
import { getLaneUsualOccupancy, LOW_WALK_DEMO_ZONES, SITABULDI_LANES } from './nagpurLanes';
import { getSimIstHour } from './trafficSim';

export function isSimulationForced(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_SIMULATION === 'true';
}

export function getSimulatedZonesInCells(cells: string[]): ZoneDto[] {
  const cellSet = new Set(cells);
  const matched = SITABULDI_LANES.filter((l) => cellSet.has(encodeGeohash6(l.center.lat, l.center.lng)));
  return matched.length > 0 ? matched : [...SITABULDI_LANES];
}

export interface SimObsInput {
  laneId: string;
  kind: AppEventKind;
  timestampMs: number;
}

export function computeSimulatedAvailability(
  lanes: ReadonlyArray<ZoneDto>,
  events: ReadonlyArray<SimObsInput> = [],
  intents: ReadonlyArray<{ zoneId: string; expiresAtMs: number }> = [],
  nowMs: number = Date.now(),
  dayType: DayType = 'weekday',
  halfLifeSeconds = 600,
): AvailabilityItemDto[] {
  const items: AvailabilityItemDto[] = [];
  const hour = getSimIstHour(nowMs);
  const laneLookup = new Map<string, LaneDefinition>(
    [...SITABULDI_LANES, ...LOW_WALK_DEMO_ZONES].map((l) => [l.id, l]),
  );

  for (const laneZone of lanes) {
    const laneMeta = laneLookup.get(laneZone.id);
    const laneCapacity = laneMeta?.laneCapacity ?? laneZone.capacity[0]?.spaces ?? 20;
    const usualOccupancy = laneMeta
      ? getLaneUsualOccupancy(laneMeta, dayType, hour)
      : 0.5;

    const laneEvents = events
      .filter((e) => e.laneId === laneZone.id && e.timestampMs <= nowMs)
      .map((e) => ({ kind: e.kind, timestampMs: e.timestampMs }));

    const activeIntents = intents.filter(
      (i) => i.zoneId === laneZone.id && i.expiresAtMs > nowMs,
    ).length;

    const result = estimateLaneAvailability({
      capacity: laneCapacity,
      usualOccupancy,
      events: laneEvents,
      nowMs,
      headingThere: activeIntents,
      config: { halfLifeSeconds },
    });

    for (const cap of laneZone.capacity) {
      items.push({
        zoneId: laneZone.id,
        group: cap.group,
        p: result.p,
        chanceOfParking: result.chanceOfParking,
        estimatedFreeSpaces: result.estimatedFreeSpaces,
        estimatedOccupancy: result.estimatedOccupancy,
        usualOccupancy: result.usualOccupancy,
        state: result.state,
        confidence: result.confidence,
        lastUpdatedMs: result.lastUpdatedMs,
        latestReportAgeSeconds: result.latestReportAgeSeconds,
        headingThere: activeIntents,
        eventCount: result.eventCount,
        isSimulated: true,
      });
    }
  }

  return items;
}
