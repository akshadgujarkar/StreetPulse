import { describe, expect, it } from 'vitest';
import { cellWithNeighbours, encodeGeohash6, isValidGeohash6 } from './geohash';

describe('geohash helpers', () => {
  it('validates 6-character base32 geohash strings', () => {
    expect(isValidGeohash6('teu3z1')).toBe(true);
    expect(isValidGeohash6('tgb0r9')).toBe(true);
    expect(isValidGeohash6('abc')).toBe(false);
    expect(isValidGeohash6('abca12')).toBe(false); // 'a' is invalid in geohash base32
    expect(isValidGeohash6('TEU3Z1')).toBe(false);
  });

  it('encodes Nagpur center coordinates to a 6-char geohash', () => {
    const cell = encodeGeohash6(21.1458, 79.0882);
    expect(cell).toHaveLength(6);
    expect(isValidGeohash6(cell)).toBe(true);
  });

  it('returns the center cell plus 8 unique neighbours', () => {
    const center = encodeGeohash6(21.1458, 79.0882);
    const cells = cellWithNeighbours(center);
    expect(cells).toHaveLength(9);
    expect(cells[0]).toBe(center);
    expect(new Set(cells).size).toBe(9);
  });
});
