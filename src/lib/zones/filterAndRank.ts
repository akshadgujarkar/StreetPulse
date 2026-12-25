import { expectedCostSeconds } from '@/lib/availability/estimator';
import { isZoneOpenAt } from '@/lib/hours';
import type {
  AvailabilityItemDto,
  GeoJsonPolygon,
  LatLng,
  ParkingState,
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
  if (p >= 0.65) return 'often likely';
  if (p >= 0.35) return 'often uncertain';
  return 'usually unlikely';
}

export function formatReportAge(ageSeconds: number | null): string {
  if (ageSeconds === null) {
    return 'Usual pattern · no recent events';
  }
  if (ageSeconds < 60) {
    return 'Updated < 1 min ago';
  }
  const mins = Math.round(ageSeconds / 60);
  return `Updated ${mins} min ago`;
}

export function stateLabel(
  state: ParkingState | null,
  p: number | null,
  isOpen: boolean,
): { title: string; subtitle: string } {
  if (!isOpen) {
    return { title: 'Closed now', subtitle: 'Outside permitted hours' };
  }
  const pct = p !== null ? Math.round(p * 100) : 50;
  if (state === 'LIKELY') {
    return { title: 'Likely', subtitle: `~${pct}% estimated chance` };
  }
  if (state === 'UNCERTAIN') {
    return { title: 'Uncertain', subtitle: `~${pct}% estimated chance` };
  }
  if (state === 'UNLIKELY') {
    return { title: 'Unlikely', subtitle: `~${pct}% estimated chance` };
  }
  return { title: 'Uncertain', subtitle: `Usual pattern: ${usualPatternText(p ?? 0.5)}` };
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
  limit?: number;
}

export interface DiscoveryResult {
  visibleZones: RankedZone[];
  recommendations: RankedZone[];
}

export function filterAndRankZones(params: FilterAndRankParams): DiscoveryResult {
  const { zones, availability, vehicle, origin, destination, now = new Date(), limit = 8 } = params;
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
    // When destination is set, rank by chance and walking distance (with light drive weight)
    const costSeconds = destination
      ? expectedCostSeconds(driveMetres * 0.25, walkMetres, p)
      : expectedCostSeconds(driveMetres, 0, p);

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
