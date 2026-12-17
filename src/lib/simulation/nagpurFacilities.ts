import type { LatLng, ZoneDto } from '@/lib/zones/types';

export interface SimulatedFacility extends ZoneDto {
  area: string;
  address: string;
  facilityType: string;
  center: LatLng;
  verificationStatus: string;
  sourceNote: string;
  capacityEstimated: string;
  notes: string;
}

export interface NagpurPreset {
  id: string;
  label: string;
  coords: LatLng;
}

export const NAGPUR_PRESETS: ReadonlyArray<NagpurPreset> = [
  { id: 'sitabuldi', label: 'Sitabuldi (Zero Mile)', coords: { lat: 21.1458, lng: 79.0882 } },
  { id: 'variety', label: 'Sitabuldi Market', coords: { lat: 21.1436, lng: 79.0814 } },
  { id: 'station', label: 'Railway Station', coords: { lat: 21.1520, lng: 79.0875 } },
  { id: 'sadar', label: 'Sadar (LIC Chowk)', coords: { lat: 21.1569, lng: 79.0809 } },
  { id: 'civil-lines', label: 'Civil Lines', coords: { lat: 21.1549, lng: 79.0733 } },
  { id: 'dharampeth', label: 'Dharampeth (Law College)', coords: { lat: 21.1466, lng: 79.0608 } },
];

