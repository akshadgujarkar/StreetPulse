import ngeohash from 'ngeohash';

const GEOHASH6_RE = /^[0-9bcdefghjkmnpqrstuvwxyz]{6}$/;

export function isValidGeohash6(cell: string): boolean {
  return GEOHASH6_RE.test(cell);
}

export function encodeGeohash6(lat: number, lng: number): string {
  return ngeohash.encode(lat, lng, 6);
}

export function cellWithNeighbours(center: string): string[] {
  if (!isValidGeohash6(center)) {
    throw new Error(`Invalid 6-character geohash: ${center}`);
  }
  return [center, ...ngeohash.neighbors(center)];
}
