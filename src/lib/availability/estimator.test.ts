import { describe, expect, it } from 'vitest';
import { estimateLaneAvailability, expectedCostSeconds } from './estimator';

const NOW = 1_700_000_000_000;
const MIN_MS = 60_000;

describe('estimateLaneAvailability (pure lane estimator)', () => {
  it('starts from usual occupancy for the lane and hour when there are no events', () => {
    const res = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.6,
      events: [],
      nowMs: NOW,
    });
    expect(res.estimatedOccupancy).toBeCloseTo(0.6, 4);
    expect(res.estimatedFreeSpaces).toBe(8);
    expect(res.chanceOfParking).toBeGreaterThan(75);
    expect(res.state).toBe('LIKELY');
    expect(res.confidence).toBe('low');
    expect(res.lastUpdatedMs).toBeNull();
  });

  it('raises estimated occupancy on PARKED and lowers it on LEFT', () => {
    const baseline = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.6,
      events: [],
      nowMs: NOW,
    });

    const afterParked = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.6,
      events: [
        { kind: 'PARKED', timestampMs: NOW - 1 * MIN_MS },
        { kind: 'PARKED', timestampMs: NOW - 2 * MIN_MS },
      ],
      nowMs: NOW,
    });
    expect(afterParked.estimatedOccupancy).toBeGreaterThan(baseline.estimatedOccupancy);
    expect(afterParked.estimatedFreeSpaces).toBeLessThan(baseline.estimatedFreeSpaces);
    expect(afterParked.chanceOfParking).toBeLessThan(baseline.chanceOfParking);

    const afterLeft = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.85,
      events: [
        { kind: 'LEFT', timestampMs: NOW - 1 * MIN_MS },
        { kind: 'LEFT', timestampMs: NOW - 2 * MIN_MS },
      ],
      nowMs: NOW,
    });
    expect(afterLeft.estimatedOccupancy).toBeLessThan(0.85);
    expect(afterLeft.estimatedFreeSpaces).toBeGreaterThan(3);
  });

  it('pushes estimated occupancy toward full on repeated PASSED_WITHOUT_PARKING', () => {
    const onePass = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.65,
      events: [{ kind: 'PASSED_WITHOUT_PARKING', timestampMs: NOW - 30_000 }],
      nowMs: NOW,
    });
    const repeatedPass = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.65,
      events: [
        { kind: 'PASSED_WITHOUT_PARKING', timestampMs: NOW - 10_000 },
        { kind: 'PASSED_WITHOUT_PARKING', timestampMs: NOW - 30_000 },
        { kind: 'PASSED_WITHOUT_PARKING', timestampMs: NOW - 60_000 },
        { kind: 'PASSED_WITHOUT_PARKING', timestampMs: NOW - 90_000 },
      ],
      nowMs: NOW,
    });

    expect(onePass.estimatedOccupancy).toBeGreaterThan(0.65);
    expect(repeatedPass.estimatedOccupancy).toBeGreaterThan(0.92);
    expect(repeatedPass.chanceOfParking).toBeLessThan(35);
    expect(repeatedPass.state).toBe('UNLIKELY');
  });

  it('fades event effects back toward usual occupancy with configurable 10-minute half-life', () => {
    const events = [
      { kind: 'PASSED_WITHOUT_PARKING' as const, timestampMs: NOW },
      { kind: 'PASSED_WITHOUT_PARKING' as const, timestampMs: NOW },
      { kind: 'PASSED_WITHOUT_PARKING' as const, timestampMs: NOW },
    ];

    const immediate = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.4,
      events,
      nowMs: NOW,
    });
    const afterOneHalfLife = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.4,
      events,
      nowMs: NOW + 10 * MIN_MS,
    });
    const afterSixHalfLives = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.4,
      events,
      nowMs: NOW + 60 * MIN_MS,
    });

    expect(immediate.estimatedOccupancy).toBeGreaterThan(afterOneHalfLife.estimatedOccupancy);
    expect(afterOneHalfLife.estimatedOccupancy).toBeGreaterThan(afterSixHalfLives.estimatedOccupancy);
    expect(afterSixHalfLives.estimatedOccupancy).toBeCloseTo(0.4, 2);

    // Custom shorter half-life (2 min) fades faster than default (10 min)
    const fastFade = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.4,
      events,
      nowMs: NOW + 10 * MIN_MS,
      config: { halfLifeSeconds: 120 },
    });
    expect(fastFade.estimatedOccupancy).toBeLessThan(afterOneHalfLife.estimatedOccupancy);
    expect(fastFade.estimatedOccupancy).toBeLessThan(0.41);
  });

  it('computes confidence (low, medium, high) from number and age of events and exposes lastUpdatedMs', () => {
    const freshHigh = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.5,
      events: [
        { kind: 'PARKED', timestampMs: NOW - 30_000 },
        { kind: 'LEFT', timestampMs: NOW - 60_000 },
        { kind: 'PARKED', timestampMs: NOW - 90_000 },
      ],
      nowMs: NOW,
    });
    expect(freshHigh.confidence).toBe('high');
    expect(freshHigh.lastUpdatedMs).toBe(NOW - 30_000);
    expect(freshHigh.latestReportAgeSeconds).toBe(30);

    const medium = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.5,
      events: [{ kind: 'PARKED', timestampMs: NOW - 2 * MIN_MS }],
      nowMs: NOW,
    });
    expect(medium.confidence).toBe('medium');

    const staleLow = estimateLaneAvailability({
      capacity: 20,
      usualOccupancy: 0.5,
      events: [{ kind: 'PARKED', timestampMs: NOW - 35 * MIN_MS }],
      nowMs: NOW,
    });
    expect(staleLow.confidence).toBe('low');
  });
});

describe('expectedCostSeconds', () => {
  it('prefers a slightly farther lane with much higher parking chance', () => {
    expect(expectedCostSeconds(180, 100, 0.9)).toBeLessThan(expectedCostSeconds(100, 80, 0.25));
  });
});