export const NAGPUR_EXCEL_FACILITIES: ReadonlyArray<SimulatedFacility> = [
  {
    "id": "7ffecff2-7a7a-4fba-9ba8-697cc8b6a8f6",
    "name": "Automatic Multilevel Car & Bike Parking",
    "area": "Sitabuldi",
    "address": "43VM+Q48, Sitabuldi, Nagpur, Maharashtra 440012, India",
    "facilityType": "Automated multilevel parking",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.082588,
            21.144233
          ],
          [
            79.083068,
            21.144233
          ],
          [
            79.083068,
            21.144593
          ],
          [
            79.082588,
            21.144593
          ],
          [
            79.082588,
            21.144233
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.144413,
      "lng": 79.082828
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": "Demo simulation: Reported free at opening in May 2025",
    "verifiedAt": "2025-05-21",
    "isDemo": true,
    "verificationStatus": "Needs revalidation",
    "sourceNote": "Google Maps local listing; The Live Nagpur report",
    "capacityEstimated": "NO",
    "notes": "Published capacity: 240 two-wheelers and 22 four-wheelers. Do not treat as live available capacity.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 240,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 22,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "0c3ac92a-d1cb-434e-873c-cf09ebd1d8fb",
    "name": "YMCA Parking",
    "area": "Sitabuldi",
    "address": "43VH+JVP, Maharajbagh Road, YMCA, Sitabuldi, Nagpur, Maharashtra 440001, India",
    "facilityType": "Off-street parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.079463,
            21.143908
          ],
          [
            79.079943,
            21.143908
          ],
          [
            79.079943,
            21.144268
          ],
          [
            79.079463,
            21.144268
          ],
          [
            79.079463,
            21.143908
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.144088,
      "lng": 79.079703
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Capacity, vehicle restrictions and fee not reliably published. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 20,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 8,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "21c88969-83d0-4096-88dc-0e2883e801f6",
    "name": "Fortune Mall Parking Place",
    "area": "Sitabuldi",
    "address": "43RJ+HR5, Sitabuldi, Nagpur, Maharashtra 440012, India",
    "facilityType": "Mall basement / parking garage",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.081869,
            21.141208
          ],
          [
            79.082349,
            21.141208
          ],
          [
            79.082349,
            21.141568
          ],
          [
            79.081869,
            21.141568
          ],
          [
            79.081869,
            21.141208
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.141388,
      "lng": 79.082109
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": "Demo simulation: Paid (listing description; confirm on arrival)",
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Listing and reviews mention basement parking; condition and access should be checked. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 30,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 20,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "41f48620-b8be-48d3-906b-7353161aa1eb",
    "name": "Railway Station Main Parking",
    "area": "Sitabuldi",
    "address": "532Q+W39, Sitabuldi, Nagpur, Maharashtra 440001, India",
    "facilityType": "Railway station parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.087494,
            21.152107
          ],
          [
            79.087974,
            21.152107
          ],
          [
            79.087974,
            21.152467
          ],
          [
            79.087494,
            21.152467
          ],
          [
            79.087494,
            21.152107
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.152287,
      "lng": 79.087734
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": "Demo simulation: Paid (listing description)",
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Listed as motorcycle parking and 24-hour; verify exact entry, rates and car access. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 80,
        "classes": [
          "TWO_WHEELER"
        ]
      }
    ]
  },
  {
    "id": "0b36130e-bb67-4d29-a29f-6f0490325947",
    "name": "Paid Parking Space",
    "area": "Sitabuldi",
    "address": "43VJ+XMR, Temple Bazar Road, behind Neema Complex, Sitabuldi, Nagpur, Maharashtra 440012, India",
    "facilityType": "Open-air parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.081401,
            21.144808
          ],
          [
            79.081881,
            21.144808
          ],
          [
            79.081881,
            21.145168
          ],
          [
            79.081401,
            21.145168
          ],
          [
            79.081401,
            21.144808
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.144988,
      "lng": 79.081641
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": "Demo simulation: Paid",
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Listing describes a ground-level open-air lot; capacity and vehicle types unknown. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 20,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 10,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "b3c7c0b2-a249-4fd6-b7ed-a5d2bf451d05",
    "name": "Parking Zone",
    "area": "Sitabuldi",
    "address": "532Q+X4W, Sitabuldi, Nagpur, Maharashtra 440001, India",
    "facilityType": "Public parking space",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.087588,
            21.152307
          ],
          [
            79.088068,
            21.152307
          ],
          [
            79.088068,
            21.152667
          ],
          [
            79.087588,
            21.152667
          ],
          [
            79.087588,
            21.152307
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.152487,
      "lng": 79.087828
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Generic map listing; confirm exact entrance and whether currently operational. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 40,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 10,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "b41d86ad-77d9-4504-b877-91ae6812574e",
    "name": "Ganesh Mandir Parking",
    "area": "Sitabuldi",
    "address": "43XP+VWH, Railway Station Road, Sitabuldi, Nagpur, Maharashtra 440001, India",
    "facilityType": "Parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.087119,
            21.149508
          ],
          [
            79.087599,
            21.149508
          ],
          [
            79.087599,
            21.149868
          ],
          [
            79.087119,
            21.149868
          ],
          [
            79.087119,
            21.149508
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.149688,
      "lng": 79.087359
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Listing near Tekdi Ganesh Mandir; capacity, fees and public access unknown. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 15,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 5,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "d5b10f56-1fce-4138-a0d5-530b51c4cdac",
    "name": "Yash Car & Bike Parking Service",
    "area": "Sitabuldi",
    "address": "43VJ+34H, Variety Square, Sitabuldi, Nagpur, Maharashtra 440012, India",
    "facilityType": "Parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.080119,
            21.142508
          ],
          [
            79.080599,
            21.142508
          ],
          [
            79.080599,
            21.142868
          ],
          [
            79.080119,
            21.142868
          ],
          [
            79.080119,
            21.142508
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.142688,
      "lng": 79.080359
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Map category primarily indicates motorcycle parking; verify whether cars are accepted. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 25,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 5,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "0454eb5a-e5c5-4a8c-a005-0dfefd75fa1f",
    "name": "Liberty Talkies Parking",
    "area": "Sadar",
    "address": "534J+X2Q, Sadar Road, Liberty Chowk, Sadar, Nagpur, Maharashtra 440001, India",
    "facilityType": "Parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.079869,
            21.157282
          ],
          [
            79.080349,
            21.157282
          ],
          [
            79.080349,
            21.157642
          ],
          [
            79.079869,
            21.157642
          ],
          [
            79.079869,
            21.157282
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.157462,
      "lng": 79.080109
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Small local lot listing; capacity and pricing not published. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 15,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 8,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "a31fa6be-29a3-4174-8ab5-a5ec27edcd8e",
    "name": "L.I.C Parking",
    "area": "Sadar",
    "address": "534J+GPM, Sardar Vallabhbhai Patel Marg, LIC Chowk, Kingsway, Sadar, Nagpur, Maharashtra 440001, India",
    "facilityType": "Parking area",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.081557,
            21.156157
          ],
          [
            79.082037,
            21.156157
          ],
          [
            79.082037,
            21.156517
          ],
          [
            79.081557,
            21.156517
          ],
          [
            79.081557,
            21.156157
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.156337,
      "lng": 79.081797
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local listing",
    "capacityEstimated": "YES",
    "notes": "Map-listed parking spot; no verified capacity or fee information. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 15,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 8,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "5f354d20-bc54-4e77-b892-d4a6f94a17bc",
    "name": "Himalaya Crown Parking Lot",
    "area": "Dharampeth (Law College Square / Gokulpeth)",
    "address": "43W6+M32, Amravati Road, opposite Law College, Tilak Nagar, Gokulpeth, Nagpur, Maharashtra 440010, India",
    "facilityType": "Parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.059901,
            21.146458
          ],
          [
            79.060381,
            21.146458
          ],
          [
            79.060381,
            21.146818
          ],
          [
            79.059901,
            21.146818
          ],
          [
            79.059901,
            21.146458
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.146638,
      "lng": 79.060141
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local business listing",
    "capacityEstimated": "YES",
    "notes": "Listed near Law College Square / Amravati Road. Capacity, vehicle types and fees not published. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 20,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 10,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "17cc0662-9335-4624-b196-aaf87151daf4",
    "name": "Jagat Plaza Parking Lot",
    "area": "Dharampeth (Law College Square / Gokulpeth)",
    "address": "43W6+MF9, Amravati Road, Law College Square, Tilak Nagar, Gokulpeth, Nagpur, Maharashtra 440010, India",
    "facilityType": "Parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.060994,
            21.146483
          ],
          [
            79.061474,
            21.146483
          ],
          [
            79.061474,
            21.146843
          ],
          [
            79.060994,
            21.146843
          ],
          [
            79.060994,
            21.146483
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.146663,
      "lng": 79.061234
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local business listing",
    "capacityEstimated": "YES",
    "notes": "Listed beside/near Jagat Plaza and Bharat petrol pump area. Capacity, vehicle types and fees not published. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 20,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 10,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "b41dce2b-aaed-43f7-89fa-7f793584c500",
    "name": "Kasturchand Park Metro Station Car Parking",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "Near Kasturchand Park Metro Station, Kingsway Road, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Metro station public parking",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.08126,
            21.15469
          ],
          [
            79.08174,
            21.15469
          ],
          [
            79.08174,
            21.15505
          ],
          [
            79.08126,
            21.15505
          ],
          [
            79.08126,
            21.15469
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.15487,
      "lng": 79.0815
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local business listing",
    "capacityEstimated": "YES",
    "notes": "Nearby alternative for the Sadar/Civil Lines edge, not within Sadar proper. Event-day crowding may affect access. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 30,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 40,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "96b795b7-234d-40c6-abb4-82cdcc2f5ba9",
    "name": "Parking Plaza – Collector Office Compound",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "533F+X8M, Collector Office Compound, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Public parking space",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.073057,
            21.154782
          ],
          [
            79.073537,
            21.154782
          ],
          [
            79.073537,
            21.155142
          ],
          [
            79.073057,
            21.155142
          ],
          [
            79.073057,
            21.154782
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.154962,
      "lng": 79.073297
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local business listing",
    "capacityEstimated": "YES",
    "notes": "Nearby Civil Lines alternative for users heading to the Sadar area; not Sadar proper. Capacity and fees unknown. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 15,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 20,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "761a8ea7-c241-4363-abb8-5e431a1a8a43",
    "name": "Samaj Kalyan Office Road Parking",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "206/5, Samaj Kalyan Office Road, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Free parking lot (map listing)",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.07116,
            21.15542
          ],
          [
            79.07164,
            21.15542
          ],
          [
            79.07164,
            21.15578
          ],
          [
            79.07116,
            21.15578
          ],
          [
            79.07116,
            21.15542
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.1556,
      "lng": 79.0714
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": "Demo simulation: Listed as free; reconfirm on site",
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local business listing",
    "capacityEstimated": "YES",
    "notes": "Nearby Civil Lines alternative, not Sadar proper. Map listing describes it as free; do not assume unrestricted access. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 15,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 25,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "e4e9626f-ea5e-4154-baa0-e94dee730d30",
    "name": "Nagpur Gramin Tahsil Office Parking",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "5327+69W, Unnamed Road, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Public parking space",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.063213,
            21.150432
          ],
          [
            79.063693,
            21.150432
          ],
          [
            79.063693,
            21.150792
          ],
          [
            79.063213,
            21.150792
          ],
          [
            79.063213,
            21.150432
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.150612,
      "lng": 79.063453
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps local business listing",
    "capacityEstimated": "YES",
    "notes": "Nearby Civil Lines alternative for Sadar visits; not Sadar proper. Capacity, fees and operating hours unknown. ROUGH ESTIMATE ONLY: not a verified/official capacity; confirm on site before operational use.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 20,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 30,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "6167cc72-864a-4a6d-b2de-8260d887b27e",
    "name": "BSNL Parking Space",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "43XH+WJC, Temple Road, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Motorcycle parking area",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.078776,
            21.149633
          ],
          [
            79.079256,
            21.149633
          ],
          [
            79.079256,
            21.149993
          ],
          [
            79.078776,
            21.149993
          ],
          [
            79.078776,
            21.149633
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.149813,
      "lng": 79.079016
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps business listing; 0 reviews surfaced",
    "capacityEstimated": "YES",
    "notes": "Motorcycle-only category. Rough estimate based on office-compound parking; public access must be checked.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 30,
        "classes": [
          "TWO_WHEELER"
        ]
      }
    ]
  },
  {
    "id": "5a4e7137-d715-4133-b665-17fee76a02a6",
    "name": "Public Parking 3",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "5359+65G, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Public parking space",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.067713,
            21.157882
          ],
          [
            79.068193,
            21.157882
          ],
          [
            79.068193,
            21.158242
          ],
          [
            79.067713,
            21.158242
          ],
          [
            79.067713,
            21.157882
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.158062,
      "lng": 79.067953
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps business listing; no reviews surfaced",
    "capacityEstimated": "YES",
    "notes": "Rough estimate based on generic small public-lot listing; no capacity evidence.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 25,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 10,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "afc3b3a4-ab57-44b9-9c31-46c81d83317e",
    "name": "Public Parking 1 – Ravi Bhawan",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "Minister Bunglow Nagpur Kutir 13, Ravi Bhawan, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Public parking space",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.06776,
            21.15642
          ],
          [
            79.06824,
            21.15642
          ],
          [
            79.06824,
            21.15678
          ],
          [
            79.06776,
            21.15678
          ],
          [
            79.06776,
            21.15642
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.1566,
      "lng": 79.068
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps business listing; 1 review surfaced",
    "capacityEstimated": "YES",
    "notes": "Rough estimate only; public access and usable parking area need confirmation.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 20,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 10,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  },
  {
    "id": "d12538d6-0fba-48f3-8adc-826632b464c7",
    "name": "Parking Lot – Priyadarshini Colony",
    "area": "Civil Lines (Sadar vicinity)",
    "address": "43X7+QMV, Priyadarshini Colony, Civil Lines, Nagpur, Maharashtra 440001, India",
    "facilityType": "Off-street parking lot",
    "geometry": {
      "type": "Polygon",
      "coordinates": [
        [
          [
            79.063932,
            21.149307
          ],
          [
            79.064412,
            21.149307
          ],
          [
            79.064412,
            21.149667
          ],
          [
            79.063932,
            21.149667
          ],
          [
            79.063932,
            21.149307
          ]
        ]
      ]
    },
    "center": {
      "lat": 21.149487,
      "lng": 79.064172
    },
    "openFrom": null,
    "openTo": null,
    "feeNote": null,
    "verifiedAt": "2026-12-16",
    "isDemo": true,
    "verificationStatus": "Unverified",
    "sourceNote": "Google Maps business listing; 2 reviews surfaced; one mentions ample parking",
    "capacityEstimated": "YES",
    "notes": "Rough estimate; review sentiment suggests space but does not establish actual bay count.",
    "capacity": [
      {
        "group": "TWO_WHEELER",
        "spaces": 10,
        "classes": [
          "TWO_WHEELER"
        ]
      },
      {
        "group": "FOUR_WHEELER",
        "spaces": 15,
        "classes": [
          "HATCHBACK",
          "SEDAN",
          "SUV"
        ]
      }
    ]
  }
];
