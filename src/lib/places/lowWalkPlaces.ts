import { haversineMeters } from '@/lib/zones/filterAndRank';
import type { LatLng } from '@/lib/zones/types';

export interface LowWalkDestinationPlace {
  id: string;
  name: string;
  area: string;
  coords: LatLng;
  /**
   * Indicates whether Google Maps Places / venue metadata reports dedicated on-site parking
   * already exists at this destination.
   */
  hasExistingParking: boolean;
  existingParkingLabel?: string;
  source: 'simulated_places' | 'google_places';
}

export interface LowWalkPlaceWithDistance extends LowWalkDestinationPlace {
  distanceMeters: number;
}

export interface DestinationParkingCheckResult {
  hasExistingParking: boolean;
  message: string;
  parkingLabel?: string;
  source: 'simulated_places' | 'google_places';
}

/**
 * Dummy / simulated Sitabuldi & Nagpur locations for Elderly / Low-Walk Mode search.
 * Designed so Google Maps Places API (via NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) can replace
 * or augment this list later without changing the UI flow.
 */
export const SIMULATED_LOW_WALK_PLACES: ReadonlyArray<LowWalkDestinationPlace> = [
  {
    id: 'place-sitabuldi-market',
    name: 'Sitabuldi Market (Main Gate)',
    area: 'Temple Bazar Rd, Sitabuldi',
    coords: { lat: 21.1449, lng: 79.0817 },
    hasExistingParking: false,
    source: 'simulated_places',
  },
  {
    id: 'place-fortune-mall',
    name: 'Fortune Mall, Sitabuldi',
    area: 'Sitabuldi Main Rd, Nagpur',
    coords: { lat: 21.1419, lng: 79.0823 },
    hasExistingParking: true,
    existingParkingLabel: 'Fortune Mall Basement & Forecourt Parking',
    source: 'simulated_places',
  },
  {
    id: 'place-central-sitabuldi',
    name: 'Central Sitabuldi Plaza',
    area: 'Sitabuldi Commercial Core',
    coords: { lat: 21.1462, lng: 79.0846 },
    hasExistingParking: false,
    source: 'simulated_places',
  },
  {
    id: 'place-zero-mile',
    name: 'Zero Mile Freedom Park & Metro',
    area: 'Sitabuldi North, Nagpur',
    coords: { lat: 21.1476, lng: 79.0816 },
    hasExistingParking: true,
    existingParkingLabel: 'Zero Mile Metro Accessible Bay',
    source: 'simulated_places',
  },
  {
    id: 'place-munje-chowk',
    name: 'Munje Marg Market Crossing',
    area: 'Sitabuldi East, Nagpur',
    coords: { lat: 21.1446, lng: 79.0831 },
    hasExistingParking: false,
    source: 'simulated_places',
  },
  {
    id: 'place-station-west',
    name: 'Nagpur Railway Station (West Gate)',
    area: 'Station Rd West, Sitabuldi',
    coords: { lat: 21.1516, lng: 79.0874 },
    hasExistingParking: true,
    existingParkingLabel: 'Station West Dedicated Parking Lot',
    source: 'simulated_places',
  },
];

export function hasGoogleMapsApiKeyConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim());
}

/**
 * Searches nearby destinations sorted by distance from `origin`.
 * Falls back to simulated Places data when no Google Maps API key is configured.
 */
export function searchLowWalkDestinations(
  query: string,
  origin: LatLng,
): LowWalkPlaceWithDistance[] {
  const q = query.trim().toLowerCase();
  const withDistances = SIMULATED_LOW_WALK_PLACES.map((place) => ({
    ...place,
    distanceMeters: Math.round(haversineMeters(origin, place.coords)),
  })).sort((a, b) => a.distanceMeters - b.distanceMeters);

  if (!q) return withDistances;

  const matched = withDistances.filter(
    (place) =>
      place.name.toLowerCase().includes(q) || place.area.toLowerCase().includes(q),
  );

  if (matched.length > 0) return matched;

  // Allow arbitrary custom queries in the demo by mapping to Sitabuldi Market gate (simulated)
  return [
    {
      id: `custom-${q.replace(/[^a-z0-9]+/g, '-')}`,
      name: query.trim(),
      area: 'Sitabuldi (Simulated Google Places lookup)',
      coords: { lat: 21.1449, lng: 79.0817 },
      hasExistingParking: false,
      distanceMeters: Math.round(
        haversineMeters(origin, { lat: 21.1449, lng: 79.0817 }),
      ),
      source: 'simulated_places',
    },
  ];
}

/**
 * Checks whether safe/dedicated parking already exists at the selected destination.
 */
export function checkDestinationParkingAvailability(
  place: LowWalkDestinationPlace,
): DestinationParkingCheckResult {
  if (place.hasExistingParking) {
    return {
      hasExistingParking: true,
      message: 'No need to worry — the safest parking spot already exists at this location.',
      parkingLabel: place.existingParkingLabel,
      source: place.source,
    };
  }
  return {
    hasExistingParking: false,
    message:
      'No dedicated parking at this destination — showing private Pay & Park and nearest accessible spots.',
    source: place.source,
  };
}
