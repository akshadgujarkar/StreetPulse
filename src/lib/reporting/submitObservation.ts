'use client';

import { getBrowserSupabaseClient } from '@/lib/supabase/browser';
import type { VehicleGroup } from '@/lib/zones/types';
import {
  canQueueOfflineReport,
  enqueueOfflineReport,
  type QueuedReport,
} from './offlineQueue';
import {
  type ObsKind,
  parseRpcErrorCode,
  type RpcErrorCode,
  userMessageForError,
} from './reports';

export interface SubmitObservationInput {
  clientId?: string;
  zoneId: string;
  zoneName: string;
  group: VehicleGroup;
  kind: ObsKind;
  lat: number;
  lng: number;
  accuracyM: number;
  distanceToZoneM: number;
  isArrivalAfterGo?: boolean;
}

export type SubmitObservationResult =
  | { ok: true; status: 'OK' | 'DUPLICATE' }
  | { ok: false; code: RpcErrorCode; message: string; queued: boolean };

export async function submitObservation(
  input: SubmitObservationInput,
): Promise<SubmitObservationResult> {
  const clientId = input.clientId ?? crypto.randomUUID();
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  const tryQueue = (): boolean => {
    if (
      canQueueOfflineReport(
        input.distanceToZoneM,
        input.accuracyM,
        Boolean(input.isArrivalAfterGo),
      )
    ) {
      const item: QueuedReport = {
        clientId,
        zoneId: input.zoneId,
        zoneName: input.zoneName,
        group: input.group,
        kind: input.kind,
        lat: input.lat,
        lng: input.lng,
        accuracyM: input.accuracyM,
        capturedAt: Date.now(),
      };
      enqueueOfflineReport(item);
      return true;
    }
    return false;
  };

  if (isOffline) {
    const queued = tryQueue();
    return {
      ok: false,
      code: 'UNKNOWN',
      message: queued
        ? 'Offline — report saved and will send when back online (up to 10 min).'
        : 'Offline and too far or weak GPS to queue report.',
      queued,
    };
  }

  try {
    const supabase = getBrowserSupabaseClient();
    const { data, error } = await supabase.rpc('submit_observation', {
      p_client_id: clientId,
      p_zone: input.zoneId,
      p_group: input.group,
      p_kind: input.kind,
      p_lat: input.lat,
      p_lng: input.lng,
      p_accuracy_m: input.accuracyM,
    });

    if (error) {
      const code = parseRpcErrorCode(error.message);
      if (code === 'UNKNOWN' && tryQueue()) {
        return {
          ok: false,
          code,
          message: 'Connection issue — report queued and will retry automatically.',
          queued: true,
        };
      }
      return {
        ok: false,
        code,
        message: userMessageForError(code),
        queued: false,
      };
    }

    return { ok: true, status: data === 'DUPLICATE' ? 'DUPLICATE' : 'OK' };
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    const code = parseRpcErrorCode(message);
    if (code === 'UNKNOWN' && tryQueue()) {
      return {
        ok: false,
        code,
        message: 'Connection issue — report queued and will retry automatically.',
        queued: true,
      };
    }
    return {
      ok: false,
      code,
      message: userMessageForError(code),
      queued: false,
    };
  }
}
