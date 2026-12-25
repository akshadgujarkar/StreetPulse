-- Optional schema extension for software-only lane chance estimation & realtime app events.
-- No IoT, no cameras, no parking attendants, no slot booking.

create type day_type as enum ('weekday', 'weekend', 'event');
create type lane_event_kind as enum ('PARKED', 'LEFT', 'PASSED_WITHOUT_PARKING');

create table if not exists lanes (
  id         uuid primary key,
  name       text not null,
  area       text not null,
  lat        double precision not null,
  lng        double precision not null,
  geom       geometry(Polygon, 4326) not null check (st_isvalid(geom)),
  capacity   int not null check (capacity > 0),
  is_demo    boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists lane_usual_occupancy (
  lane_id    uuid not null references lanes(id) on delete cascade,
  day_type   day_type not null,
  hour       smallint not null check (hour between 0 and 23),
  occupancy  real not null check (occupancy between 0 and 1),
  primary key (lane_id, day_type, hour)
);

create table if not exists lane_events (
  id         bigint generated always as identity primary key,
  lane_id    uuid not null references lanes(id) on delete cascade,
  kind       lane_event_kind not null,
  is_sim     boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists lane_events_lane_time_idx
  on lane_events (lane_id, created_at desc);

alter table lanes enable row level security;
alter table lane_usual_occupancy enable row level security;
alter table lane_events enable row level security;

create policy lanes_public_read on lanes for select using (true);
create policy lane_usual_read on lane_usual_occupancy for select using (true);
create policy lane_events_read on lane_events for select using (true);

-- Optional Supabase Realtime broadcast for app-user lane events
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table lane_events;
  end if;
exception when duplicate_object then
  null;
end $$;
