import { haversineMeters, polygonCenter } from '@/lib/zones/filterAndRank';
import type { GeoJsonPolygon, LatLng } from '@/lib/zones/types';

export type ObsKind =
  | 'PARKED'
  | 'COULD_NOT_PARK'
  | 'LEFT'
  | 'SEEN_PLENTY'
  | 'SEEN_FEW'
  | 'SEEN_FULL';

export type RpcErrorCode =
  | 'AUTH_REQUIRED'
  | 'GPS_TOO_WEAK'
  | 'NOT_AT_ZONE'
  | 'TOO_SOON'
  | 'DAILY_LIMIT'
  | 'ZONE_UNAVAILABLE'
  | 'UNKNOWN';

const KNOWN_CODES: ReadonlyArray<Exclude<RpcErrorCode, 'UNKNOWN'>> = [
  'AUTH_REQUIRED',
  'GPS_TOO_WEAK',
  'NOT_AT_ZONE',
  'TOO_SOON',
  'DAILY_LIMIT',
  'ZONE_UNAVAILABLE',
];

export const MAX_REPORT_SPEED_MPS = 8 / 3.6; // 8 km/h -> ~2.222 m/s

export function parseRpcErrorCode(message: string | null | undefined): RpcErrorCode {
  if (!message) return 'UNKNOWN';
  for (const code of KNOWN_CODES) {
    if (message.includes(code)) return code;
  }
  return 'UNKNOWN';
}

export function userMessageForError(code: RpcErrorCode): string {
  switch (code) {
    case 'AUTH_REQUIRED':
      return 'Please sign in to continue.';
    case 'GPS_TOO_WEAK':
      return 'GPS is weak. Try again in the open.';
    case 'NOT_AT_ZONE':
      return 'You need to be at this spot to report it.';
    case 'TOO_SOON':
      return 'Thanks, we already have your report.';
    case 'DAILY_LIMIT':
      return 'Daily report limit reached.';
    case 'ZONE_UNAVAILABLE':
      return 'This zone is no longer available.';
    default:
      return 'Could not send report. Please try again.';
  }
}

export function isMovingTooFast(
  speedMps: number | null | undefined,
  isPassenger: boolean,
): boolean {
  if (isPassenger || speedMps === null || speedMps === undefined || Number.isNaN(speedMps)) {
    return false;
  }
  return speedMps > MAX_REPORT_SPEED_MPS;
}

export function isPointInRing(point: LatLng, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInsideZone(geometry: GeoJsonPolygon): LatLng {
  const center = polygonCenter(geometry);
  const ring = geometry.coordinates[0] ?? [];
  if (ring.length === 0 || isPointInRing(center, ring)) {
    return center;
  }
  // Fallback for concave shapes: first vertex nudged toward centroid
  const first: LatLng = { lat: ring[0][1], lng: ring[0][0] };
  const mid: LatLng = {
    lat: (first.lat + center.lat) / 2,
    lng: (first.lng + center.lng) / 2,
  };
  return isPointInRing(mid, ring) ? mid : first;
}

function pointToSegmentDistanceMeters(p: LatLng, a: LatLng, b: LatLng): number {
  const latScale = 111_000;
  const lngScale = 111_000 * Math.cos((p.lat * Math.PI) / 180);
  const px = p.lng * lngScale;
  const py = p.lat * latScale;
  const ax = a.lng * lngScale;
  const ay = a.lat * latScale;
  const bx = b.lng * lngScale;
  const by = b.lat * latScale;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return haversineMeters(p, a);

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const proj: LatLng = {
    lat: (ay + t * dy) / latScale,
    lng: (ax + t * dx) / lngScale,
  };
  return haversineMeters(p, proj);
}

export function distanceToZoneMeters(point: LatLng, geometry: GeoJsonPolygon): number {
  const ring = geometry.coordinates[0] ?? [];
  if (ring.length === 0) return Number.POSITIVE_INFINITY;
  if (isPointInRing(point, ring)) return 0;

  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < ring.length - 1; i++) {
    const d = pointToSegmentDistanceMeters(
      point,
      { lat: ring[i][1], lng: ring[i][0] },
      { lat: ring[i + 1][1], lng: ring[i + 1][0] },
    );
    if (d < min) min = d;
  }
  return min;
}

export function buildGoogleMapsDirectionsUrl(
  destination: LatLng,
  travelmode: 'driving' | 'walking' = 'driving',
): string {
  const dest = `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}&travelmode=${travelmode}`;
}
