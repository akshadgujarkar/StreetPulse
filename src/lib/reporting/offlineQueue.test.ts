import { describe, expect, it } from 'vitest';
import {
  canQueueOfflineReport,
  OFFLINE_REPORT_MAX_AGE_MS,
  pruneExpiredReports,
  type QueuedReport,
} from './offlineQueue';

function makeReport(overrides: Partial<QueuedReport> = {}): QueuedReport {
  return {
    clientId: '11111111-1111-4111-8111-111111111111',
    zoneId: '22222222-2222-4222-8222-222222222222',
    zoneName: 'Demo Zone',
    group: 'TWO_WHEELER',
    kind: 'SEEN_PLENTY',
    lat: 21.1458,
    lng: 79.0882,
    accuracyM: 12,
    capturedAt: 1_000_000,
    ...overrides,
  };
}

describe('offline report queue', () => {
  it('only queues fixes taken at the zone with <= 50 m GPS accuracy', () => {
    expect(canQueueOfflineReport(20, 15, false)).toBe(true);
    expect(canQueueOfflineReport(80, 15, false)).toBe(false);
    expect(canQueueOfflineReport(200, 15, true)).toBe(true);
    expect(canQueueOfflineReport(20, 60, false)).toBe(false);
  });

  it('drops queued reports older than 10 minutes', () => {
    const base = 1_000_000;
    const fresh = makeReport({ clientId: 'fresh', capturedAt: base });
    const stale = makeReport({
      clientId: 'stale',
      capturedAt: base - OFFLINE_REPORT_MAX_AGE_MS - 1,
    });

    const kept = pruneExpiredReports([fresh, stale], base);
    expect(kept.map((r) => r.clientId)).toEqual(['fresh']);
  });
});
