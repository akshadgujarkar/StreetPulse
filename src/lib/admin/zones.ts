import { haversineMeters } from '@/lib/zones/filterAndRank';
import {
  isValidPolygonGeometry,
  type GeoJsonPolygon,
  type VehicleClass,
  type VehicleGroup,
} from '@/lib/zones/types';

export const MAX_ZONE_SPAN_M = 150;

export function polygonSpanMeters(geometry: GeoJsonPolygon): number {
  const ring = geometry.coordinates[0] ?? [];
  let maxSpan = 0;
  for (let i = 0; i < ring.length; i++) {
    for (let j = i + 1; j < ring.length; j++) {
      const d = haversineMeters(
        { lat: ring[i][1], lng: ring[i][0] },
        { lat: ring[j][1], lng: ring[j][0] },
      );
      if (d > maxSpan) maxSpan = d;
    }
  }
  return maxSpan;
}

function validateClosedPolygonSpan(
  geometry: GeoJsonPolygon,
  maxSpanM: number,
  tooLongMessage: (spanMetres: number) => string,
): {
  valid: boolean;
  spanMetres: number;
  reason?: string;
} {
  if (geometry.type !== 'Polygon' || !Array.isArray(geometry.coordinates[0])) {
    return { valid: false, spanMetres: 0, reason: 'Draw a closed polygon first.' };
  }
  const ring = geometry.coordinates[0];
  if (ring.length < 4) {
    return { valid: false, spanMetres: 0, reason: 'Polygon needs at least 3 corners.' };
  }
  if (!isValidPolygonGeometry(geometry)) {
    return { valid: false, spanMetres: 0, reason: 'Polygon ring must be closed.' };
  }
  const spanMetres = polygonSpanMeters(geometry);
  if (spanMetres === 0) {
    return { valid: false, spanMetres: 0, reason: 'Polygon area is zero.' };
  }
  if (spanMetres > maxSpanM) {
    return {
      valid: false,
      spanMetres,
      reason: tooLongMessage(spanMetres),
    };
  }
  return { valid: true, spanMetres };
}

export function validateZonePolygon(geometry: GeoJsonPolygon): {
  valid: boolean;
  spanMetres: number;
  reason?: string;
} {
  return validateClosedPolygonSpan(
    geometry,
    MAX_ZONE_SPAN_M,
    (span) => `Lane is ${Math.round(span)} m long. Keep each lane 150 m or shorter.`,
  );
}

export function canVerifyZone(input: {
  sourceRef: string | null | undefined;
  verifiedAt: string | null | undefined;
  isDemo: boolean;
  capacityCount: number;
}): { ok: boolean; reason?: string } {
  if (input.capacityCount <= 0) {
    return { ok: false, reason: 'Add at least one vehicle capacity entry before verifying.' };
  }
  if (!input.isDemo && (!input.sourceRef?.trim() || !input.verifiedAt?.trim())) {
    return {
      ok: false,
      reason: 'Real lanes require both source proof and verification date.',
    };
  }
  return { ok: true };
}

export function validateCapacityInput(input: {
  group: VehicleGroup;
  capacity: number;
  surveyP: number;
  allowedClasses: VehicleClass[];
}): { ok: boolean; reason?: string } {
  if (!Number.isInteger(input.capacity) || input.capacity <= 0) {
    return { ok: false, reason: 'Capacity must be a positive whole number.' };
  }
  if (!Number.isFinite(input.surveyP) || input.surveyP < 0.05 || input.surveyP > 0.95) {
    return { ok: false, reason: 'Usual baseline must be between 0.05 and 0.95.' };
  }
  if (input.allowedClasses.length === 0) {
    return { ok: false, reason: 'Select at least one allowed vehicle class.' };
  }
  const validClasses =
    input.group === 'TWO_WHEELER'
      ? input.allowedClasses.every((c) => c === 'TWO_WHEELER')
      : input.allowedClasses.every((c) => c !== 'TWO_WHEELER');
  if (!validClasses) {
    return { ok: false, reason: 'Allowed classes must match the selected vehicle group.' };
  }
  return { ok: true };
}
