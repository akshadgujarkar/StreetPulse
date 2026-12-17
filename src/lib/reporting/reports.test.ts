import { describe, expect, it } from 'vitest';
import {
  buildGoogleMapsDirectionsUrl,
  distanceToZoneMeters,
  isMovingTooFast,
  parseRpcErrorCode,
  pointInsideZone,
  userMessageForError,
} from './reports';
import type { GeoJsonPolygon } from '@/lib/zones/types';

const SAMPLE_ZONE: GeoJsonPolygon = {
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

describe('reporting helpers', () => {
  it('parses and maps every RPC error code to the specified user message', () => {
    const cases = [
      ['AUTH_REQUIRED', 'Please sign in to continue.'],
      ['GPS_TOO_WEAK', 'GPS is weak. Try again in the open.'],
      ['NOT_AT_ZONE', 'You need to be at this spot to report it.'],
      ['TOO_SOON', 'Thanks, we already have your report.'],
      ['DAILY_LIMIT', 'Daily report limit reached.'],
      ['ZONE_UNAVAILABLE', 'This zone is no longer available.'],
    ] as const;

    for (const [code, expectedMsg] of cases) {
      expect(parseRpcErrorCode(`new row violates: ${code}`)).toBe(code);
      expect(userMessageForError(code)).toBe(expectedMsg);
    }
    expect(parseRpcErrorCode('something unexpected')).toBe('UNKNOWN');
  });

  it('hides reporting above 8 km/h unless overridden as passenger', () => {
    expect(isMovingTooFast(null, false)).toBe(false);
    expect(isMovingTooFast(2.0, false)).toBe(false); // 7.2 km/h
    expect(isMovingTooFast(3.0, false)).toBe(true); // 10.8 km/h
    expect(isMovingTooFast(3.0, true)).toBe(false); // passenger override
  });

  it('computes polygon interior point and boundary distance accurately', () => {
    const inside = pointInsideZone(SAMPLE_ZONE);
    expect(distanceToZoneMeters(inside, SAMPLE_ZONE)).toBe(0);

    const nearby = { lat: 21.146, lng: 79.0882 }; // ~22 m north
    const dist = distanceToZoneMeters(nearby, SAMPLE_ZONE);
    expect(dist).toBeGreaterThan(15);
    expect(dist).toBeLessThan(30);
  });

  it('builds Google Maps driving and walking URLs without an API key', () => {
    const driving = buildGoogleMapsDirectionsUrl({ lat: 21.1457, lng: 79.0882 }, 'driving');
    expect(driving).toContain('https://www.google.com/maps/dir/?api=1');
    expect(driving).toContain('destination=21.145700%2C79.088200');
    expect(driving).toContain('travelmode=driving');

    const walking = buildGoogleMapsDirectionsUrl({ lat: 21.1457, lng: 79.0882 }, 'walking');
    expect(walking).toContain('travelmode=walking');
  });
});
