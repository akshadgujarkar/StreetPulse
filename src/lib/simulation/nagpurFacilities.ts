import type { LatLng } from '@/lib/zones/types';

export interface NagpurPreset {
  id: string;
  label: string;
  coords: LatLng;
}

export type LandmarkCategory = 'monument' | 'temple' | 'transit' | 'mall' | 'area' | 'park';

export interface NagpurLandmark {
  id: string;
  label: string;
  category: LandmarkCategory;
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

export const NAGPUR_LANDMARKS: ReadonlyArray<NagpurLandmark> = [
  { id: 'lm-zero-mile', label: 'Zero Mile Stone', category: 'monument', coords: { lat: 21.1496, lng: 79.0806 } },
  { id: 'lm-sitabuldi-fort', label: 'Sitabuldi Fort', category: 'monument', coords: { lat: 21.1467, lng: 79.0830 } },
  { id: 'lm-tekdi-mandir', label: 'Tekdi Ganesh Mandir', category: 'temple', coords: { lat: 21.1489, lng: 79.0870 } },
  { id: 'lm-nagpur-station', label: 'Nagpur Railway Station', category: 'transit', coords: { lat: 21.1518, lng: 79.0890 } },
  { id: 'lm-variety-sq', label: 'Variety Square', category: 'area', coords: { lat: 21.1431, lng: 79.0805 } },
  { id: 'lm-fortune-mall', label: 'Fortune Mall', category: 'mall', coords: { lat: 21.1415, lng: 79.0817 } },
  { id: 'lm-kasturchand', label: 'Kasturchand Park', category: 'park', coords: { lat: 21.1538, lng: 79.0819 } },
  { id: 'lm-empress-mall', label: 'Empress Mall', category: 'mall', coords: { lat: 21.1437, lng: 79.0928 } },
  { id: 'lm-raman-science', label: 'Raman Science Centre', category: 'monument', coords: { lat: 21.1449, lng: 79.0937 } },
  { id: 'lm-sadar', label: 'Sadar', category: 'area', coords: { lat: 21.1586, lng: 79.0764 } },
  { id: 'lm-civil-lines', label: 'Civil Lines', category: 'area', coords: { lat: 21.1544, lng: 79.0706 } },
  { id: 'lm-dharampeth', label: 'Dharampeth', category: 'area', coords: { lat: 21.1412, lng: 79.0616 } },
  { id: 'lm-deekshabhoomi', label: 'Deekshabhoomi', category: 'monument', coords: { lat: 21.1282, lng: 79.0669 } },
  { id: 'lm-futala-lake', label: 'Futala Lake', category: 'park', coords: { lat: 21.1525, lng: 79.0442 } },
  { id: 'lm-ambazari-lake', label: 'Ambazari Lake', category: 'park', coords: { lat: 21.1289, lng: 79.0449 } },
  { id: 'lm-seminary-hills', label: 'Seminary Hills', category: 'park', coords: { lat: 21.1636, lng: 79.0622 } },
];
