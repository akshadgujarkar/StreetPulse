import { NextResponse } from 'next/server';
import { estimate, type Observation } from '@/lib/availability/estimator';
import { cellWithNeighbours, isValidGeohash6 } from '@/lib/geo/geohash';
import { checkRateLimit, clientIpFromRequest } from '@/lib/security/rateLimit';
import {
  computeSimulatedAvailability,
  getSimulatedZonesInCells,
  isSimulationForced,
} from '@/lib/simulation/simEngine';
import { createServiceClient } from '@/lib/supabase/clients';
import type { AvailabilityItemDto, VehicleGroup } from '@/lib/zones/types';

const CACHE_HEADER = 'public, s-maxage=15';

interface AvailabilityInputRow {
  zone_id: string;
  vehicle_group: VehicleGroup;
  capacity: number;
  survey_p: number;
  hist_yes: number;
  hist_total: number;
  intents: number;
  observations: Observation[] | null;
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
      const rows = data as AvailabilityInputRow[];
      const items: AvailabilityItemDto[] = rows.map((row) => {
        const observations = Array.isArray(row.observations) ? row.observations : [];
        const result = estimate({
          capacity: row.capacity,
          surveyP: row.survey_p,
          histYes: row.hist_yes,
          histTotal: row.hist_total,
          intents: row.intents,
          observations,
        });

        let latestReportAgeSeconds: number | null = null;
        for (const obs of observations) {
          if (latestReportAgeSeconds === null || obs.ageSeconds < latestReportAgeSeconds) {
            latestReportAgeSeconds = obs.ageSeconds;
          }
        }

        return {
          zoneId: row.zone_id,
          group: row.vehicle_group,
          p: Number(result.p.toFixed(4)),
          state: result.state,
          confidence: result.confidence,
          latestReportAgeSeconds,
          headingThere: row.intents,
        };
      });

      return NextResponse.json(
        { generatedAt: new Date().toISOString(), items },
        { headers: { 'Cache-Control': CACHE_HEADER } },
      );
    }
  } catch {
    // Fall through to Nagpur Excel simulation availability when Supabase is unconfigured/unavailable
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
