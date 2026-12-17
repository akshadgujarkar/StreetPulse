-- ParkPulse initial migration (Supabase Postgres + PostGIS)
create extension if not exists postgis;

create type vehicle_class as enum ('TWO_WHEELER','HATCHBACK','SEDAN','SUV');
create type vehicle_group as enum ('TWO_WHEELER','FOUR_WHEELER');
create type user_role     as enum ('DRIVER','ATTENDANT','ADMIN');
create type legal_status  as enum ('DRAFT','VERIFIED','SUSPENDED');
create type obs_kind      as enum ('PARKED','COULD_NOT_PARK','LEFT','SEEN_PLENTY','SEEN_FEW','SEEN_FULL');
create type obs_source    as enum ('DRIVER','ATTENDANT');

create table profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  vehicle_class vehicle_class,
  role          user_role not null default 'DRIVER',
  reliability   real not null default 1.0 check (reliability between 0.2 and 1.5),
  created_at    timestamptz not null default now()
);

create table parking_zones (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  geom         geometry(Polygon, 4326) not null check (st_isvalid(geom)),
  cell         text generated always as (st_geohash(st_centroid(geom), 6)) stored,
  legal_status legal_status not null default 'DRAFT',
  source_ref   text,          -- notification number / photo of signboard
  verified_at  date,
  open_from    time,          -- null = no time restriction
  open_to      time,
  fee_note     text,
  is_demo      boolean not null default false,
  updated_at   timestamptz not null default now(),
  constraint verified_needs_proof check (
    legal_status <> 'VERIFIED' or is_demo or (source_ref is not null and verified_at is not null))
);
create index on parking_zones using gist ((geom::geography));
create index on parking_zones (cell) where legal_status = 'VERIFIED';

create table zone_capacity (
  zone_id         uuid not null references parking_zones(id) on delete cascade,
  vehicle_group   vehicle_group not null,
  capacity        int not null check (capacity > 0),
  allowed_classes vehicle_class[] not null,
  survey_p        real not null default 0.5 check (survey_p between 0.05 and 0.95),
  primary key (zone_id, vehicle_group)
);

