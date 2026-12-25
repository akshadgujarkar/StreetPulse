import type { RankedZone, ZoneCategory, ZoneDto } from './types';

export type LowWalkPlanMode = 'normal_close_free' | 'priority_list' | 'drop_and_park';

export interface LowWalkPlanResult {
  mode: LowWalkPlanMode;
  visibleZones: RankedZone[];
  recommendations: RankedZone[];
  priority1Zones: RankedZone[];
  priority2Zones: RankedZone[];
  fallbackFreeLane: RankedZone | null;
  dropOffPoint: [number, number] | null;
  isDropAndParkActive: boolean;
}

const DEFAULT_SITABULDI_DROPOFF: [number, number] = [79.0818, 21.1449];

export function getZoneCategory(zone: Pick<ZoneDto, 'category'>): ZoneCategory {
  return zone.category ?? 'free_lane';
}

export function getEffectiveWalkMeters(item: RankedZone, hasDestination: boolean): number {
  if (typeof item.zone.walkDistanceMeters === 'number') {
    return item.zone.walkDistanceMeters;
  }
  return Math.round(hasDestination ? item.walkMetres : item.driveMetres);
}

export function isZoneAvailable(
  item: RankedZone,
  demoFullZoneIds: Readonly<Record<string, boolean>> = {},
): boolean {
  if (demoFullZoneIds[item.zone.id]) return false;
  if (!item.isOpen) return false;
  if (!item.availability) return true;
  return item.availability.state !== 'UNLIKELY' && item.availability.estimatedFreeSpaces > 0;
}

/**
 * Applies demo "Full" overrides to RankedZone items so UI badges, map markers, and
 * ZoneSheet details all reflect the toggled Full state consistently.
 */
export function applyDemoFullOverrides(
  items: ReadonlyArray<RankedZone>,
  demoFullZoneIds: Readonly<Record<string, boolean>>,
): RankedZone[] {
  return items.map((item) => {
    if (!demoFullZoneIds[item.zone.id] || !item.availability) return item;
    return {
      ...item,
      availability: {
        ...item.availability,
        p: 0,
        chanceOfParking: 0,
        estimatedFreeSpaces: 0,
        estimatedOccupancy: 1,
        state: 'UNLIKELY',
      },
    };
  });
}

/**
 * Pure decision tree for Elderly / Low-Walk Mode:
 * 1. If an available free_lane is <= 100m away: keep normal flow and show it as BEST MATCH.
 * 2. Otherwise (nearest free_lane > 100m):
 *    - Priority 1: available destination_parking (< 100m)
 *    - Priority 2: available pay_and_park (< 100m)
 *    - Priority 3 (Fallback): 2-Leg "Drop & Park" Card when both Priority 1 & 2 are Full,
 *      or when the user manually activates the 400m Free Lane with Drop-Off.
 */
export function evaluateLowWalkPlan(params: {
  freeVisible: ReadonlyArray<RankedZone>;
  freeRecommendations: ReadonlyArray<RankedZone>;
  accessibleVisible: ReadonlyArray<RankedZone>;
  hasDestination: boolean;
  demoFullZoneIds?: Readonly<Record<string, boolean>>;
  forceDropAndPark?: boolean;
}): LowWalkPlanResult {
  const {
    freeVisible,
    freeRecommendations,
    accessibleVisible,
    hasDestination,
    demoFullZoneIds = {},
    forceDropAndPark = false,
  } = params;

  const accessibleWithOverrides = applyDemoFullOverrides(accessibleVisible, demoFullZoneIds);
  const freeWithOverrides = applyDemoFullOverrides(freeVisible, demoFullZoneIds);
  const freeRecsWithOverrides = applyDemoFullOverrides(freeRecommendations, demoFullZoneIds);

  const visibleZones = [...accessibleWithOverrides, ...freeWithOverrides];

  // Rule 1: Check if an available free_lane is <= 100m away
  const closeAvailableFree = freeRecsWithOverrides.filter(
    (item) =>
      getZoneCategory(item.zone) === 'free_lane' &&
      isZoneAvailable(item, demoFullZoneIds) &&
      getEffectiveWalkMeters(item, hasDestination) <= 100,
  );

  if (closeAvailableFree.length > 0) {
    const closeIds = new Set(closeAvailableFree.map((item) => item.zone.id));
    const remainingFree = freeRecsWithOverrides.filter((item) => !closeIds.has(item.zone.id));
    return {
      mode: 'normal_close_free',
      visibleZones,
      recommendations: [...closeAvailableFree, ...remainingFree],
      priority1Zones: [],
      priority2Zones: [],
      fallbackFreeLane: null,
      dropOffPoint: null,
      isDropAndParkActive: false,
    };
  }

  // Rule 2: Nearest available free_lane is > 100m
  const priority1Zones = accessibleWithOverrides
    .filter(
      (item) =>
        getZoneCategory(item.zone) === 'destination_parking' &&
        isZoneAvailable(item, demoFullZoneIds) &&
        getEffectiveWalkMeters(item, hasDestination) < 100,
    )
    .sort((a, b) => getEffectiveWalkMeters(a, hasDestination) - getEffectiveWalkMeters(b, hasDestination));

  const priority2Zones = accessibleWithOverrides
    .filter(
      (item) =>
        getZoneCategory(item.zone) === 'pay_and_park' &&
        isZoneAvailable(item, demoFullZoneIds) &&
        getEffectiveWalkMeters(item, hasDestination) < 100,
    )
    .sort((a, b) => getEffectiveWalkMeters(a, hasDestination) - getEffectiveWalkMeters(b, hasDestination));

  const fallbackFreeLane =
    freeRecsWithOverrides.find(
      (item) => item.zone.walkDistanceMeters === 400 && isZoneAvailable(item, demoFullZoneIds),
    ) ??
    freeRecsWithOverrides.find((item) => item.zone.walkDistanceMeters === 400) ??
    freeRecsWithOverrides.find((item) => isZoneAvailable(item, demoFullZoneIds)) ??
    freeRecsWithOverrides[0] ??
    null;

  const dropOffPoint =
    fallbackFreeLane?.zone.dropOffPoint ??
    accessibleWithOverrides[0]?.zone.dropOffPoint ??
    DEFAULT_SITABULDI_DROPOFF;

  const isDropAndParkActive =
    forceDropAndPark || (priority1Zones.length === 0 && priority2Zones.length === 0);

  return {
    mode: isDropAndParkActive ? 'drop_and_park' : 'priority_list',
    visibleZones,
    recommendations: [...priority1Zones, ...priority2Zones, ...freeRecsWithOverrides],
    priority1Zones,
    priority2Zones,
    fallbackFreeLane,
    dropOffPoint,
    isDropAndParkActive,
  };
}
