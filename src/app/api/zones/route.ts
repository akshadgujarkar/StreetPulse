import { NextResponse } from 'next/server';
import { cellWithNeighbours, isValidGeohash6 } from '@/lib/geo/geohash';
import { checkRateLimit, clientIpFromRequest } from '@/lib/security/rateLimit';
import { getSimulatedZonesInCells, isSimulationForced } from '@/lib/simulation/simEngine';
import { createAnonClient } from '@/lib/supabase/clients';

const CACHE_HEADER = 'public, s-maxage=300, stale-while-revalidate=3600';

export async function GET(request: Request) {
  const rl = checkRateLimit(`zones:${clientIpFromRequest(request)}`, 60, 60_000);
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
    return NextResponse.json(
      { zones: getSimulatedZonesInCells(cells), simulation: true },
      { headers: { 'Cache-Control': CACHE_HEADER } },
    );
  }

  try {
    const supabase = createAnonClient();
    const { data, error } = await supabase.rpc('zones_in_cells', { p_cells: cells });
    if (!error && Array.isArray(data) && data.length > 0) {
      return NextResponse.json({ zones: data }, { headers: { 'Cache-Control': CACHE_HEADER } });
    }
    if (!error && Array.isArray(data) && data.length === 0) {
      const simZones = getSimulatedZonesInCells(cells);
      return NextResponse.json(
        { zones: simZones.length > 0 ? simZones : [], simulation: simZones.length > 0 },
        { headers: { 'Cache-Control': CACHE_HEADER } },
      );
    }
  } catch {
    // Fall through to Nagpur Excel simulation dataset when Supabase is unconfigured/unavailable
  }

  return NextResponse.json(
    { zones: getSimulatedZonesInCells(cells), simulation: true },
    { headers: { 'Cache-Control': CACHE_HEADER } },
  );
}
