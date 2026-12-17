import { NextResponse } from 'next/server';
import { cellWithNeighbours, isValidGeohash6 } from '@/lib/geo/geohash';
import { createAnonClient } from '@/lib/supabase/clients';

const CACHE_HEADER = 'public, s-maxage=300, stale-while-revalidate=3600';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const center = searchParams.get('center') ?? '';

  if (!isValidGeohash6(center)) {
    return NextResponse.json(
      { error: 'INVALID_CENTER', message: 'center must be a 6-character geohash' },
      { status: 400 },
    );
  }

  const cells = cellWithNeighbours(center);
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc('zones_in_cells', { p_cells: cells });

  if (error) {
    return NextResponse.json(
      { error: 'ZONES_FETCH_FAILED', message: 'Could not load parking zones' },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { zones: Array.isArray(data) ? data : [] },
    { headers: { 'Cache-Control': CACHE_HEADER } },
  );
}