create table zone_attendants (
  zone_id uuid not null references parking_zones(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  primary key (zone_id, user_id)
);

create table observations (
  id            bigint generated always as identity primary key,
  client_id     uuid not null unique,   -- idempotency key from the device
  zone_id       uuid not null,
  vehicle_group vehicle_group not null,
  user_id       uuid references profiles(id) on delete set null,
  source        obs_source not null,
  kind          obs_kind not null,
  created_at    timestamptz not null default now(),
  foreign key (zone_id, vehicle_group) references zone_capacity on delete cascade
);
create index on observations (zone_id, vehicle_group, created_at desc);
create index on observations (user_id, created_at desc);

create table intents (            -- "I am heading to this zone", one per user
  user_id       uuid primary key references profiles(id) on delete cascade,
  zone_id       uuid not null,
  vehicle_group vehicle_group not null,
  expires_at    timestamptz not null,
  foreign key (zone_id, vehicle_group) references zone_capacity on delete cascade
);
create index on intents (zone_id, vehicle_group, expires_at);

create table zone_history (       -- learned pattern, no personal data
  zone_id       uuid not null,
  vehicle_group vehicle_group not null,
  is_weekend    boolean not null,
  hour          smallint not null check (hour between 0 and 23),
  yes_weight    real not null default 0,
  total_weight  real not null default 0,
  primary key (zone_id, vehicle_group, is_weekend, hour),
  foreign key (zone_id, vehicle_group) references zone_capacity on delete cascade
);

-- New auth user -> profile
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin insert into profiles(id) values (new.id); return new; end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- The ONLY way to write an observation. Location is checked, never stored.
create function submit_observation(
  p_client_id uuid, p_zone uuid, p_group vehicle_group, p_kind obs_kind,
  p_lat double precision, p_lng double precision, p_accuracy_m double precision
) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_source obs_source := 'DRIVER';
  v_local timestamp := now() at time zone 'Asia/Kolkata';
  v_yes real;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  -- serialise one user's submissions so the rate limits cannot be raced
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  if exists (select 1 from observations where client_id = p_client_id and user_id = v_uid) then
    return 'DUPLICATE';
  end if;
  if p_accuracy_m is null or p_accuracy_m < 0 or p_accuracy_m > 50 then
    raise exception 'GPS_TOO_WEAK';
  end if;
  if not exists (
    select 1 from parking_zones z join zone_capacity c on c.zone_id = z.id
    where z.id = p_zone and c.vehicle_group = p_group and z.legal_status = 'VERIFIED'
      and st_dwithin(z.geom::geography,
                     st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
                     -- a driver who tapped Go may answer after driving on
                     p_accuracy_m + case when p_kind in ('PARKED','COULD_NOT_PARK') and exists (
                         select 1 from intents i where i.user_id = v_uid and i.zone_id = p_zone
                           and i.expires_at > now() - interval '30 minutes')
                       then 300 else 50 end)
  ) then raise exception 'NOT_AT_ZONE'; end if;

  if exists (select 1 from observations
             where user_id = v_uid and zone_id = p_zone and created_at > now() - interval '2 minutes')
  then raise exception 'TOO_SOON'; end if;
  if (select count(*) from observations
      where user_id = v_uid and created_at > now() - interval '24 hours')
     >= (case when exists (select 1 from zone_attendants where user_id = v_uid) then 500 else 30 end)
  then raise exception 'DAILY_LIMIT'; end if;

  if exists (select 1 from zone_attendants where zone_id = p_zone and user_id = v_uid) then
    v_source := 'ATTENDANT';
  end if;

  insert into observations(client_id, zone_id, vehicle_group, user_id, source, kind)
  values (p_client_id, p_zone, p_group, v_uid, v_source, p_kind);

  v_yes := case p_kind when 'COULD_NOT_PARK' then 0 when 'SEEN_FULL' then 0
                       when 'SEEN_FEW' then 0.6 else 1 end;
  insert into zone_history as h
    (zone_id, vehicle_group, is_weekend, hour, yes_weight, total_weight)
  values (p_zone, p_group, extract(isodow from v_local) >= 6,
          extract(hour from v_local), v_yes, 1)
  on conflict (zone_id, vehicle_group, is_weekend, hour) do update
    set yes_weight   = h.yes_weight * 0.98 + excluded.yes_weight,
        total_weight = h.total_weight * 0.98 + 1;

  if p_kind in ('PARKED','COULD_NOT_PARK') then
    delete from intents where user_id = v_uid;
  end if;
  return 'OK';
end $$;

create function set_intent(p_zone uuid, p_group vehicle_group) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from parking_zones where id = p_zone and legal_status = 'VERIFIED')
  then raise exception 'ZONE_UNAVAILABLE'; end if;
  insert into intents values (auth.uid(), p_zone, p_group, now() + interval '15 minutes')
  on conflict (user_id) do update
    set zone_id = excluded.zone_id, vehicle_group = excluded.vehicle_group,
        expires_at = excluded.expires_at;
end $$;

-- Raw inputs for the estimator. Server only (service role). No user ids leave the DB.
create function availability_inputs(p_cells text[])
returns table (
  zone_id uuid, vehicle_group vehicle_group, capacity int, survey_p real,
  hist_yes real, hist_total real, intents int, observations jsonb)
