import type { LatLng } from '@/lib/zones/types';
import { NAGPUR_EXCEL_FACILITIES, type SimulatedFacility } from './nagpurFacilities';

function makeCurbStrip(center: LatLng, orientation: 'ns' | 'ew' | 'diag'): {
  type: 'Polygon';
  coordinates: number[][][];
} {
  const { lat, lng } = center;
  if (orientation === 'ew') {
    const dLat = 0.00009;
    const dLng = 0.00055; // ~114 m span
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
  const dLat = 0.00048; // ~106 m span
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

/**
 * 5 Dharampeth roadside parking stretches from Parking_slots.xlsx (Parking_Lanes_Additional).
 * Kept <= 150 m per segment and marked isDemo: true until on-site verification.
 */
export const NAGPUR_EXCEL_LANES: ReadonlyArray<SimulatedFacility> = [
  {
    id: 'c244826b-e22e-4e86-90ab-df1be9272697',
    name: 'Shankar Nagar Sq – Laxmi Bhuvan Chowk (Roadside)',
    area: 'Dharampeth / Shankar Nagar',
    address: 'Shankar Nagar Square to Laxmi Bhuvan Chowk, Nagpur',
    facilityType: 'On-street lane (both sides)',
    center: { lat: 21.13735, lng: 79.06055 },
    geometry: makeCurbStrip({ lat: 21.13735, lng: 79.06055 }, 'ns'),
    openFrom: '08:00',
    openTo: '22:00',
    feeNote: 'Demo simulation: Check street signboard',
    verifiedAt: '2024-10-08',
    isDemo: true,
    verificationStatus: 'Needs revalidation',
    sourceNote: 'Nagpur Traffic Police arrangement reported October 2024',
    capacityEstimated: 'YES',
    notes: 'Published 2024 on-street arrangement: parallel two-wheeler parking on both sides.',
    capacity: [{ group: 'TWO_WHEELER', spaces: 40, classes: ['TWO_WHEELER'] }],
  },
  {
    id: 'acdc81a9-e78a-4437-a53c-af74e0fceff9',
    name: 'Law College Sq – Coffee House Sq (Roadside)',
    area: 'Dharampeth',
    address: 'West High Court Road, Dharampeth, Nagpur',
    facilityType: 'On-street lane (both sides)',
    center: { lat: 21.1449, lng: 79.05925 },
    geometry: makeCurbStrip({ lat: 21.1449, lng: 79.05925 }, 'ns'),
    openFrom: '08:00',
    openTo: '22:00',
    feeNote: 'Demo simulation: Check street signboard',
    verifiedAt: '2019-03-08',
    isDemo: true,
    verificationStatus: 'Needs revalidation',
    sourceNote: 'Traffic police arrangement reported March 2019',
    capacityEstimated: 'YES',
    notes: 'Historical plan allowed two-wheelers on both sides. Verify current signage.',
    capacity: [{ group: 'TWO_WHEELER', spaces: 35, classes: ['TWO_WHEELER'] }],
  },
  {
    id: '6293f173-c790-4b67-8cc4-a8d86658df33',
    name: 'Coffee House Sq – Laxmi Bhavan Sq (2W side)',
    area: 'Dharampeth',
    address: 'West High Court Road, Dharampeth, Nagpur',
    facilityType: 'On-street lane (one side)',
    center: { lat: 21.14085, lng: 79.05855 },
    geometry: makeCurbStrip({ lat: 21.14085, lng: 79.05855 }, 'ns'),
    openFrom: '08:00',
    openTo: '22:00',
    feeNote: 'Demo simulation: Check street signboard',
    verifiedAt: '2019-03-08',
    isDemo: true,
    verificationStatus: 'Needs revalidation',
    sourceNote: 'Traffic police arrangement reported March 2019',
    capacityEstimated: 'YES',
    notes: '2019 arrangement: one side reserved for two-wheelers.',
    capacity: [{ group: 'TWO_WHEELER', spaces: 28, classes: ['TWO_WHEELER'] }],
  },
  {
    id: 'ba899d74-d722-484e-8b13-32f6271844a6',
    name: 'Coffee House Sq – Laxmi Bhavan Sq (4W side)',
    area: 'Dharampeth',
    address: 'West High Court Road, Dharampeth, Nagpur',
    facilityType: 'On-street lane (one side)',
    center: { lat: 21.14085, lng: 79.05895 },
    geometry: makeCurbStrip({ lat: 21.14085, lng: 79.05895 }, 'ns'),
    openFrom: '08:00',
    openTo: '22:00',
    feeNote: 'Demo simulation: Check street signboard',
    verifiedAt: '2019-03-08',
    isDemo: true,
    verificationStatus: 'Needs revalidation',
    sourceNote: 'Traffic police arrangement reported March 2019',
    capacityEstimated: 'YES',
    notes: '2019 arrangement: opposite side reserved for four-wheelers.',
    capacity: [{ group: 'FOUR_WHEELER', spaces: 12, classes: ['HATCHBACK', 'SEDAN', 'SUV'] }],
  },
  {
    id: '159306cf-6706-4f3c-8edb-09dbd85a3350',
    name: 'Laxmi Bhavan Sq – Ram Nagar Sq (Single side)',
    area: 'Dharampeth',
    address: 'Connecting road, Laxmi Bhavan to Ram Nagar, Nagpur',
    facilityType: 'On-street lane (single side)',
    center: { lat: 21.1394, lng: 79.0575 },
    geometry: makeCurbStrip({ lat: 21.1394, lng: 79.0575 }, 'ew'),
    openFrom: '08:00',
    openTo: '22:00',
    feeNote: 'Demo simulation: Check street signboard',
    verifiedAt: '2019-03-08',
    isDemo: true,
    verificationStatus: 'Needs revalidation',
    sourceNote: 'Traffic police arrangement reported March 2019',
    capacityEstimated: 'YES',
    notes: '2019 arrangement allowed single-lane parking; no corner parking.',
    capacity: [
      { group: 'TWO_WHEELER', spaces: 20, classes: ['TWO_WHEELER'] },
      { group: 'FOUR_WHEELER', spaces: 8, classes: ['HATCHBACK', 'SEDAN'] },
    ],
  },
];

/** Static Nagpur proxy areas used if the Excel source is absent or toggled to Proxy mode. */
export const NAGPUR_PROXY_ZONES: ReadonlyArray<SimulatedFacility> = [
  {
    id: 'proxy-zero-mile-01',
    name: 'Proxy Hub: Zero Mile Freedom Park Curb',
    area: 'Sitabuldi (Proxy)',
    address: 'Zero Mile Chowk, Nagpur',
    facilityType: 'Static proxy bay',
    center: { lat: 21.1492, lng: 79.0806 },
    geometry: makeCurbStrip({ lat: 21.1492, lng: 79.0806 }, 'ew'),
    openFrom: null,
    openTo: null,
    feeNote: 'Proxy simulation: Demo zone',
    verifiedAt: '2026-12-17',
    isDemo: true,
    verificationStatus: 'Static proxy simulation',
    sourceNote: 'Built-in Nagpur proxy area',
    capacityEstimated: 'YES',
    notes: 'Static proxy parking area generated when spreadsheet feed is offline.',
    capacity: [
      { group: 'TWO_WHEELER', spaces: 30, classes: ['TWO_WHEELER'] },
      { group: 'FOUR_WHEELER', spaces: 14, classes: ['HATCHBACK', 'SEDAN', 'SUV'] },
    ],
  },
  {
    id: 'proxy-ramdaspeth-02',
    name: 'Proxy Hub: Central Bazaar Road Strip',
    area: 'Ramdaspeth (Proxy)',
    address: 'Central Bazaar Road, Ramdaspeth, Nagpur',
    facilityType: 'Static proxy bay',
    center: { lat: 21.1355, lng: 79.0762 },
    geometry: makeCurbStrip({ lat: 21.1355, lng: 79.0762 }, 'ew'),
    openFrom: null,
    openTo: null,
    feeNote: 'Proxy simulation: Demo zone',
    verifiedAt: '2026-12-17',
    isDemo: true,
    verificationStatus: 'Static proxy simulation',
    sourceNote: 'Built-in Nagpur proxy area',
    capacityEstimated: 'YES',
    notes: 'Static proxy parking area generated when spreadsheet feed is offline.',
    capacity: [
      { group: 'TWO_WHEELER', spaces: 25, classes: ['TWO_WHEELER'] },
      { group: 'FOUR_WHEELER', spaces: 10, classes: ['HATCHBACK', 'SEDAN', 'SUV'] },
    ],
  },
];

export const ALL_NAGPUR_ZONES: ReadonlyArray<SimulatedFacility> = [
  ...NAGPUR_EXCEL_FACILITIES,
  ...NAGPUR_EXCEL_LANES,
];
