-- ParkPulse fictional demo zones for development ONLY.
-- NEVER load this file into production (AGENTS.md rule 7).
-- All 12 zones are marked is_demo = true, verified, <= 150 m long,
-- and placed near Nagpur center (21.1458, 79.0882) using GeoJSON [lng, lat] order.

begin;

insert into parking_zones (
  id, name, geom, legal_status, source_ref, verified_at, open_from, open_to, fee_note, is_demo
) values
  (
    '11111111-1111-4111-8111-000000000001',
    'Demo: Zero Mile North Curb',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0878,21.1456],[79.0886,21.1456],[79.0886,21.1458],[79.0878,21.1458],[79.0878,21.1456]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-01', '2026-12-01', null, null, 'Demo data: Free', true
  ),
  (
    '11111111-1111-4111-8111-000000000002',
    'Demo: Variety Square East',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0890,21.1449],[79.0892,21.1449],[79.0892,21.1457],[79.0890,21.1457],[79.0890,21.1449]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-02', '2026-12-01', '08:00', '22:00', 'Demo data: Rs 10/hr', true
  ),
  (
    '11111111-1111-4111-8111-000000000003',
    'Demo: Sitabuldi Lane A (West side)',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0865,21.1441],[79.0867,21.1441],[79.0867,21.1450],[79.0865,21.1450],[79.0865,21.1441]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-03', '2026-12-01', '09:00', '21:30', 'Demo data: Rs 10/hr', true
  ),
  (
    '11111111-1111-4111-8111-000000000004',
    'Demo: Sitabuldi Lane B (East side)',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0872,21.1441],[79.0874,21.1441],[79.0874,21.1450],[79.0872,21.1450],[79.0872,21.1441]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-04', '2026-12-01', '09:00', '21:30', 'Demo data: Rs 20/hr', true
  ),
  (
    '11111111-1111-4111-8111-000000000005',
    'Demo: Tekdi Road Bay',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0897,21.1460],[79.0906,21.1460],[79.0906,21.1462],[79.0897,21.1462],[79.0897,21.1460]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-05', '2026-12-01', null, null, 'Demo data: Free', true
  ),
  (
    '11111111-1111-4111-8111-000000000006',
    'Demo: Kasturchand Perimeter South',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0879,21.1471],[79.0889,21.1471],[79.0889,21.1473],[79.0879,21.1473],[79.0879,21.1471]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-06', '2026-12-01', '06:00', '23:00', 'Demo data: Free', true
  ),
  (
    '11111111-1111-4111-8111-000000000007',
    'Demo: Reserve Bank Square Curb',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0858,21.1465],[79.0866,21.1465],[79.0866,21.1467],[79.0858,21.1467],[79.0858,21.1465]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-07', '2026-12-01', '08:00', '20:00', 'Demo data: Free', true
  ),
  (
    '11111111-1111-4111-8111-000000000008',
    'Demo: Civil Lines Grove Pocket',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0845,21.1475],[79.0853,21.1475],[79.0853,21.1477],[79.0845,21.1477],[79.0845,21.1475]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-08', '2026-12-01', null, null, 'Demo data: Free', true
  ),
  (
    '11111111-1111-4111-8111-000000000009',
    'Demo: Morris College Road Strip',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0852,21.1448],[79.0854,21.1448],[79.0854,21.1456],[79.0852,21.1456],[79.0852,21.1448]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-09', '2026-12-01', '07:00', '22:00', 'Demo data: Rs 10/hr', true
  ),
  (
    '11111111-1111-4111-8111-000000000010',
    'Demo: Jhansi Rani Square Pocket',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0848,21.1434],[79.0856,21.1434],[79.0856,21.1436],[79.0848,21.1436],[79.0848,21.1434]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-10', '2026-12-01', '08:30', '22:30', 'Demo data: Rs 10 (2W) / Rs 20 (4W)', true
  ),
  (
    '11111111-1111-4111-8111-000000000011',
    'Demo: Eternity Corner Bay',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0882,21.1432],[79.0890,21.1432],[79.0890,21.1434],[79.0882,21.1434],[79.0882,21.1432]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-11', '2026-12-01', '10:00', '23:00', 'Demo data: Rs 30/hr', true
  ),
  (
    '11111111-1111-4111-8111-000000000012',
    'Demo: Night Market Lane (Overnight)',
    st_setsrid(st_geomfromgeojson('{"type":"Polygon","coordinates":[[[79.0902,21.1440],[79.0910,21.1440],[79.0910,21.1442],[79.0902,21.1442],[79.0902,21.1440]]]}'), 4326),
    'VERIFIED', 'DEMO-FICTIONAL-12', '2026-12-01', '20:00', '06:00', 'Demo data: Overnight free bay', true
  )
