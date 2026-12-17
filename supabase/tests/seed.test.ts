import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SEED_PATH = path.resolve(import.meta.dirname, '..', 'seed.demo.sql');

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

describe('supabase/seed.demo.sql', () => {
  const sql = fs.readFileSync(SEED_PATH, 'utf8');

  it('contains 12 fictional demo zones all marked is_demo = true and VERIFIED', () => {
    const idMatches = sql.match(/'11111111-1111-4111-8111-0000000000(0[1-9]|1[0-2])'/g);
    const uniqueIds = new Set(idMatches ?? []);
    expect(uniqueIds.size).toBe(12);

    const demoMatches = sql.match(/'VERIFIED',\s*'DEMO-FICTIONAL-\d{2}',[^\n]+,\s*true\s*\r?\n\s*\)/g);
    expect(demoMatches?.length).toBe(12);
  });

  it('keeps every polygon closed, near Nagpur (21.1458, 79.0882), and <= 150 m long', () => {
    const geojsonMatches = [...sql.matchAll(/st_geomfromgeojson\('([^']+)'\)/g)];
    expect(geojsonMatches).toHaveLength(12);

    for (const match of geojsonMatches) {
      const poly = JSON.parse(match[1]) as { type: string; coordinates: number[][][] };
      expect(poly.type).toBe('Polygon');
      const ring = poly.coordinates[0];
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring[ring.length - 1]);

      let maxSpanM = 0;
      for (const [lng, lat] of ring) {
        // Nagpur center check (~within 1 km) and [lng, lat] order check
        expect(lng).toBeGreaterThan(79.07);
        expect(lng).toBeLessThan(79.10);
        expect(lat).toBeGreaterThan(21.13);
        expect(lat).toBeLessThan(21.16);
        expect(haversineMeters(21.1458, 79.0882, lat, lng)).toBeLessThan(1000);
      }

      for (let i = 0; i < ring.length; i++) {
        for (let j = i + 1; j < ring.length; j++) {
          const d = haversineMeters(ring[i][1], ring[i][0], ring[j][1], ring[j][0]);
          if (d > maxSpanM) maxSpanM = d;
        }
      }
      expect(maxSpanM).toBeLessThanOrEqual(150);
    }
  });

  it('sets valid survey_p values within [0.05, 0.95] and positive capacities', () => {
    const capMatches = [
      ...sql.matchAll(
        /\('11111111-1111-4111-8111-0000000000\d{2}',\s*'(?:TWO_WHEELER|FOUR_WHEELER)',\s*(\d+),\s*array\[[^\]]+\]::vehicle_class\[\],\s*(0\.\d+)\)/g,
      ),
    ];
    expect(capMatches.length).toBeGreaterThanOrEqual(12);
    for (const m of capMatches) {
      const cap = Number(m[1]);
      const surveyP = Number(m[2]);
      expect(cap).toBeGreaterThan(0);
      expect(surveyP).toBeGreaterThanOrEqual(0.05);
      expect(surveyP).toBeLessThanOrEqual(0.95);
    }
  });
});
