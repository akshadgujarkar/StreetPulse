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
  const lng = 79.0812 + lngOffset;
  const lat = 21.1436;
  return {
    id,
    name: `Lane ${id}`,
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
    verifiedAt: '2026-12-25',
    isDemo: true,
    capacity: [{ group, spaces: 20, classes }],
  };
}

function makeAvail(zoneId: string, p: number, state: AvailabilityItemDto['state']): AvailabilityItemDto {
  return {
    zoneId,
    group: 'FOUR_WHEELER',
    p,
    chanceOfParking: Math.round(p * 100),
    estimatedFreeSpaces: Math.round(p * 20),
    estimatedOccupancy: Number((1 - p).toFixed(2)),
    usualOccupancy: 0.5,
    state,
    confidence: 'medium',
    lastUpdatedMs: 1_700_000_000_000,
    latestReportAgeSeconds: 60,
    headingThere: 0,
    eventCount: 2,
    isSimulated: true,
  };
}

const TWO_PM_IST = new Date(Date.UTC(2026, 11, 25, 8, 30, 0));

describe('filterAndRankZones', () => {
  it('returns a different nearby recommendation after a lane is passed/full', () => {
    const zones = [
      makeZone('full', 0.0001),
      makeZone('next', 0.0005),
      makeZone('third', 0.001),
    ];
    const result = filterAndRankZones({
      zones,
      availability: [],
      vehicle: 'HATCHBACK',
      origin: { lat: 21.1436, lng: 79.0812 },
      destination: null,
      now: TWO_PM_IST,
    });

    expect(findNextRecommendation(result.recommendations, 'full')?.zone.id).toBe('next');
  });

  it('excludes lanes that do not allow the selected vehicle class', () => {
    const zones = [
      makeZone('2w', 0.0005, { group: 'TWO_WHEELER', classes: ['TWO_WHEELER'] }),
      makeZone('4w-no-suv', 0.001, { group: 'FOUR_WHEELER', classes: ['HATCHBACK', 'SEDAN'] }),
      makeZone('4w-suv', 0.0015, { group: 'FOUR_WHEELER', classes: ['HATCHBACK', 'SEDAN', 'SUV'] }),
    ];

    const suvResult = filterAndRankZones({
      zones,
      availability: [],
      vehicle: 'SUV',
      origin: { lat: 21.1436, lng: 79.0812 },
      destination: null,
      now: TWO_PM_IST,
    });
    expect(suvResult.visibleZones.map((z) => z.zone.id)).toEqual(['4w-suv']);
  });

  it('keeps closed lanes in visibleZones but excludes them from open recommendations', () => {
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
      origin: { lat: 21.1436, lng: 79.0812 },
      destination: null,
      now: TWO_PM_IST,
      limit: 3,
    });

    expect(res.visibleZones.find((z) => z.zone.id === 'closed')?.isOpen).toBe(false);
    expect(res.recommendations).toHaveLength(3);
    expect(res.recommendations.map((r) => r.zone.id)).toEqual(['open-1', 'open-2', 'open-3']);
  });

  it('recommends best lane near destination by chance and walking distance', () => {
    const zones = [makeZone('near-unlikely', 0.0002), makeZone('slightly-farther-likely', 0.001)];
    const availability: AvailabilityItemDto[] = [
      makeAvail('near-unlikely', 0.15, 'UNLIKELY'),
      makeAvail('slightly-farther-likely', 0.90, 'LIKELY'),
    ];

    const res = filterAndRankZones({
      zones,
      availability,
      vehicle: 'SEDAN',
      origin: { lat: 21.1436, lng: 79.0812 },
      destination: { lat: 21.1436, lng: 79.0822 },
      now: TWO_PM_IST,
    });

    expect(res.recommendations[0].zone.id).toBe('slightly-farther-likely');
  });

  it('maps green/amber/red state labels cleanly', () => {
    expect(stateLabel('LIKELY', 0.85, true)).toEqual({
      title: 'Likely',
      subtitle: '~85% estimated chance',
    });
    expect(stateLabel('UNCERTAIN', 0.52, true)).toEqual({
      title: 'Uncertain',
      subtitle: '~52% estimated chance',
    });
    expect(stateLabel('UNLIKELY', 0.18, true)).toEqual({
      title: 'Unlikely',
      subtitle: '~18% estimated chance',
    });
    expect(stateLabel('LIKELY', 0.9, false).title).toBe('Closed now');
  });
});