language sql stable security definer set search_path = public as $$
  with t as (select now() at time zone 'Asia/Kolkata' as local)
  select c.zone_id, c.vehicle_group, c.capacity, c.survey_p,
         coalesce(h.yes_weight, 0), coalesce(h.total_weight, 0),
         (select count(*)::int from intents i
           where i.zone_id = c.zone_id and i.vehicle_group = c.vehicle_group
             and i.expires_at > now()),
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'kind', o.kind, 'source', o.source,
                    'reliability', o.reliability,
                    'ageSeconds', extract(epoch from now() - o.created_at)::int))
           from (
             select distinct on (coalesce(ob.user_id::text, ob.id::text))
                    ob.kind, ob.source, ob.created_at, coalesce(p.reliability, 1) as reliability
             from observations ob left join profiles p on p.id = ob.user_id
             where ob.zone_id = c.zone_id and ob.vehicle_group = c.vehicle_group
               and ob.created_at > now() - interval '90 minutes'
             order by coalesce(ob.user_id::text, ob.id::text), ob.created_at desc
           ) o), '[]'::jsonb)
  from parking_zones z
  join zone_capacity c on c.zone_id = z.id
  cross join t
  left join zone_history h
    on h.zone_id = c.zone_id and h.vehicle_group = c.vehicle_group
   and h.is_weekend = (extract(isodow from t.local) >= 6)
   and h.hour = extract(hour from t.local)
  where z.legal_status = 'VERIFIED' and z.cell = any(p_cells)
$$;

create function purge_old_data() returns void
language sql security definer set search_path = public as $$
  delete from intents where expires_at < now();
  delete from observations where created_at < now() - interval '30 days';
$$;

-- Public map data as GeoJSON. Runs as the caller, so RLS still applies.
create function zones_in_cells(p_cells text[]) returns jsonb
language sql stable set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', z.id, 'name', z.name, 'geometry', st_asgeojson(z.geom)::jsonb,
           'openFrom', z.open_from, 'openTo', z.open_to, 'feeNote', z.fee_note,
           'verifiedAt', z.verified_at, 'isDemo', z.is_demo,
           'capacity', (select jsonb_agg(jsonb_build_object('group', c.vehicle_group,
                          'spaces', c.capacity, 'classes', c.allowed_classes))
                        from zone_capacity c where c.zone_id = z.id))), '[]'::jsonb)
  from parking_zones z
  where z.legal_status = 'VERIFIED' and z.cell = any(p_cells)
$$;

create function admin_create_zone(p_name text, p_geojson jsonb, p_source_ref text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'ADMIN')
  then raise exception 'FORBIDDEN'; end if;
  insert into parking_zones(name, geom, source_ref)          -- always starts as DRAFT
  values (p_name, st_setsrid(st_geomfromgeojson(p_geojson::text), 4326), p_source_ref)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function admin_create_zone(text,jsonb,text) from public, anon;
grant execute on function admin_create_zone(text,jsonb,text) to authenticated;
grant execute on function zones_in_cells(text[]) to anon, authenticated, service_role;

-- Row level security: deny by default
alter table profiles        enable row level security;
alter table parking_zones   enable row level security;
alter table zone_capacity   enable row level security;
alter table zone_attendants enable row level security;
alter table observations    enable row level security;
alter table intents         enable row level security;
alter table zone_history    enable row level security;

create function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'ADMIN')
$$;

create policy own_profile_read   on profiles for select using (id = auth.uid());
create policy own_profile_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on profiles from anon, authenticated;
grant update (vehicle_class) on profiles to authenticated;   -- never role or reliability

create policy zones_read  on parking_zones for select using (legal_status = 'VERIFIED');
create policy zones_admin on parking_zones for all using (is_admin()) with check (is_admin());
create policy cap_read    on zone_capacity for select using (true);
create policy cap_admin   on zone_capacity for all using (is_admin()) with check (is_admin());
create policy att_own_read on zone_attendants for select using (user_id = auth.uid());
create policy att_admin   on zone_attendants for all using (is_admin()) with check (is_admin());

revoke execute on function availability_inputs(text[]) from public, anon, authenticated;
revoke execute on function purge_old_data()            from public, anon, authenticated;
revoke execute on function handle_new_user()           from public, anon, authenticated;
revoke execute on function submit_observation(uuid,uuid,vehicle_group,obs_kind,double precision,double precision,double precision) from public, anon;
revoke execute on function set_intent(uuid,vehicle_group) from public, anon;
grant execute on function submit_observation(uuid,uuid,vehicle_group,obs_kind,double precision,double precision,double precision) to authenticated;
grant execute on function set_intent(uuid,vehicle_group) to authenticated;
grant execute on function availability_inputs(text[]) to service_role;
grant execute on function purge_old_data() to service_role;
