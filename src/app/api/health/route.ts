import { NextResponse } from 'next/server';
import { hasPublicSupabaseEnv } from '@/lib/supabase/env';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      configured: hasPublicSupabaseEnv(),
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
