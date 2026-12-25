import { describe, expect, it } from 'vitest';
import { validateZonePolygon } from '@/lib/admin/zones';
import { cellWithNeighbours, encodeGeohash6 } from '@/lib/geo/geohash';
import { NAGPUR_PRESETS } from './nagpurFacilities';
import { SITABULDI_LANES } from './nagpurLanes';
import { computeSimulatedAvailability, getSimulatedZonesInCells } from './simEngine';

describe('Sitabuldi 8-lane simulated dataset & availability engine', () => {
  it('defines exactly 8 lanes in one busy Sitabuldi area with hourly weekday/weekend/event occupancy curves', () => {
    expect(SITABULDI_LANES).toHaveLength(8);

    for (const lane of SITABULDI_LANES) {
      expect(lane.isDemo).toBe(true);
      expect(lane.area).toBe('Sitabuldi');
      expect(lane.laneCapacity).toBeGreaterThan(0);
      expect(lane.center.lat).toBeGreaterThan(21.14);
      expect(lane.center.lat).toBeLessThan(21.155);
      expect(lane.center.lng).toBeGreaterThan(79.075);
      expect(lane.center.lng).toBeLessThan(79.09);
      expect(validateZonePolygon(lane.geometry).valid).toBe(true);

      for (const dayType of ['weekday', 'weekend', 'event'] as const) {
        const curve = lane.usualOccupancy[dayType];
        expect(curve).toHaveLength(24);
        for (const v of curve) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('finds Sitabuldi lanes near area presets via geohash cells', () => {
    for (const preset of NAGPUR_PRESETS) {
      const cells = cellWithNeighbours(encodeGeohash6(preset.coords.lat, preset.coords.lng));
      const zones = getSimulatedZonesInCells(cells);
      expect(zones.length).toBeGreaterThan(0);
    }
  });

  it('updates lane chance and state when simulated app events arrive', () => {
    const lane = SITABULDI_LANES[0];
    const now = Date.UTC(2026, 11, 25, 9, 0, 0); // 14:30 IST
    const base = computeSimulatedAvailability([lane], [], [], now, 'weekday');
    expect(base[0].isSimulated).toBe(true);
    expect(base[0].chanceOfParking).toBeGreaterThan(0);

    const fullEvents = [
      { laneId: lane.id, kind: 'PASSED_WITHOUT_PARKING' as const, timestampMs: now - 10_000 },
      { laneId: lane.id, kind: 'PASSED_WITHOUT_PARKING' as const, timestampMs: now - 20_000 },
      { laneId: lane.id, kind: 'PASSED_WITHOUT_PARKING' as const, timestampMs: now - 30_000 },
      { laneId: lane.id, kind: 'PASSED_WITHOUT_PARKING' as const, timestampMs: now - 40_000 },
    ];
    const afterFull = computeSimulatedAvailability([lane], fullEvents, [], now, 'weekday');
    expect(afterFull[0].state).toBe('UNLIKELY');
    expect(afterFull[0].chanceOfParking).toBeLessThan(35);
    expect(afterFull[0].confidence).toBe('high');
  });
});
