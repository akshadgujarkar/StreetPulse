import { describe, expect, it } from 'vitest';
import {
  canVerifyZone,
  validateCapacityInput,
  validateZonePolygon,
} from './zones';
import type { GeoJsonPolygon } from '@/lib/zones/types';

const SHORT_POLY: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [79.0878, 21.1456],
      [79.0886, 21.1456],
      [79.0886, 21.1458],
      [79.0878, 21.1458],
      [79.0878, 21.1456],
    ],
  ],
};

const TOO_LONG_POLY: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [79.087, 21.145],
      [79.09, 21.145],
      [79.09, 21.1452],
      [79.087, 21.1452],
      [79.087, 21.145],
    ],
  ],
};

describe('admin lane validation helpers', () => {
  it('accepts valid polygons <= 150 m and rejects longer stretches', () => {
    const ok = validateZonePolygon(SHORT_POLY);
    expect(ok.valid).toBe(true);
    expect(ok.spanMetres).toBeLessThanOrEqual(150);

    const long = validateZonePolygon(TOO_LONG_POLY);
    expect(long.valid).toBe(false);
    expect(long.reason).toContain('150 m');
  });

  it('requires proof and capacity before verifying non-demo lanes', () => {
    expect(
      canVerifyZone({ sourceRef: null, verifiedAt: null, isDemo: false, capacityCount: 1 }).ok,
    ).toBe(false);
    expect(
      canVerifyZone({
        sourceRef: 'NMC-2025-12',
        verifiedAt: '2026-12-17',
        isDemo: false,
        capacityCount: 0,
      }).ok,
    ).toBe(false);
    expect(
      canVerifyZone({
        sourceRef: 'NMC-2025-12',
        verifiedAt: '2026-12-17',
        isDemo: false,
        capacityCount: 1,
      }).ok,
    ).toBe(true);
  });

  it('validates capacity and usual baseline bounds', () => {
    expect(
      validateCapacityInput({
        group: 'FOUR_WHEELER',
        capacity: 8,
        surveyP: 0.6,
        allowedClasses: ['HATCHBACK', 'SEDAN'],
      }).ok,
    ).toBe(true);

    expect(
      validateCapacityInput({
        group: 'FOUR_WHEELER',
        capacity: 8,
        surveyP: 0.99,
        allowedClasses: ['HATCHBACK'],
      }).ok,
    ).toBe(false);
  });
});
