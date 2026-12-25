import type {
  DayType,
  GeoJsonPolygon,
  LaneDefinition,
  LaneUsualOccupancy,
  LatLng,
  ZoneCategory,
} from '@/lib/zones/types';

function makeCurbStrip(center: LatLng, orientation: 'ns' | 'ew'): GeoJsonPolygon {
  const { lat, lng } = center;
  if (orientation === 'ew') {
    const dLat = 0.00009;
    const dLng = 0.00052; // ~108 m span
    return {
      type: 'Polygon',
      coordinates: [
        [
          [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
          [Number((lng + dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
          [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
          [Number((lng - dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
          [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
        ],
      ],
    };
  }
  const dLat = 0.00046; // ~102 m span
  const dLng = 0.00011;
  return {
    type: 'Polygon',
    coordinates: [
      [
        [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number((lng - dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
      ],
    ],
  };
}

function buildHourlyCurve(
  base: readonly number[],
  offset: number,
  scale = 1,
): readonly number[] {
  return base.map((v) => Number(Math.max(0.05, Math.min(0.98, v * scale + offset)).toFixed(2)));
}

// 24-hour baseline curves for Sitabuldi busy commercial area (00:00 .. 23:00)
const WEEKDAY_CORE = [
  0.10, 0.08, 0.07, 0.07, 0.09, 0.14,
  0.22, 0.38, 0.62, 0.80, 0.84, 0.76,
  0.66, 0.62, 0.60, 0.64, 0.74, 0.86,
  0.90, 0.85, 0.70, 0.48, 0.28, 0.16,
] as const;

const WEEKEND_CORE = [
  0.12, 0.09, 0.08, 0.07, 0.08, 0.10,
  0.16, 0.26, 0.38, 0.50, 0.64, 0.74,
  0.80, 0.82, 0.78, 0.76, 0.82, 0.89,
  0.93, 0.91, 0.82, 0.62, 0.38, 0.20,
] as const;

const EVENT_CORE = [
  0.16, 0.12, 0.10, 0.09, 0.10, 0.16,
  0.28, 0.48, 0.70, 0.84, 0.90, 0.92,
  0.90, 0.88, 0.88, 0.90, 0.93, 0.95,
  0.96, 0.94, 0.88, 0.72, 0.48, 0.26,
] as const;

function makeProfile(weekdayDelta: number, weekendDelta: number, eventDelta: number): LaneUsualOccupancy {
  return {
    weekday: buildHourlyCurve(WEEKDAY_CORE, weekdayDelta),
    weekend: buildHourlyCurve(WEEKEND_CORE, weekendDelta),
    event: buildHourlyCurve(EVENT_CORE, eventDelta),
  };
}

function makeLane(input: {
  id: string;
  name: string;
  address: string;
  center: LatLng;
  orientation: 'ns' | 'ew';
  capacity: number;
  profile: LaneUsualOccupancy;
  notes: string;
  category?: ZoneCategory;
  walkDistanceMeters?: number;
  fee?: string;
  feeNote?: string;
  facilityType?: string;
  dropOffPoint?: [number, number];
}): LaneDefinition {
  return {
    id: input.id,
    name: input.name,
    area: 'Sitabuldi',
    address: input.address,
    facilityType: input.facilityType ?? 'On-street lane (SIMULATED)',
    center: input.center,
    geometry: makeCurbStrip(input.center, input.orientation),
    openFrom: '07:00',
    openTo: '23:00',
    feeNote: input.feeNote ?? 'SIMULATED · Check street signboard',
    verifiedAt: '2026-12-25',
    isDemo: true,
    category: input.category ?? 'free_lane',
    walkDistanceMeters: input.walkDistanceMeters,
    fee: input.fee ?? 'Free',
    dropOffPoint: input.dropOffPoint,
    laneCapacity: input.capacity,
    usualOccupancy: input.profile,
    notes: input.notes,
    capacity: [
      { group: 'TWO_WHEELER', spaces: input.capacity, classes: ['TWO_WHEELER'] },
      { group: 'FOUR_WHEELER', spaces: input.capacity, classes: ['HATCHBACK', 'SEDAN', 'SUV'] },
    ],
  };
}

/**
 * 8 simulated parking lanes in one busy Nagpur commercial area (Sitabuldi).
 * Each lane has id, name, coordinates, capacity, and hourly usual occupancy [0..1]
 * for weekday, weekend, and event day.
 */
export const SITABULDI_LANES: ReadonlyArray<LaneDefinition> = [
  makeLane({
    id: '11111111-1111-4111-8111-000000000101',
    name: 'Variety Square – Abhyankar Rd Lane',
    address: 'Variety Square to Abhyankar Road, Sitabuldi, Nagpur',
    center: { lat: 21.1436, lng: 79.0812 },
    orientation: 'ew',
    capacity: 20,
    profile: makeProfile(0.04, 0.05, 0.03),
    notes: 'High-turnover retail curb near Variety Square junction (SIMULATED).',
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000102',
    name: 'Temple Bazar Rd – Sitabuldi Market',
    address: 'Temple Bazar Road, Sitabuldi Market, Nagpur',
    center: { lat: 21.1449, lng: 79.0817 },
    orientation: 'ns',
    capacity: 24,
    profile: makeProfile(0.06, 0.07, 0.04),
    notes: 'Busy market frontage lane with strong midday and evening demand (SIMULATED).',
    walkDistanceMeters: 180,
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000103',
    name: 'Sitabuldi Main Rd – Fortune Bay',
    address: 'Sitabuldi Main Road near Fortune Mall, Nagpur',
    center: { lat: 21.1419, lng: 79.0823 },
    orientation: 'ns',
    capacity: 28,
    profile: makeProfile(0.00, 0.04, 0.02),
    notes: 'Larger capacity commercial bay off Main Road (SIMULATED).',
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000104',
    name: 'Maharajbagh Rd – YMCA Curb',
    address: 'Maharajbagh Road near YMCA, Sitabuldi, Nagpur',
    center: { lat: 21.1441, lng: 79.0797 },
    orientation: 'ns',
    capacity: 18,
    profile: makeProfile(-0.08, -0.06, -0.04),
    notes: 'Slightly quieter west-edge curb lane often usable as overflow (SIMULATED).',
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000105',
    name: 'Zero Mile – Freedom Park Curb',
    address: 'Zero Mile Square, Sitabuldi North, Nagpur',
    center: { lat: 21.1476, lng: 79.0816 },
    orientation: 'ew',
    capacity: 22,
    profile: makeProfile(-0.04, -0.02, 0.04),
    notes: 'North Sitabuldi metro-adjacent curb; surges sharply on event days (SIMULATED).',
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000106',
    name: 'Tekdi Rd – Ganesh Mandir Lane',
    address: 'Tekdi Road near Ganesh Mandir, Sitabuldi, Nagpur',
    center: { lat: 21.1494, lng: 79.0869 },
    orientation: 'ew',
    capacity: 16,
    profile: makeProfile(0.02, 0.06, 0.05),
    notes: 'Narrower lane with heavy temple and commuter peaks (SIMULATED).',
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000107',
    name: 'Station Rd – West Approach Lane',
    address: 'Railway Station Road West, Sitabuldi, Nagpur',
    center: { lat: 21.1516, lng: 79.0874 },
    orientation: 'ns',
    capacity: 30,
    profile: makeProfile(0.03, 0.01, 0.03),
    notes: 'High-capacity commuter lane near station entrance (SIMULATED).',
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000108',
    name: 'Jhansi Rani Sq – Munje Marg Lane',
    address: 'Munje Marg near Jhansi Rani Square, Sitabuldi, Nagpur',
    center: { lat: 21.1434, lng: 79.0852 },
    orientation: 'ew',
    capacity: 20,
    profile: makeProfile(-0.05, -0.03, 0.00),
    notes: 'East-side Sitabuldi pocket with moderate turnover (SIMULATED).',
    walkDistanceMeters: 400,
    dropOffPoint: [79.0818, 21.1449],
  }),
];

/**
 * Accessible / low-walk demo bays near Sitabuldi Market used when Elderly / Low-Walk Mode is ON.
 */
export const LOW_WALK_DEMO_ZONES: ReadonlyArray<LaneDefinition> = [
  makeLane({
    id: '11111111-1111-4111-8111-000000000201',
    name: 'Sitabuldi Market Priority Bay',
    address: 'Sitabuldi Market Main Gate Accessible Bay, Nagpur',
    center: { lat: 21.1451, lng: 79.0820 },
    orientation: 'ew',
    capacity: 8,
    profile: makeProfile(-0.35, -0.30, -0.25),
    notes: 'Priority accessible bay within 30m of Sitabuldi Market gate (SIMULATED).',
    category: 'destination_parking',
    walkDistanceMeters: 30,
    fee: 'Free',
    feeNote: 'Free · Priority Accessible Bay',
    facilityType: 'Destination priority bay (SIMULATED)',
    dropOffPoint: [79.0818, 21.1449],
  }),
  makeLane({
    id: '11111111-1111-4111-8111-000000000202',
    name: 'Sadar / Sitabuldi Pay & Park Ground',
    address: 'Sitabuldi – Sadar Link Paid Parking Ground, Nagpur',
    center: { lat: 21.1455, lng: 79.0822 },
    orientation: 'ns',
    capacity: 40,
    profile: makeProfile(-0.30, -0.25, -0.20),
    notes: 'Paid off-street parking lot within 75m walk of Sitabuldi Market (SIMULATED).',
    category: 'pay_and_park',
    walkDistanceMeters: 75,
    fee: '₹20',
    feeNote: '₹20 flat · Pay & Park Ground',
    facilityType: 'Pay & Park ground (SIMULATED)',
    dropOffPoint: [79.0818, 21.1449],
  }),
];

export function getLaneUsualOccupancy(
  lane: LaneDefinition,
  dayType: DayType,
  hour: number,
): number {
  const clampedHour = ((Math.floor(hour) % 24) + 24) % 24;
  return lane.usualOccupancy[dayType][clampedHour] ?? 0.5;
}
