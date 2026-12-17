import { estimate, type Kind, type Observation } from './estimator';

export interface ReplayEvent {
  zoneId: string;
  group: 'TWO_WHEELER' | 'FOUR_WHEELER';
  capacity: number;
  surveyP: number;
  histYes: number;
  histTotal: number;
  intents: number;
  actorHash?: string;
  kind: Kind;
  source: 'DRIVER' | 'ATTENDANT';
  reliability: number;
  createdAtMs: number;
}

export interface CalibrationBucket {
  range: string;
  count: number;
  meanPredicted: number;
  observedParkedRate: number;
}

export interface CalibrationSummary {
  evaluatedCount: number;
  brierScore: number | null;
  buckets: CalibrationBucket[];
}

const NINETY_MIN_MS = 90 * 60 * 1000;

export function replayCalibration(events: ReplayEvent[]): CalibrationSummary {
  const sorted = [...events].sort((a, b) => a.createdAtMs - b.createdAtMs);
  const bucketData = Array.from({ length: 5 }, (_, idx) => ({
    range: `${(idx * 0.2).toFixed(1)}-${((idx + 1) * 0.2).toFixed(1)}`,
    count: 0,
    predSum: 0,
    parkedSum: 0,
  }));

  let evaluatedCount = 0;
  let brierSum = 0;

  for (let i = 0; i < sorted.length; i++) {
    const target = sorted[i];
    if (target.kind !== 'PARKED' && target.kind !== 'COULD_NOT_PARK') {
      continue;
    }

    // Use only earlier observations in the last 90 min for the same zone + group,
    // keeping each actor's latest report when actorHash is provided.
    const perActor = new Map<string, Observation>();
    for (let j = i - 1; j >= 0; j--) {
      const prior = sorted[j];
      const ageMs = target.createdAtMs - prior.createdAtMs;
      if (ageMs > NINETY_MIN_MS) break;
      if (prior.zoneId !== target.zoneId || prior.group !== target.group) continue;

      const key = prior.actorHash ?? `event-${j}`;
      if (!perActor.has(key)) {
        perActor.set(key, {
          kind: prior.kind,
          source: prior.source,
          reliability: prior.reliability,
          ageSeconds: Math.max(0, Math.round(ageMs / 1000)),
        });
      }
    }

    const est = estimate({
      capacity: target.capacity,
      surveyP: target.surveyP,
      histYes: target.histYes,
      histTotal: target.histTotal,
      intents: target.intents,
      observations: [...perActor.values()],
    });

    const outcome = target.kind === 'PARKED' ? 1 : 0;
    evaluatedCount += 1;
    brierSum += (est.p - outcome) ** 2;

    const bucketIdx = Math.min(4, Math.max(0, Math.floor(est.p * 5)));
    bucketData[bucketIdx].count += 1;
    bucketData[bucketIdx].predSum += est.p;
    bucketData[bucketIdx].parkedSum += outcome;
  }

  return {
    evaluatedCount,
    brierScore: evaluatedCount > 0 ? Number((brierSum / evaluatedCount).toFixed(4)) : null,
    buckets: bucketData.map((b) => ({
      range: b.range,
      count: b.count,
      meanPredicted: b.count > 0 ? Number((b.predSum / b.count).toFixed(3)) : 0,
      observedParkedRate: b.count > 0 ? Number((b.parkedSum / b.count).toFixed(3)) : 0,
    })),
  };
}
