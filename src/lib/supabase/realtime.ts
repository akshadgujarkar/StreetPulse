'use client';

import { getBrowserSupabaseClient } from './browser';
import { hasPublicSupabaseEnv } from './env';
import type { AppEventKind } from '@/lib/zones/types';

export interface RealtimeLaneEvent {
  laneId: string;
  kind: AppEventKind;
  createdAtMs: number;
}

/**
 * Optional Supabase Realtime subscription for lane_events.
 * When Supabase environment variables are absent, this is a safe no-op
 * and the app runs locally via the client simulation store.
 */
export function subscribeOptionalLaneEvents(
  onEvent: (event: RealtimeLaneEvent) => void,
): () => void {
  if (!hasPublicSupabaseEnv() || typeof window === 'undefined') {
    return () => {};
  }

  try {
    const supabase = getBrowserSupabaseClient();
    const channel = supabase
      .channel('lane_events_realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'lane_events' },
        (payload) => {
          const row = payload.new as {
            lane_id?: string;
            kind?: string;
            created_at?: string;
          } | null;
          if (
            row?.lane_id &&
            (row.kind === 'PARKED' ||
              row.kind === 'LEFT' ||
              row.kind === 'PASSED_WITHOUT_PARKING')
          ) {
            onEvent({
              laneId: row.lane_id,
              kind: row.kind,
              createdAtMs: row.created_at ? Date.parse(row.created_at) : Date.now(),
            });
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  } catch {
    return () => {};
  }
}
