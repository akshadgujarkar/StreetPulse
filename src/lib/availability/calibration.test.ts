import { describe, expect, it } from 'vitest';
import { replayCalibration, type ReplayEvent } from './calibration';

describe('replayCalibration', () => {
  it('evaluates arrival outcomes using only earlier app events within 90 minutes', () => {
    const t0 = 1_700_000_000_000;
    const events: ReplayEvent[] = [
      {
        zoneId: 'lane-1',
        capacity: 12,
        usualOccupancy: 0.75,
        kind: 'PASSED_WITHOUT_PARKING',
        createdAtMs: t0,
      },
      {
        zoneId: 'lane-1',
        capacity: 12,
        usualOccupancy: 0.75,
        kind: 'PASSED_WITHOUT_PARKING',
        createdAtMs: t0 + 60_000,
      },
      {
        zoneId: 'lane-1',
        capacity: 12,
        usualOccupancy: 0.75,
        kind: 'PASSED_WITHOUT_PARKING',
        createdAtMs: t0 + 120_000,
      },
    ];

    const summary = replayCalibration(events);
    expect(summary.evaluatedCount).toBe(3);
    expect(summary.brierScore).not.toBeNull();
    expect(summary.brierScore!).toBeLessThan(0.35);
  });
});
