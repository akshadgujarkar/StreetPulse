import { describe, expect, it } from 'vitest';
import { replayCalibration, type ReplayEvent } from './calibration';

describe('replayCalibration', () => {
  it('evaluates arrival outcomes using only earlier reports within 90 minutes', () => {
    const t0 = 1_700_000_000_000;
    const events: ReplayEvent[] = [
      {
        zoneId: 'z1',
        group: 'FOUR_WHEELER',
        capacity: 6,
        surveyP: 0.7,
        histYes: 0,
        histTotal: 0,
        intents: 0,
        actorHash: 'a1',
        kind: 'COULD_NOT_PARK',
        source: 'DRIVER',
        reliability: 1,
        createdAtMs: t0,
      },
      {
        zoneId: 'z1',
        group: 'FOUR_WHEELER',
        capacity: 6,
        surveyP: 0.7,
        histYes: 0,
        histTotal: 0,
        intents: 0,
        actorHash: 'a2',
        kind: 'COULD_NOT_PARK',
        source: 'DRIVER',
        reliability: 1,
        createdAtMs: t0 + 60_000,
      },
      {
        zoneId: 'z1',
        group: 'FOUR_WHEELER',
        capacity: 6,
        surveyP: 0.7,
        histYes: 0,
        histTotal: 0,
        intents: 0,
        actorHash: 'a3',
        kind: 'COULD_NOT_PARK',
        source: 'DRIVER',
        reliability: 1,
        createdAtMs: t0 + 120_000,
      },
    ];

    const summary = replayCalibration(events);
    expect(summary.evaluatedCount).toBe(3);
    expect(summary.brierScore).not.toBeNull();
    expect(summary.brierScore!).toBeLessThan(0.35);
  });
});
