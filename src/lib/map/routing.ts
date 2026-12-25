import { point } from '@turf/helpers';
import rhumbBearing from '@turf/rhumb-bearing';
import type { LatLng } from '@/lib/zones/types';

export type RouteCoordinate = readonly [number, number];

export interface DrivingRoute {
  from: LatLng;
  to: LatLng;
  coordinates: RouteCoordinate[];
}

export interface RoutePose extends LatLng {
  bearing: number;
}

interface FetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

type FetchLike = (input: string) => Promise<FetchResponse>;

const ROUTING_API_URL = 'https://router.project-osrm.org/route/v1/driving';

function isRouteCoordinate(value: unknown): value is RouteCoordinate {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1])
  );
}

function parseRouteCoordinates(value: unknown): RouteCoordinate[] {
  if (!value || typeof value !== 'object') {
    throw new Error('Road routing returned an invalid response.');
  }

  const response = value as {
    code?: unknown;
    routes?: unknown;
  };
  if (response.code !== 'Ok' || !Array.isArray(response.routes)) {
    throw new Error('Road routing could not find a route.');
  }

  const firstRoute = response.routes[0] as
    | { geometry?: { coordinates?: unknown } }
    | undefined;
  const coordinates = firstRoute?.geometry?.coordinates;
  if (
    !Array.isArray(coordinates) ||
    coordinates.length < 2 ||
    !coordinates.every(isRouteCoordinate)
  ) {
    throw new Error('Road routing returned an incomplete route.');
  }

  return coordinates;
}

export async function fetchDrivingRoute(
  from: LatLng,
  to: LatLng,
  fetcher: FetchLike = fetch,
): Promise<RouteCoordinate[]> {
  const url =
    `${ROUTING_API_URL}/${from.lng},${from.lat};${to.lng},${to.lat}` +
    '?overview=full&geometries=geojson&steps=false';
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Road routing failed (${response.status}).`);
  }

  return parseRouteCoordinates(await response.json());
}

/** Computes clockwise rhumb bearing in degrees [-180, 180] from north using Turf.js. */
export function computeRhumbBearing(from: LatLng, to: LatLng): number {
  if (from.lat === to.lat && from.lng === to.lng) {
    return 0;
  }
  return rhumbBearing(point([from.lng, from.lat]), point([to.lng, to.lat]));
}

/** Shortest-path angular interpolation so car turns smoothly at corners. */
export function interpolateBearing(currentDeg: number, targetDeg: number, factor: number): number {
  const delta = ((((targetDeg - currentDeg) % 360) + 540) % 360) - 180;
  return currentDeg + delta * Math.max(0, Math.min(1, factor));
}

export function pointAndBearingAlongRoute(
  coordinates: readonly RouteCoordinate[],
  progress: number,
): RoutePose {
  if (coordinates.length === 0) {
    throw new Error('A route requires at least one coordinate.');
  }
  if (coordinates.length === 1) {
    return { lng: coordinates[0][0], lat: coordinates[0][1], bearing: 0 };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  const lengths = coordinates.slice(1).map((coordinate, index) => {
    const previous = coordinates[index];
    return Math.hypot(coordinate[0] - previous[0], coordinate[1] - previous[1]);
  });
  const totalLength = lengths.reduce((sum, length) => sum + length, 0);
  if (totalLength === 0) {
    return { lng: coordinates[0][0], lat: coordinates[0][1], bearing: 0 };
  }

  const targetLength = clamped * totalLength;
  let travelled = 0;
  for (let index = 0; index < lengths.length; index++) {
    const segmentLength = lengths[index];
    if (travelled + segmentLength >= targetLength) {
      const segmentProgress =
        segmentLength === 0 ? 0 : (targetLength - travelled) / segmentLength;
      const start = coordinates[index];
      const end = coordinates[index + 1];
      const pos: LatLng = {
        lng: start[0] + (end[0] - start[0]) * segmentProgress,
        lat: start[1] + (end[1] - start[1]) * segmentProgress,
      };
      const bearing =
        segmentLength > 0
          ? computeRhumbBearing({ lng: start[0], lat: start[1] }, { lng: end[0], lat: end[1] })
          : 0;
      return { ...pos, bearing };
    }
    travelled += segmentLength;
  }

  const prev = coordinates[coordinates.length - 2];
  const end = coordinates[coordinates.length - 1];
  return {
    lng: end[0],
    lat: end[1],
    bearing: computeRhumbBearing({ lng: prev[0], lat: prev[1] }, { lng: end[0], lat: end[1] }),
  };
}

export function pointAlongRoute(
  coordinates: readonly RouteCoordinate[],
  progress: number,
): LatLng {
  const { lat, lng } = pointAndBearingAlongRoute(coordinates, progress);
  return { lat, lng };
}
