-- 0024: Restore the PostGIS geography columns.
--
-- Migrations 0003/0006 define properties.geo,
-- maintenance_tickets.geofence_center and ticket_checkins.location, and
-- 0001 enables PostGIS — but the production database was provisioned
-- without those three columns (extension present, columns absent), so
-- every spatial write/read failed or was never wired up. This migration
-- re-adds them idempotently, adds GiST indexes, and moves geofence
-- enforcement server-side: the trigger recomputes within_geofence with
-- ST_DWithin on every check-in write (the client-supplied value — which
-- the web app estimates with a client-side haversine for instant
-- feedback — is never trusted).

create extension if not exists postgis;

-- On Supabase, PostGIS installs into the `extensions` schema, which is not
-- on the migration runner's search_path — qualify the type explicitly.
set search_path to public, extensions;

alter table public.properties
  add column if not exists geo extensions.geography(Point, 4326);
alter table public.maintenance_tickets
  add column if not exists geofence_center extensions.geography(Point, 4326);
alter table public.ticket_checkins
  add column if not exists location extensions.geography(Point, 4326);

create index if not exists idx_properties_geo_gist
  on public.properties using gist (geo);
create index if not exists idx_maintenance_tickets_geofence_center_gist
  on public.maintenance_tickets using gist (geofence_center);
create index if not exists idx_ticket_checkins_location_gist
  on public.ticket_checkins using gist (location);

create or replace function public.enforce_ticket_checkin_geofence()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_center extensions.geography;
  v_radius integer;
begin
  if new.location is null then
    new.within_geofence := null;
    return new;
  end if;
  select geofence_center, coalesce(geofence_radius_m, 100)
    into v_center, v_radius
    from public.maintenance_tickets
    where id = new.ticket_id;
  if v_center is not null then
    -- geography ST_DWithin distance is in metres.
    new.within_geofence := extensions.ST_DWithin(new.location, v_center, v_radius);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_ticket_checkin_geofence on public.ticket_checkins;
create trigger trg_enforce_ticket_checkin_geofence
  before insert or update of location, ticket_id on public.ticket_checkins
  for each row execute function public.enforce_ticket_checkin_geofence();
