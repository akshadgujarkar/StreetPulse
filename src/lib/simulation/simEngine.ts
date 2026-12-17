import { estimate, type Observation } from '@/lib/availability/estimator';
import { encodeGeohash6 } from '@/lib/geo/geohash';
import type { AvailabilityItemDto, ZoneDto } from '@/lib/zones/types';
import { NAGPUR_EXCEL_FACILITIES } from './nagpurFacilities';
import { ALL_NAGPUR_ZONES, NAGPUR_PROXY_ZONES } from './nagpurLanes';

export function isSimulationForced(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_SIMULATION === 'true';
}

export function getSimulatedZonesInCells(
  cells: string[],
  source: 'excel' | 'proxy' = 'excel',
): ZoneDto[] {
  const pool = source === 'proxy' ? NAGPUR_PROXY_ZONES : ALL_NAGPUR_ZONES;
  const cellSet = new Set(cells);
  const matched = pool.filter((f) => cellSet.has(encodeGeohash6(f.center.lat, f.center.lng)));
  if (matched.length > 0) {
    return matched;
  }
  // Proxy fallback if requested cells are in Nagpur and Excel yielded none
  if (source === 'excel') {
    const proxyMatched = NAGPUR_PROXY_ZONES.filter((f) =>
      cellSet.has(encodeGeohash6(f.center.lat, f.center.lng)),
    );
    if (proxyMatched.length > 0) return proxyMatched;
  }
  return NAGPUR_EXCEL_FACILITIES.length > 0 ? [] : [...NAGPUR_PROXY_ZONES];
}

export interface SimObsInput {
  zoneId: string;
  group: 'TWO_WHEELER' | 'FOUR_WHEELER';
  kind: Observation['kind'];
  source: Observation['source'];
  createdAtMs: number;
}

export function computeSimulatedAvailability(
  zones: ReadonlyArray<ZoneDto>,
  observations: ReadonlyArray<SimObsInput> = [],
  intents: ReadonlyArray<{ zoneId: string; group: 'TWO_WHEELER' | 'FOUR_WHEELER'; expiresAtMs: number }> = [],
  nowMs: number = Date.now(),
): AvailabilityItemDto[] {
  const items: AvailabilityItemDto[] = [];
  const ninetyMinAgo = nowMs - 90 * 60 * 1000;

  for (const zone of zones) {
    for (const cap of zone.capacity) {
      const relevantObs = observations
        .filter(
          (o) =>
            o.zoneId === zone.id &&
            o.group === cap.group &&
            o.createdAtMs >= ninetyMinAgo &&
            o.createdAtMs <= nowMs,
        )
        .map((o) => ({
          kind: o.kind,
          source: o.source,
          reliability: 1,
          ageSeconds: Math.max(0, Math.round((nowMs - o.createdAtMs) / 1000)),
        }));

      const activeIntents = intents.filter(
        (i) => i.zoneId === zone.id && i.group === cap.group && i.expiresAtMs > nowMs,
      ).length;

      const result = estimate({
        capacity: cap.spaces,
        surveyP: 0.6,
        histYes: 0,
        histTotal: 0,
        intents: activeIntents,
        observations: relevantObs,
      });

      let latestReportAgeSeconds: number | null = null;
      for (const o of relevantObs) {
        if (latestReportAgeSeconds === null || o.ageSeconds < latestReportAgeSeconds) {
          latestReportAgeSeconds = o.ageSeconds;
        }
      }

      items.push({
        zoneId: zone.id,
        group: cap.group,
        p: Number(result.p.toFixed(4)),
        state: result.state,
        confidence: result.confidence,
        latestReportAgeSeconds,
        headingThere: activeIntents,
      });
    }
  }

  return items;
}
