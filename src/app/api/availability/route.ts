import { NextResponse } from 'next/server';
import { estimateLaneAvailability, type LaneEstimatorEvent } from '@/lib/availability/estimator';
import { cellWithNeighbours, isValidGeohash6 } from '@/lib/geo/geohash';
import { checkRateLimit, clientIpFromRequest } from '@/lib/security/rateLimit';
import {
  computeSimulatedAvailability,
  getSimulatedZonesInCells,
  isSimulationForced,
} from '@/lib/simulation/simEngine';
import { createServiceClient } from '@/lib/supabase/clients';
import type { AppEventKind, AvailabilityItemDto, VehicleGroup } from '@/lib/zones/types';

const CACHE_HEADER = 'public, s-maxage=15';

interface AvailabilityInputRow {
  zone_id: string;
  vehicle_group: VehicleGroup;
  capacity: number;
  survey_p: number;
  hist_yes: number;
  hist_total: number;
  intents: number;
  observations: Array<{ kind: string; ageSeconds: number }> | null;
}

function mapLegacyObsToLaneEvents(
  observations: Array<{ kind: string; ageSeconds: number }>,
  nowMs: number,
): LaneEstimatorEvent[] {
  const mapped: LaneEstimatorEvent[] = [];
  for (const obs of observations) {
    let kind: AppEventKind | null = null;
    if (obs.kind === 'PARKED' || obs.kind === 'SEEN_FEW') kind = 'PARKED';
    else if (obs.kind === 'LEFT' || obs.kind === 'SEEN_PLENTY') kind = 'LEFT';
    else if (obs.kind === 'PASSED_WITHOUT_PARKING' || obs.kind === 'COULD_NOT_PARK' || obs.kind === 'SEEN_FULL') {
      kind = 'PASSED_WITHOUT_PARKING';
    }
    if (kind) {
      mapped.push({
        kind,
        timestampMs: nowMs - Math.max(0, obs.ageSeconds) * 1000,
      });
    }
  }
  return mapped;
}

export async function GET(request: Request) {
  const rl = checkRateLimit(`availability:${clientIpFromRequest(request)}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const center = searchParams.get('center') ?? '';

  if (!isValidGeohash6(center)) {
    return NextResponse.json(
      { error: 'INVALID_CENTER', message: 'center must be a 6-character geohash' },
      { status: 400 },
    );
  }

  const cells = cellWithNeighbours(center);

  if (isSimulationForced()) {
    const simZones = getSimulatedZonesInCells(cells);
    return NextResponse.json(
      {
        generatedAt: new Date().toISOString(),
        items: computeSimulatedAvailability(simZones),
        simulation: true,
      },
      { headers: { 'Cache-Control': CACHE_HEADER } },
    );
  }

  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc('availability_inputs', { p_cells: cells });

    if (!error && Array.isArray(data) && data.length > 0) {
      const nowMs = Date.now();
      const rows = data as AvailabilityInputRow[];
      const items: AvailabilityItemDto[] = rows.map((row) => {
        const observations = Array.isArray(row.observations) ? row.observations : [];
        const events = mapLegacyObsToLaneEvents(observations, nowMs);
        const usualOccupancy =
          row.hist_total > 0
            ? Math.max(0.05, Math.min(0.95, 1 - row.hist_yes / row.hist_total))
            : Math.max(0.05, Math.min(0.95, 1 - row.survey_p));

        const result = estimateLaneAvailability({
          capacity: row.capacity,
          usualOccupancy,
          events,
          nowMs,
          headingThere: row.intents,
        });

        return {
          zoneId: row.zone_id,
          group: row.vehicle_group,
          p: result.p,
          chanceOfParking: result.chanceOfParking,
          estimatedFreeSpaces: result.estimatedFreeSpaces,
          estimatedOccupancy: result.estimatedOccupancy,
          usualOccupancy: result.usualOccupancy,
          state: result.state,
          confidence: result.confidence,
          lastUpdatedMs: result.lastUpdatedMs,
          latestReportAgeSeconds: result.latestReportAgeSeconds,
          headingThere: row.intents,
          eventCount: result.eventCount,
          isSimulated: false,
        };
      });

      return NextResponse.json(
        { generatedAt: new Date().toISOString(), items },
        { headers: { 'Cache-Control': CACHE_HEADER } },
      );
    }
  } catch {
    // Fall through to simulated availability when Supabase is unconfigured/unavailable
  }

  const simZones = getSimulatedZonesInCells(cells);
  return NextResponse.json(
    {
      generatedAt: new Date().toISOString(),
      items: computeSimulatedAvailability(simZones),
      simulation: true,
    },
    { headers: { 'Cache-Control': CACHE_HEADER } },
  );
}
