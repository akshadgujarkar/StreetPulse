import type { LatLng } from '@/lib/zones/types';

export interface NagpurPreset {
  id: string;
  label: string;
  coords: LatLng;
}

export const NAGPUR_PRESETS: ReadonlyArray<NagpurPreset> = [
  { id: 'central-sitabuldi', label: 'Central Sitabuldi', coords: { lat: 21.1462, lng: 79.0846 } },
  { id: 'variety', label: 'Variety Square', coords: { lat: 21.1436, lng: 79.0814 } },
  { id: 'sitabuldi-market', label: 'Sitabuldi Market', coords: { lat: 21.1449, lng: 79.0817 } },
  { id: 'zero-mile', label: 'Zero Mile', coords: { lat: 21.1476, lng: 79.0816 } },
  { id: 'tekdi', label: 'Tekdi Road', coords: { lat: 21.1494, lng: 79.0869 } },
  { id: 'jhansi-rani', label: 'Jhansi Rani Sq', coords: { lat: 21.1434, lng: 79.0852 } },
  { id: 'station-west', label: 'Station West', coords: { lat: 21.1516, lng: 79.0874 } },
];
