import { describe, expect, it } from 'vitest';
import { validateZonePolygon } from '@/lib/admin/zones';
import { cellWithNeighbours, encodeGeohash6 } from '@/lib/geo/geohash';
import { hasMappedSlots } from '@/lib/zones/types';
import { NAGPUR_EXCEL_FACILITIES, NAGPUR_PRESETS } from './nagpurFacilities';
import { ALL_NAGPUR_ZONES, NAGPUR_EXCEL_LANES, NAGPUR_PROXY_ZONES } from './nagpurLanes';
import { computeSimulatedAvailability, getSimulatedZonesInCells } from './simEngine';

describe('Nagpur Excel static simulation & proxy', () => {
  it('loads 20 facilities + 5 Dharampeth lanes from Parking_slots.xlsx with polygons <= 150 m', () => {
    expect(NAGPUR_EXCEL_FACILITIES).toHaveLength(20);
    expect(NAGPUR_EXCEL_LANES).toHaveLength(5);
    expect(ALL_NAGPUR_ZONES).toHaveLength(25);

    for (const f of [...ALL_NAGPUR_ZONES, ...NAGPUR_PROXY_ZONES]) {
      expect(f.isDemo).toBe(true);
      expect(f.center.lat).toBeGreaterThan(21.13);
      expect(f.center.lat).toBeLessThan(21.17);
      expect(f.center.lng).toBeGreaterThan(79.05);
      expect(f.center.lng).toBeLessThan(79.1);
      expect(f.capacity.length).toBeGreaterThan(0);
      expect(validateZonePolygon(f.geometry).valid).toBe(true);
      // Individual slot records must NOT be invented for zone-level spreadsheets without mapped bays
      expect(hasMappedSlots(f)).toBe(false);
    }
  });

  it('finds facilities near Nagpur area presets via geohash cells and supports proxy fallback', () => {
    for (const preset of NAGPUR_PRESETS) {
      const cells = cellWithNeighbours(encodeGeohash6(preset.coords.lat, preset.coords.lng));
      const zones = getSimulatedZonesInCells(cells, 'excel');
      expect(zones.length).toBeGreaterThan(0);
    }
    const proxyZones = getSimulatedZonesInCells(
      cellWithNeighbours(encodeGeohash6(21.1492, 79.0806)),
      'proxy',
    );
    expect(proxyZones.length).toBeGreaterThan(0);
  });

  it('updates availability estimates when simulated observations and intents are added', () => {
    const zone = ALL_NAGPUR_ZONES[0];
    const now = 1_700_000_000_000;
    const base = computeSimulatedAvailability([zone], [], [], now);
    expect(base[0].state).toBe('NO_RECENT_DATA');

    const fullObs = [
      { zoneId: zone.id, group: 'TWO_WHEELER' as const, kind: 'COULD_NOT_PARK' as const, source: 'DRIVER' as const, createdAtMs: now - 10_000 },
      { zoneId: zone.id, group: 'TWO_WHEELER' as const, kind: 'COULD_NOT_PARK' as const, source: 'DRIVER' as const, createdAtMs: now - 20_000 },
      { zoneId: zone.id, group: 'TWO_WHEELER' as const, kind: 'COULD_NOT_PARK' as const, source: 'DRIVER' as const, createdAtMs: now - 30_000 },
    ];
    const afterFull = computeSimulatedAvailability([zone], fullObs, [], now);
    expect(afterFull.find((i) => i.group === 'TWO_WHEELER')?.state).toBe('LIKELY_FULL');
  });
});
