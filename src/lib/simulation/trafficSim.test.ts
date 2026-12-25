import { describe, expect, it } from 'vitest';
import { SITABULDI_LANES } from './nagpurLanes';
import {
  advanceTrafficSim,
  createTrafficSimState,
  getAccuracyPercentages,
  getLaneComparisons,
  triggerLocalEvent,
  triggerNonAppFlood,
  triggerRushHour,
} from './trafficSim';

describe('trafficSim deterministic simulator', () => {
  it('reproduces identical true occupancy, events, and accuracy for a fixed random seed', () => {
    let simA = createTrafficSimState({ seed: 12345, adoptionRate: 0.2 });
    let simB = createTrafficSimState({ seed: 12345, adoptionRate: 0.2 });

    for (let i = 0; i < 60; i++) {
      simA = advanceTrafficSim(simA, 60);
      simB = advanceTrafficSim(simB, 60);
    }

    expect(simA.simTimeMs).toBe(simB.simTimeMs);
    expect(simA.events).toEqual(simB.events);
    expect(simA.accuracy).toEqual(simB.accuracy);
  });

  it('does not advance when paused and keeps 1x/10x/60x speed physics consistent over equal sim duration', () => {
    const paused = { ...createTrafficSimState({ seed: 42 }), paused: true };
    expect(advanceTrafficSim(paused, 60)).toBe(paused);

    let sim1x = createTrafficSimState({ seed: 42, speed: 1 });
    for (let i = 0; i < 60; i++) sim1x = advanceTrafficSim(sim1x, 15);

    let sim60x = createTrafficSimState({ seed: 42, speed: 60 });
    sim60x = advanceTrafficSim(sim60x, 900);

    expect(sim1x.simTimeMs).toBe(sim60x.simTimeMs);
    expect(sim1x.events).toEqual(sim60x.events);
    expect(sim1x.accuracy).toEqual(sim60x.accuracy);
  });

  it('only emits PARKED, LEFT, PASSED_WITHOUT_PARKING from app users, including ~5% wrong events', () => {
    let sim = createTrafficSimState({ seed: 777, adoptionRate: 0.5 });
    for (let i = 0; i < 240; i++) {
      sim = advanceTrafficSim(sim, 60);
    }
    expect(sim.events.length).toBeGreaterThan(100);
    for (const ev of sim.events) {
      expect(['PARKED', 'LEFT', 'PASSED_WITHOUT_PARKING']).toContain(ev.kind);
    }
    const wrongCount = sim.events.filter((e) => e.wasWrongEvent).length;
    const wrongRatio = wrongCount / sim.events.length;
    expect(wrongRatio).toBeGreaterThan(0.01);
    expect(wrongRatio).toBeLessThan(0.12);
  });

  it('supports triggers: rush hour, local event, and non-app flood on a single lane', () => {
    let sim = createTrafficSimState({ seed: 99, adoptionRate: 0.2 });
    const targetLane = SITABULDI_LANES[0];
    const eventsBefore = sim.events.length;
    sim = triggerNonAppFlood(sim, targetLane.id);

    // Non-app vehicles fill the lane without emitting any app events
    const snapshotAfterFlood = getLaneComparisons(sim).find((c) => c.lane.id === targetLane.id)!;
    expect(snapshotAfterFlood.actualOccupied).toBeGreaterThanOrEqual(
      Math.ceil(targetLane.laneCapacity * 0.85),
    );
    expect(sim.events.length).toBe(eventsBefore);

    sim = triggerRushHour(sim, 30);
    expect(sim.rushHourActiveUntilMs).not.toBeNull();

    sim = triggerLocalEvent(sim, true);
    expect(sim.localEventActive).toBe(true);
    expect(sim.dayType).toBe('event');
  });

  it('computes accuracy at 5%, 20%, and 50% adoption over a simulated day', () => {
    const runAdoption = (adoptionRate: number) => {
      let sim = createTrafficSimState({ seed: 20261225, adoptionRate });
      // Simulate 12 hours (08:30 -> 20:30) including morning/evening peaks
      for (let m = 0; m < 720; m++) {
        if (m === 180) sim = triggerRushHour(sim, 45);
        if (m === 360) sim = triggerNonAppFlood(sim, SITABULDI_LANES[1].id);
        sim = advanceTrafficSim(sim, 60);
      }
      return { sim, ...getAccuracyPercentages(sim.accuracy) };
    };

    const acc5 = runAdoption(0.05);
    const acc20 = runAdoption(0.20);
    const acc50 = runAdoption(0.50);

    console.info('BENCHMARK:', {
      a5: { engine: acc5.engineAccuracyPct, usual: acc5.usualAccuracyPct, lift: acc5.liftPct, checks: acc5.sim.accuracy.totalChecks },
      a20: { engine: acc20.engineAccuracyPct, usual: acc20.usualAccuracyPct, lift: acc20.liftPct, checks: acc20.sim.accuracy.totalChecks },
      a50: { engine: acc50.engineAccuracyPct, usual: acc50.usualAccuracyPct, lift: acc50.liftPct, checks: acc50.sim.accuracy.totalChecks },
    });

    expect(acc5.engineAccuracyPct).not.toBeNull();
    expect(acc20.engineAccuracyPct).not.toBeNull();
    expect(acc50.engineAccuracyPct).not.toBeNull();
  });
});
