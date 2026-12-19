import { CONFIG, expectedCostSeconds, type State } from '@/lib/availability/estimator';
import { isZoneOpenAt } from '@/lib/hours';
import type {
  AvailabilityItemDto,
  GeoJsonPolygon,
  LatLng,
  RankedZone,
  VehicleClass,
  ZoneCapacityDto,
  ZoneDto,
} from './types';

export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function polygonCenter(geometry: GeoJsonPolygon): LatLng {
  const ring = geometry.coordinates[0] ?? [];
  if (ring.length === 0) {
    return { lat: 0, lng: 0 };
  }

  const hasClosingPoint =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1];
  const points = hasClosingPoint ? ring.slice(0, -1) : ring;
  let sumLat = 0;
  let sumLng = 0;
  for (const [lng, lat] of points) {
    sumLng += lng;
    sumLat += lat;
  }
  return {
    lat: sumLat / points.length,
    lng: sumLng / points.length,
  };
}

export function findNextRecommendation(
  recommendations: ReadonlyArray<RankedZone>,
  excludedZoneId: string | null,
): RankedZone | null {
  if (!excludedZoneId) return recommendations[0] ?? null;
  return recommendations.find((item) => item.zone.id !== excludedZoneId) ?? null;
}

export function findCapacityForVehicle(
  zone: ZoneDto,
  vehicle: VehicleClass,
): ZoneCapacityDto | null {
  for (const cap of zone.capacity ?? []) {
    if (cap.classes.includes(vehicle)) {
      return cap;
    }
  }
  return null;
}

export function usualPatternText(p: number): string {
  if (p >= CONFIG.freeAt) return 'often free';
  if (p >= CONFIG.fullBelow) return 'often busy';
  return 'usually full';
}

export function formatReportAge(ageSeconds: number | null): string {
  if (ageSeconds === null) {
    return 'No recent reports';
  }
  if (ageSeconds < 60) {
    return 'last report < 1 min ago';
  }
  const mins = Math.round(ageSeconds / 60);
  return `last report ${mins} min ago`;
}

export function stateLabel(
  state: State | null,
  p: number | null,
  isOpen: boolean,
): { title: string; subtitle: string } {
  if (!isOpen) {
    return { title: 'Closed now', subtitle: 'Outside permitted hours' };
  }
  if (!state || state === 'NO_RECENT_DATA') {
    const usual = p !== null ? usualPatternText(p) : 'often busy';
    return {
      title: 'No recent reports',
      subtitle: `Usual at this hour: ${usual}`,
    };
  }
  if (state === 'LIKELY_FREE') {
    return { title: 'Likely free', subtitle: 'Good chance of finding a spot' };
  }
  if (state === 'MAY_BE_TIGHT') {
    return { title: 'May be tight', subtitle: 'Limited spaces reported' };
  }
  return { title: 'Likely full', subtitle: 'Recent reports say full' };
}

export function formatDistance(metres: number): string {
  if (metres < 1000) {
    return `${Math.round(metres / 10) * 10} m`;
  }
  return `${(metres / 1000).toFixed(1)} km`;
}

export interface FilterAndRankParams {
  zones: ZoneDto[];
  availability: AvailabilityItemDto[];
  vehicle: VehicleClass;
  origin: LatLng;
  destination: LatLng | null;
  now?: Date;
  /** How many open zones to recommend. Defaults to 3. */
  limit?: number;
}

export interface DiscoveryResult {
  /** Zones compatible with the chosen vehicle (open zones + closed zones drawn greyed on map). */
  visibleZones: RankedZone[];
  /** Up to `limit` best open recommendations, ordered lowest expectedCostSeconds first. */
  recommendations: RankedZone[];
}

export function filterAndRankZones(params: FilterAndRankParams): DiscoveryResult {
  const { zones, availability, vehicle, origin, destination, now = new Date(), limit = 3 } = params;
  const availMap = new Map<string, AvailabilityItemDto>();
  for (const item of availability) {
    availMap.set(`${item.zoneId}:${item.group}`, item);
  }

  const visibleZones: RankedZone[] = [];

  for (const zone of zones) {
    const cap = findCapacityForVehicle(zone, vehicle);
    if (!cap) continue;

    const center = polygonCenter(zone.geometry);
    const isOpen = isZoneOpenAt(zone.openFrom, zone.openTo, now);
    const avail = availMap.get(`${zone.id}:${cap.group}`) ?? null;
    const p = avail?.p ?? 0.5;
    const driveMetres = haversineMeters(origin, center);
    const walkMetres = destination ? haversineMeters(center, destination) : 0;
    const costSeconds = expectedCostSeconds(driveMetres, walkMetres, p);

    visibleZones.push({
      zone,
      group: cap.group,
      spaces: cap.spaces,
      center,
      isOpen,
      availability: avail,
      driveMetres,
      walkMetres,
      costSeconds,
    });
  }

  const recommendations = visibleZones
    .filter((item) => item.isOpen)
    .sort((a, b) => a.costSeconds - b.costSeconds)
    .slice(0, limit);

  return { visibleZones, recommendations };
}
