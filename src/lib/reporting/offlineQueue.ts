import type { VehicleGroup } from '@/lib/zones/types';
import { type ObsKind, parseRpcErrorCode, type RpcErrorCode } from './reports';

export const OFFLINE_QUEUE_STORAGE_KEY = 'parkpulse:offline-reports:v1';
export const OFFLINE_REPORT_MAX_AGE_MS = 10 * 60 * 1000;

export interface QueuedReport {
  clientId: string;
  zoneId: string;
  zoneName: string;
  group: VehicleGroup;
  kind: ObsKind;
  lat: number;
  lng: number;
  accuracyM: number;
  capturedAt: number;
}

export function canQueueOfflineReport(
  distanceToZoneM: number,
  accuracyM: number,
  isArrivalAfterGo: boolean,
): boolean {
  if (!Number.isFinite(accuracyM) || accuracyM < 0 || accuracyM > 50) {
    return false;
  }
  const rangeLimit = isArrivalAfterGo ? 300 : 50;
  return distanceToZoneM <= rangeLimit + accuracyM;
}

export function pruneExpiredReports(
  items: QueuedReport[],
  now: number = Date.now(),
): QueuedReport[] {
  return items.filter((item) => now - item.capturedAt <= OFFLINE_REPORT_MAX_AGE_MS);
}

export function readOfflineQueue(now: number = Date.now()): QueuedReport[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueuedReport[];
    if (!Array.isArray(parsed)) return [];
    const valid = pruneExpiredReports(parsed, now);
    if (valid.length !== parsed.length) {
      localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(valid));
    }
    return valid;
  } catch {
    return [];
  }
}

export function writeOfflineQueue(items: QueuedReport[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

export function enqueueOfflineReport(
  report: QueuedReport,
  now: number = Date.now(),
): QueuedReport[] {
  const existing = readOfflineQueue(now);
  if (existing.some((item) => item.clientId === report.clientId)) {
    return existing;
  }
  const next = pruneExpiredReports([...existing, report], now);
  writeOfflineQueue(next);
  return next;
}

export interface FlushResult {
  sent: number;
  dropped: number;
  remaining: QueuedReport[];
}

export type SubmitRpcFn = (
  report: QueuedReport,
) => Promise<{ ok: boolean; code?: RpcErrorCode; networkError?: boolean }>;

export async function flushOfflineQueue(
  submitFn: SubmitRpcFn,
  now: number = Date.now(),
): Promise<FlushResult> {
  const current = readOfflineQueue(now);
  const remaining: QueuedReport[] = [];
  let sent = 0;
  let dropped = 0;

  for (const item of current) {
    if (now - item.capturedAt > OFFLINE_REPORT_MAX_AGE_MS) {
      dropped += 1;
      continue;
    }
    try {
      const res = await submitFn(item);
      if (res.ok) {
        sent += 1;
      } else if (res.networkError || res.code === 'AUTH_REQUIRED') {
        remaining.push(item);
      } else {
        // Domain error (NOT_AT_ZONE, TOO_SOON, GPS_TOO_WEAK, DAILY_LIMIT, ZONE_UNAVAILABLE)
        dropped += 1;
      }
    } catch (err) {
      const code = parseRpcErrorCode(err instanceof Error ? err.message : '');
      if (code === 'UNKNOWN' || code === 'AUTH_REQUIRED') {
        remaining.push(item);
      } else {
        dropped += 1;
      }
    }
  }

  writeOfflineQueue(remaining);
  return { sent, dropped, remaining };
}
