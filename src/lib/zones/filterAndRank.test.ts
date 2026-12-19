import { describe, expect, it } from 'vitest';
import { filterAndRankZones, findNextRecommendation, stateLabel } from './filterAndRank';
import type { AvailabilityItemDto, ZoneDto } from './types';

function makeZone(
  id: string,
  lngOffset: number,
  options: {
    classes?: Array<'TWO_WHEELER' | 'HATCHBACK' | 'SEDAN' | 'SUV'>;
    group?: 'TWO_WHEELER' | 'FOUR_WHEELER';
    openFrom?: string | null;
    openTo?: string | null;
  } = {},
): ZoneDto {
  const {
    classes = ['HATCHBACK', 'SEDAN'],
    group = 'FOUR_WHEELER',
    openFrom = null,
    openTo = null,
  } = options;
  const lng = 79.0882 + lngOffset;
  const lat = 21.1458;
  return {
    id,
    name: `Zone ${id}`,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [lng, lat],
          [lng + 0.0004, lat],
          [lng + 0.0004, lat + 0.0002],
          [lng, lat + 0.0002],
          [lng, lat],
        ],
      ],
    },
    openFrom,
    openTo,
    feeNote: null,
    verifiedAt: '2026-12-01',
    isDemo: true,
    capacity: [{ group, spaces: 8, classes }],
  };
}

// 14:00 IST
const TWO_PM_IST = new Date(Date.UTC(2026, 11, 17, 8, 30, 0));

describe('filterAndRankZones', () => {
  it('returns a different nearby recommendation after a zone is marked full', () => {
    const zones = [
      makeZone('full', 0.0001),
      makeZone('next', 0.0005),
      makeZone('third', 0.001),
    ];
    const result = filterAndRankZones({
      zones,
      availability: [],
      vehicle: 'HATCHBACK',
      origin: { lat: 21.1458, lng: 79.0882 },
      destination: null,
      now: TWO_PM_IST,
    });

    expect(findNextRecommendation(result.recommendations, 'full')?.zone.id).toBe('next');
  });

  it('excludes zones that do not allow the selected vehicle class', () => {
    const zones = [
      makeZone('2w', 0.0005, { group: 'TWO_WHEELER', classes: ['TWO_WHEELER'] }),
      makeZone('4w-no-suv', 0.001, { group: 'FOUR_WHEELER', classes: ['HATCHBACK', 'SEDAN'] }),
      makeZone('4w-suv', 0.0015, { group: 'FOUR_WHEELER', classes: ['HATCHBACK', 'SEDAN', 'SUV'] }),
    ];

    const suvResult = filterAndRankZones({
      zones,
      availability: [],
      vehicle: 'SUV',
      origin: { lat: 21.1458, lng: 79.0882 },
      destination: null,
      now: TWO_PM_IST,
    });
    expect(suvResult.visibleZones.map((z) => z.zone.id)).toEqual(['4w-suv']);

    const twoWheelerResult = filterAndRankZones({
      zones,
      availability: [],
      vehicle: 'TWO_WHEELER',
      origin: { lat: 21.1458, lng: 79.0882 },
      destination: null,
      now: TWO_PM_IST,
    });
    expect(twoWheelerResult.visibleZones.map((z) => z.zone.id)).toEqual(['2w']);
  });

  it('keeps closed zones in visibleZones (marked closed) but excludes them from top 3 recommendations', () => {
    const zones = [
      makeZone('closed', 0.0001, { openFrom: '20:00', openTo: '06:00' }),
      makeZone('open-1', 0.0005),
      makeZone('open-2', 0.001),
      makeZone('open-3', 0.002),
      makeZone('open-4', 0.003),
    ];

    const res = filterAndRankZones({
      zones,
      availability: [],
      vehicle: 'HATCHBACK',
      origin: { lat: 21.1458, lng: 79.0882 },
      destination: null,
      now: TWO_PM_IST,
    });

    expect(res.visibleZones.find((z) => z.zone.id === 'closed')?.isOpen).toBe(false);
    expect(res.recommendations).toHaveLength(3);
    expect(res.recommendations.map((r) => r.zone.id)).toEqual(['open-1', 'open-2', 'open-3']);
  });

  it('ranks by expectedCostSeconds combining drive/walk distance and likelihood', () => {
    const zones = [makeZone('near-full', 0.0002), makeZone('slightly-farther-free', 0.001)];
    const availability: AvailabilityItemDto[] = [
      {
        zoneId: 'near-full',
        group: 'FOUR_WHEELER',
        p: 0.2,
        state: 'LIKELY_FULL',
        confidence: 'HIGH',
        latestReportAgeSeconds: 60,
        headingThere: 0,
      },
      {
        zoneId: 'slightly-farther-free',
        group: 'FOUR_WHEELER',
        p: 0.9,
        state: 'LIKELY_FREE',
        confidence: 'HIGH',
        latestReportAgeSeconds: 60,
        headingThere: 0,
      },
    ];

    const res = filterAndRankZones({
      zones,
      availability,
      vehicle: 'SEDAN',
      origin: { lat: 21.1458, lng: 79.0882 },
      destination: { lat: 21.1458, lng: 79.0892 },
      now: TWO_PM_IST,
    });

    expect(res.recommendations[0].zone.id).toBe('slightly-farther-free');
    expect(res.recommendations[0].walkMetres).toBeLessThan(res.recommendations[1].walkMetres);
  });

  it('maps NO_RECENT_DATA usual pattern wording accurately', () => {
    expect(stateLabel('NO_RECENT_DATA', 0.75, true).subtitle).toBe('Usual at this hour: often free');
    expect(stateLabel('NO_RECENT_DATA', 0.5, true).subtitle).toBe('Usual at this hour: often busy');
    expect(stateLabel('NO_RECENT_DATA', 0.2, true).subtitle).toBe('Usual at this hour: usually full');
    expect(stateLabel('LIKELY_FREE', 0.9, false).title).toBe('Closed now');
  });
});
