import { describe, expect, it } from 'vitest';
import { evaluateLowWalkPlan, getEffectiveWalkMeters } from './lowWalkRouting';
import type { AvailabilityItemDto, RankedZone, ZoneCategory } from './types';

function makeRanked(
  id: string,
  options: {
    category?: ZoneCategory;
    walkDistanceMeters?: number;
    fee?: string;
    driveMetres?: number;
    walkMetres?: number;
    state?: AvailabilityItemDto['state'];
    freeSpaces?: number;
    dropOffPoint?: [number, number];
  } = {},
): RankedZone {
  const {
    category = 'free_lane',
    walkDistanceMeters,
    fee = 'Free',
    driveMetres = 350,
    walkMetres = 400,
    state = 'LIKELY',
    freeSpaces = 8,
    dropOffPoint,
  } = options;

  return {
    zone: {
      id,
      name: `Zone ${id}`,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [79.081, 21.143],
            [79.082, 21.143],
            [79.082, 21.144],
            [79.081, 21.144],
            [79.081, 21.143],
          ],
        ],
      },
      openFrom: '07:00',
      openTo: '23:00',
      feeNote: null,
      verifiedAt: '2026-12-25',
      isDemo: true,
      capacity: [{ group: 'FOUR_WHEELER', spaces: 20, classes: ['HATCHBACK', 'SEDAN', 'SUV'] }],
      category,
      walkDistanceMeters,
      fee,
      dropOffPoint,
    },
    group: 'FOUR_WHEELER',
    spaces: 20,
    center: { lat: 21.1435, lng: 79.0852 },
    isOpen: true,
    availability: {
      zoneId: id,
      group: 'FOUR_WHEELER',
      p: state === 'UNLIKELY' ? 0.1 : 0.85,
      chanceOfParking: state === 'UNLIKELY' ? 10 : 85,
      estimatedFreeSpaces: state === 'UNLIKELY' ? 0 : freeSpaces,
      estimatedOccupancy: state === 'UNLIKELY' ? 1 : 0.25,
      usualOccupancy: 0.4,
      state,
      confidence: 'medium',
      lastUpdatedMs: 1_700_000_000_000,
      latestReportAgeSeconds: 30,
      headingThere: 0,
      eventCount: 2,
      isSimulated: true,
    },
    driveMetres,
    walkMetres,
    costSeconds: 180,
  };
}

describe('evaluateLowWalkPlan', () => {
  it('keeps normal flow when an available free_lane is <= 100m away', () => {
    const closeFree = makeRanked('close-free', { driveMetres: 45, walkMetres: 45 });
    const farFree = makeRanked('far-free', { walkDistanceMeters: 400 });
    const destBay = makeRanked('dest-bay', {
      category: 'destination_parking',
      walkDistanceMeters: 30,
      fee: 'Free',
    });

    const plan = evaluateLowWalkPlan({
      freeVisible: [farFree, closeFree],
      freeRecommendations: [farFree, closeFree],
      accessibleVisible: [destBay],
      hasDestination: true,
    });

    expect(plan.mode).toBe('normal_close_free');
    expect(plan.isDropAndParkActive).toBe(false);
    expect(plan.recommendations[0].zone.id).toBe('close-free');
  });

  it('surfaces Priority 1 (destination_parking) then Priority 2 (pay_and_park) when free lanes are > 100m', () => {
    const farFree = makeRanked('free-400', {
      walkDistanceMeters: 400,
      dropOffPoint: [79.0818, 21.1449],
    });
    const destBay = makeRanked('dest-bay', {
      category: 'destination_parking',
      walkDistanceMeters: 30,
      fee: 'Free',
    });
    const payLot = makeRanked('pay-lot', {
      category: 'pay_and_park',
      walkDistanceMeters: 75,
      fee: '₹20',
    });

    const plan = evaluateLowWalkPlan({
      freeVisible: [farFree],
      freeRecommendations: [farFree],
      accessibleVisible: [payLot, destBay],
      hasDestination: true,
    });

    expect(plan.mode).toBe('priority_list');
    expect(plan.isDropAndParkActive).toBe(false);
    expect(plan.priority1Zones.map((z) => z.zone.id)).toEqual(['dest-bay']);
    expect(plan.priority2Zones.map((z) => z.zone.id)).toEqual(['pay-lot']);
    expect(plan.recommendations.map((z) => z.zone.id)).toEqual(['dest-bay', 'pay-lot', 'free-400']);
  });

  it('promotes Priority 2 to the top when Priority 1 is toggled Full', () => {
    const farFree = makeRanked('free-400', { walkDistanceMeters: 400 });
    const destBay = makeRanked('dest-bay', {
      category: 'destination_parking',
      walkDistanceMeters: 30,
      fee: 'Free',
    });
    const payLot = makeRanked('pay-lot', {
      category: 'pay_and_park',
      walkDistanceMeters: 75,
      fee: '₹20',
    });

    const plan = evaluateLowWalkPlan({
      freeVisible: [farFree],
      freeRecommendations: [farFree],
      accessibleVisible: [destBay, payLot],
      hasDestination: true,
      demoFullZoneIds: { 'dest-bay': true },
    });

    expect(plan.mode).toBe('priority_list');
    expect(plan.priority1Zones).toHaveLength(0);
    expect(plan.priority2Zones.map((z) => z.zone.id)).toEqual(['pay-lot']);
    expect(plan.recommendations[0].zone.id).toBe('pay-lot');
  });

  it('activates Priority 3 (Drop & Park) when both Priority 1 and Priority 2 are Full, or when forced', () => {
    const farFree = makeRanked('free-400', {
      walkDistanceMeters: 400,
      dropOffPoint: [79.0818, 21.1449],
    });
    const destBay = makeRanked('dest-bay', {
      category: 'destination_parking',
      walkDistanceMeters: 30,
      fee: 'Free',
    });
    const payLot = makeRanked('pay-lot', {
      category: 'pay_and_park',
      walkDistanceMeters: 75,
      fee: '₹20',
    });

    const bothFullPlan = evaluateLowWalkPlan({
      freeVisible: [farFree],
      freeRecommendations: [farFree],
      accessibleVisible: [destBay, payLot],
      hasDestination: true,
      demoFullZoneIds: { 'dest-bay': true, 'pay-lot': true },
    });

    expect(bothFullPlan.mode).toBe('drop_and_park');
    expect(bothFullPlan.isDropAndParkActive).toBe(true);
    expect(bothFullPlan.fallbackFreeLane?.zone.id).toBe('free-400');
    expect(bothFullPlan.dropOffPoint).toEqual([79.0818, 21.1449]);

    const forcedPlan = evaluateLowWalkPlan({
      freeVisible: [farFree],
      freeRecommendations: [farFree],
      accessibleVisible: [destBay, payLot],
      hasDestination: false,
      forceDropAndPark: true,
    });

    expect(forcedPlan.mode).toBe('drop_and_park');
    expect(forcedPlan.isDropAndParkActive).toBe(true);
    expect(getEffectiveWalkMeters(farFree, false)).toBe(400);
  });
});
