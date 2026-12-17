-- Additive schema migration: optional physically mapped individual stall polygons.
-- Zones remain polygons in parking_zones; parking_zone_slots holds rows ONLY where
-- individual parking spaces have been physically surveyed and mapped (no per-slot occupancy).

create table parking_zone_slots (
  id            uuid primary key default gen_random_uuid(),
  zone_id       uuid not null references parking_zones(id) on delete cascade,
  slot_label    text not null,
  vehicle_group vehicle_group not null,
  geom          geometry(Polygon, 4326) not null check (st_isvalid(geom)),
  source_ref    text not null,
  mapped_at     date not null,
  created_at    timestamptz not null default now(),
  unique (zone_id, slot_label)
);

create index on parking_zone_slots (zone_id, vehicle_group);
create index on parking_zone_slots using gist ((geom::geography));

alter table parking_zone_slots enable row level security;

create policy slots_read on parking_zone_slots for select
  using (exists (
    select 1 from parking_zones z
    where z.id = zone_id and z.legal_status = 'VERIFIED'
  ));

create policy slots_admin on parking_zone_slots for all
  using (is_admin()) with check (is_admin());

create or replace function zones_in_cells(p_cells text[]) returns jsonb
language sql stable set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', z.id, 'name', z.name, 'geometry', st_asgeojson(z.geom)::jsonb,
           'openFrom', z.open_from, 'openTo', z.open_to, 'feeNote', z.fee_note,
           'verifiedAt', z.verified_at, 'isDemo', z.is_demo,
           'capacity', (select jsonb_agg(jsonb_build_object('group', c.vehicle_group,
                          'spaces', c.capacity, 'classes', c.allowed_classes))
                        from zone_capacity c where c.zone_id = z.id),
           'mappedSlots', coalesce((select jsonb_agg(jsonb_build_object(
                             'id', s.id,
                             'zoneId', s.zone_id,
                             'label', s.slot_label,
                             'vehicleGroup', s.vehicle_group,
                             'geometry', st_asgeojson(s.geom)::jsonb,
                             'mappedSource', s.source_ref,
                             'mappedAt', s.mapped_at))
                           from parking_zone_slots s where s.zone_id = z.id), '[]'::jsonb))), '[]'::jsonb)
  from parking_zones z
  where z.legal_status = 'VERIFIED' and z.cell = any(p_cells)
$$;
