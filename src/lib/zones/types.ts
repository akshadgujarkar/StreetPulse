import type { State } from '@/lib/availability/estimator';

export type VehicleClass = 'TWO_WHEELER' | 'HATCHBACK' | 'SEDAN' | 'SUV';
export type VehicleGroup = 'TWO_WHEELER' | 'FOUR_WHEELER';

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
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
}

export interface AvailabilityItemDto {
  zoneId: string;
  group: VehicleGroup;
  p: number;
  state: State;
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  latestReportAgeSeconds: number | null;
  headingThere: number;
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
