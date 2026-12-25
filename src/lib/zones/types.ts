export type VehicleClass = 'TWO_WHEELER' | 'HATCHBACK' | 'SEDAN' | 'SUV';
export type VehicleGroup = 'TWO_WHEELER' | 'FOUR_WHEELER';
export type DayType = 'weekday' | 'weekend' | 'event';
export type AppEventKind = 'PARKED' | 'LEFT' | 'PASSED_WITHOUT_PARKING';
export type ParkingState = 'LIKELY' | 'UNCERTAIN' | 'UNLIKELY';
export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type ZoneCategory = 'free_lane' | 'destination_parking' | 'pay_and_park';

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface LaneUsualOccupancy {
  weekday: readonly number[]; // 24 hourly occupancy ratios [0..1]
  weekend: readonly number[]; // 24 hourly occupancy ratios [0..1]
  event: readonly number[];   // 24 hourly occupancy ratios [0..1]
}

export interface ZoneCapacityDto {
  group: VehicleGroup;
  spaces: number;
  classes: VehicleClass[];
}

export interface ZoneDto {
  id: string;
  name: string;
  geometry: GeoJsonPolygon;
  openFrom: string | null;
  openTo: string | null;
  feeNote: string | null;
  verifiedAt: string | null;
  isDemo: boolean;
  capacity: ZoneCapacityDto[];
  category?: ZoneCategory;
  walkDistanceMeters?: number;
  fee?: string;
  dropOffPoint?: [number, number];
}

export interface LaneDefinition extends ZoneDto {
  area: string;
  address: string;
  facilityType: string;
  center: LatLng;
  laneCapacity: number;
  usualOccupancy: LaneUsualOccupancy;
  notes: string;
}

export interface AvailabilityItemDto {
  zoneId: string;
  group: VehicleGroup;
  p: number;
  chanceOfParking: number;
  estimatedFreeSpaces: number;
  estimatedOccupancy: number;
  usualOccupancy: number;
  state: ParkingState;
  confidence: ConfidenceLevel;
  lastUpdatedMs: number | null;
  latestReportAgeSeconds: number | null;
  headingThere: number;
  eventCount: number;
  isSimulated: boolean;
}

export interface AvailabilityResponseDto {
  generatedAt: string;
  items: AvailabilityItemDto[];
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RankedZone {
  zone: ZoneDto;
  group: VehicleGroup;
  spaces: number;
  center: LatLng;
  isOpen: boolean;
  availability: AvailabilityItemDto | null;
  driveMetres: number;
  walkMetres: number;
  costSeconds: number;
}

export const VEHICLE_OPTIONS: ReadonlyArray<{
  value: VehicleClass;
  label: string;
  shortLabel: string;
  group: VehicleGroup;
}> = [
  { value: 'TWO_WHEELER', label: 'Two-wheeler', shortLabel: '2-Wheeler', group: 'TWO_WHEELER' },
  { value: 'HATCHBACK', label: 'Hatchback', shortLabel: 'Hatchback', group: 'FOUR_WHEELER' },
  { value: 'SEDAN', label: 'Sedan', shortLabel: 'Sedan', group: 'FOUR_WHEELER' },
  { value: 'SUV', label: 'SUV', shortLabel: 'SUV', group: 'FOUR_WHEELER' },
];

export function vehicleClassToGroup(vehicle: VehicleClass): VehicleGroup {
  return vehicle === 'TWO_WHEELER' ? 'TWO_WHEELER' : 'FOUR_WHEELER';
}

export function isValidPolygonGeometry(geometry: GeoJsonPolygon | null | undefined): boolean {
  if (!geometry || geometry.type !== 'Polygon' || !Array.isArray(geometry.coordinates[0])) {
    return false;
  }
  const ring = geometry.coordinates[0];
  if (ring.length < 4) return false;
  const first = ring[0];
  const last = ring[ring.length - 1];
  return first[0] === last[0] && first[1] === last[1];
}
