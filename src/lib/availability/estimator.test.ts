import { describe, expect, it } from 'vitest';
import { estimate, expectedCostSeconds, type Inputs, type Observation } from './estimator';

const base: Inputs = { capacity: 6, surveyP: 0.7, histYes: 0, histTotal: 0, intents: 0, observations: [] };
const obs = (kind: Observation['kind'], ageSeconds = 0, source: Observation['source'] = 'DRIVER'): Observation =>
  ({ kind, source, reliability: 1, ageSeconds });
const run = (over: Partial<Inputs>) => estimate({ ...base, ...over });
const full = obs('COULD_NOT_PARK');

describe('estimate', () => {
  it('shows no recent data when there are no reports', () => {
    expect(run({}).state).toBe('NO_RECENT_DATA');
    expect(run({}).p).toBeCloseTo(0.7);
  });
  it('one driver report cannot mark a zone full', () => {
    expect(run({ observations: [full] }).state).toBe('MAY_BE_TIGHT');
  });
  it('three independent reports mark it likely full', () => {
    expect(run({ observations: [full, full, full] }).state).toBe('LIKELY_FULL');
  });
  it('one attendant report is enough', () => {
    expect(run({ observations: [obs('SEEN_FULL', 0, 'ATTENDANT')] }).state).toBe('LIKELY_FULL');
  });
  it('old reports fade out', () => {
    expect(run({ observations: [obs('SEEN_FULL', 3600, 'ATTENDANT')] }).state).toBe('NO_RECENT_DATA');
  });
  it('departures pull the estimate back up', () => {
    const old = obs('COULD_NOT_PARK', 1200);
    expect(run({ observations: [old, old, old, obs('LEFT'), obs('LEFT')] }).state).toBe('MAY_BE_TIGHT');
  });
  it('drivers already heading there lower the chance', () => {
    expect(run({ intents: 6 }).p).toBeCloseTo(0.42);
  });
});

describe('expectedCostSeconds', () => {
  it('prefers a slightly farther zone that is much more likely to have space', () => {
    expect(expectedCostSeconds(180, 0, 0.9)).toBeLessThan(expectedCostSeconds(100, 0, 0.35));
  });
});
