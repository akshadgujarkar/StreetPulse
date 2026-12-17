export type Kind = 'PARKED' | 'COULD_NOT_PARK' | 'LEFT' | 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL';
export interface Observation { kind: Kind; source: 'DRIVER' | 'ATTENDANT'; reliability: number; ageSeconds: number }
export interface Inputs {
  capacity: number; surveyP: number; histYes: number; histTotal: number;
  intents: number; observations: Observation[];
}
export type State = 'LIKELY_FREE' | 'MAY_BE_TIGHT' | 'LIKELY_FULL' | 'NO_RECENT_DATA';
export interface Estimate { p: number; evidence: number; state: State; confidence: 'LOW' | 'MEDIUM' | 'HIGH' }

export const CONFIG = {
  priorStrength: 4,          // how many "virtual reports" the usual pattern is worth
  surveyStrength: 8,         // how much the field survey is worth against learned history
  halfLifeSeconds: 12 * 60,
  attendantMultiplier: 6,
  minEvidence: 0.5,
  freeAt: 0.7,
  fullBelow: 0.35,
  maxIntentPenalty: 0.4,
} as const;

const SIGNAL: Record<Kind, { found: number; weight: number }> = {
  PARKED:         { found: 1,   weight: 1.0 },
  COULD_NOT_PARK: { found: 0,   weight: 1.5 },
  LEFT:           { found: 1,   weight: 0.8 },
  SEEN_PLENTY:    { found: 1,   weight: 1.0 },
  SEEN_FEW:       { found: 0.6, weight: 1.0 },
  SEEN_FULL:      { found: 0,   weight: 1.0 },
};

export function estimate(i: Inputs): Estimate {
  const prior = (i.surveyP * CONFIG.surveyStrength + i.histYes) / (CONFIG.surveyStrength + i.histTotal);
  let evidence = 0;
  let found = 0;
  for (const o of i.observations) {
    const s = SIGNAL[o.kind];
    const w = s.weight * o.reliability
      * (o.source === 'ATTENDANT' ? CONFIG.attendantMultiplier : 1)
      * Math.pow(0.5, o.ageSeconds / CONFIG.halfLifeSeconds);
    evidence += w;
    found += w * s.found;
  }
  const raw = (prior * CONFIG.priorStrength + found) / (CONFIG.priorStrength + evidence);
  const crowd = Math.min(1, i.intents / i.capacity);
  const p = raw * (1 - CONFIG.maxIntentPenalty * crowd);

  const state: State =
    evidence < CONFIG.minEvidence ? 'NO_RECENT_DATA'
    : p >= CONFIG.freeAt ? 'LIKELY_FREE'
    : p >= CONFIG.fullBelow ? 'MAY_BE_TIGHT'
    : 'LIKELY_FULL';
  const confidence = evidence >= 5 ? 'HIGH' : evidence >= 2 ? 'MEDIUM' : 'LOW';
  return { p, evidence, state, confidence };
}

/** Expected seconds until parked and at the destination. Lower is better. */
export function expectedCostSeconds(driveMetres: number, walkMetres: number, p: number): number {
  const ROAD_FACTOR = 1.3, DRIVE_MPS = 4.2, WALK_MPS = 1.2, MISS_PENALTY_S = 300;
  return (driveMetres * ROAD_FACTOR) / DRIVE_MPS
    + (walkMetres * ROAD_FACTOR) / WALK_MPS
    + (1 - p) * MISS_PENALTY_S;
}