on conflict (id) do update set
  name         = excluded.name,
  geom         = excluded.geom,
  legal_status = excluded.legal_status,
  source_ref   = excluded.source_ref,
  verified_at  = excluded.verified_at,
  open_from    = excluded.open_from,
  open_to      = excluded.open_to,
  fee_note     = excluded.fee_note,
  is_demo      = true,
  updated_at   = now();

insert into zone_capacity (zone_id, vehicle_group, capacity, allowed_classes, survey_p) values
  ('11111111-1111-4111-8111-000000000001', 'TWO_WHEELER',  20, array['TWO_WHEELER']::vehicle_class[], 0.70),
  ('11111111-1111-4111-8111-000000000001', 'FOUR_WHEELER',  6, array['HATCHBACK','SEDAN']::vehicle_class[], 0.65),
  ('11111111-1111-4111-8111-000000000002', 'TWO_WHEELER',  25, array['TWO_WHEELER']::vehicle_class[], 0.45),
  ('11111111-1111-4111-8111-000000000003', 'TWO_WHEELER',  30, array['TWO_WHEELER']::vehicle_class[], 0.30),
  ('11111111-1111-4111-8111-000000000004', 'FOUR_WHEELER',  8, array['HATCHBACK','SEDAN','SUV']::vehicle_class[], 0.55),
  ('11111111-1111-4111-8111-000000000005', 'TWO_WHEELER',  18, array['TWO_WHEELER']::vehicle_class[], 0.80),
  ('11111111-1111-4111-8111-000000000005', 'FOUR_WHEELER', 10, array['HATCHBACK','SEDAN','SUV']::vehicle_class[], 0.75),
  ('11111111-1111-4111-8111-000000000006', 'FOUR_WHEELER', 14, array['HATCHBACK','SEDAN','SUV']::vehicle_class[], 0.85),
  ('11111111-1111-4111-8111-000000000007', 'TWO_WHEELER',  15, array['TWO_WHEELER']::vehicle_class[], 0.60),
  ('11111111-1111-4111-8111-000000000007', 'FOUR_WHEELER',  5, array['HATCHBACK','SEDAN']::vehicle_class[], 0.50),
  ('11111111-1111-4111-8111-000000000008', 'FOUR_WHEELER', 12, array['HATCHBACK','SEDAN','SUV']::vehicle_class[], 0.88),
  ('11111111-1111-4111-8111-000000000009', 'TWO_WHEELER',  22, array['TWO_WHEELER']::vehicle_class[], 0.65),
  ('11111111-1111-4111-8111-000000000010', 'TWO_WHEELER',  16, array['TWO_WHEELER']::vehicle_class[], 0.40),
  ('11111111-1111-4111-8111-000000000010', 'FOUR_WHEELER',  7, array['HATCHBACK','SEDAN']::vehicle_class[], 0.35),
  ('11111111-1111-4111-8111-000000000011', 'FOUR_WHEELER',  9, array['HATCHBACK','SEDAN']::vehicle_class[], 0.50),
  ('11111111-1111-4111-8111-000000000012', 'TWO_WHEELER',  14, array['TWO_WHEELER']::vehicle_class[], 0.75),
  ('11111111-1111-4111-8111-000000000012', 'FOUR_WHEELER',  6, array['HATCHBACK','SEDAN','SUV']::vehicle_class[], 0.70)
on conflict (zone_id, vehicle_group) do update set
  capacity        = excluded.capacity,
  allowed_classes = excluded.allowed_classes,
  survey_p        = excluded.survey_p;

commit;
