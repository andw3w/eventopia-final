-- ============================================================================
-- Eventopia — Supabase / Postgres schema
--
-- Run this in the Supabase SQL editor (or with `psql`) against your project.
-- The Node API is the only client: it uses the service_role key, and RLS is enabled
-- with no anon/authenticated policies, so the key never leaves the server.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Application records
--
-- Most app data is stored as JSON documents in records. High-value operational data
-- (events, reservations, venues) has its own table for isolated access and indexing.
-- ----------------------------------------------------------------------------
create table if not exists public.records (
    collection text not null,
    id text not null,
    data jsonb not null,
    event_id text generated always as (
        nullif(data ->> 'eventId', '')
    ) stored,
    organizer_id text generated always as (
        nullif(data ->> 'organizerId', '')
    ) stored,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (collection, id)
);

create index if not exists records_collection_idx on public.records (collection);

create index if not exists records_event_idx on public.records (collection, event_id)
where
    event_id is not null;

create index if not exists records_organizer_idx on public.records (collection, organizer_id)
where
    organizer_id is not null;

-- Paged activity log: newest first, keyset on (createdAt, id).
create index if not exists records_activity_page_idx on public.records (
    ((data ->> 'createdAt')) desc,
    id desc
)
where
    collection = 'activities';

create index if not exists records_activity_actor_idx on public.records (
    ((data ->> 'actorId')),
    ((data ->> 'createdAt')) desc
)
where
    collection = 'activities';

-- ----------------------------------------------------------------------------
-- Dedicated operational tables. The JSON payload preserves the domain shape;
-- named columns make event, reservation, and venue records easy to inspect.
-- ----------------------------------------------------------------------------
create table if not exists public.events (
    id text primary key,
    data jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

drop index if exists public.events_organizer_idx;
drop index if exists public.events_date_idx;
alter table public.events drop column if exists organizer_id;
alter table public.events drop column if exists event_date;
alter table public.events add column if not exists event_name text generated always as (nullif(data ->> 'title', '')) stored;
alter table public.events add column if not exists organizer_name text generated always as (nullif(data ->> 'organizerName', '')) stored;
alter table public.events add column event_date text generated always as (nullif(data ->> 'date', '')) stored;

create index if not exists events_name_idx on public.events (event_name);
create index if not exists events_organizer_name_idx on public.events (organizer_name);
create index if not exists events_date_idx on public.events (event_date);
create index if not exists events_slug_idx on public.events ((data ->> 'slug'));

create table if not exists public.reservations (
    id text primary key,
    data jsonb not null,
    event_name text not null default '',
    venue_name text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

drop index if exists public.reservations_event_idx;
drop index if exists public.reservations_venue_date_idx;
alter table public.reservations drop column if exists event_id;
alter table public.reservations drop column if exists venue_id;
alter table public.reservations drop column if exists reservation_date;
alter table public.reservations add column if not exists event_name text not null default '';
alter table public.reservations add column if not exists venue_name text not null default '';
alter table public.reservations add column reservation_date text generated always as (nullif(data ->> 'date', '')) stored;

create index if not exists reservations_event_name_idx on public.reservations (event_name);
create index if not exists reservations_venue_name_idx on public.reservations (venue_name);
create index if not exists reservations_date_idx on public.reservations (reservation_date);
create index if not exists reservations_event_ref_idx on public.reservations ((data ->> 'eventId'));
create index if not exists reservations_venue_ref_idx on public.reservations ((data ->> 'venueId'));

create table if not exists public.venues (
    id text primary key,
    data jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.venues add column if not exists name text generated always as (nullif(data ->> 'name', '')) stored;
alter table public.venues add column if not exists location text generated always as (nullif(data ->> 'location', '')) stored;
create index if not exists venues_name_idx on public.venues (name);
create index if not exists venues_location_idx on public.venues (location);

-- One-time, repeat-safe migration from the former generic records table.
begin;

insert into public.events (id, data)
select id, data from public.records where collection = 'events'
on conflict (id) do nothing;

insert into public.venues (id, data)
select id, data from public.records where collection = 'venues'
on conflict (id) do nothing;

insert into public.reservations (id, data, event_name, venue_name)
select
    r.id,
    r.data,
    coalesce(e.data ->> 'title', r.data ->> 'title', ''),
    coalesce(v.data ->> 'name', '')
from public.records r
left join public.events e on e.id = r.data ->> 'eventId'
left join public.venues v on v.id = r.data ->> 'venueId'
where r.collection = 'reservations'
on conflict (id) do nothing;

update public.reservations r
set event_name = coalesce(
        (select e.data ->> 'title' from public.events e where e.id = r.data ->> 'eventId'),
        r.data ->> 'title',
        ''
    ),
    venue_name = coalesce(
        (select v.data ->> 'name' from public.venues v where v.id = r.data ->> 'venueId'),
        ''
    );

delete from public.records where collection in ('events', 'reservations', 'venues');

commit;

create or replace function public.sync_reservation_names()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'events' then
    update public.reservations
    set event_name = coalesce(new.data ->> 'title', ''),
        updated_at = now()
    where data ->> 'eventId' = new.id;
  elsif tg_table_name = 'venues' then
    update public.reservations
    set venue_name = coalesce(new.data ->> 'name', ''),
        updated_at = now()
    where data ->> 'venueId' = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists events_sync_reservation_names on public.events;
create trigger events_sync_reservation_names
after insert or update on public.events
for each row execute function public.sync_reservation_names();

drop trigger if exists venues_sync_reservation_names on public.venues;
create trigger venues_sync_reservation_names
after insert or update on public.venues
for each row execute function public.sync_reservation_names();

-- ----------------------------------------------------------------------------
-- Staff identity plus credentials (scrypt salt + hash). Guests never have a row here.
-- ----------------------------------------------------------------------------
create table if not exists public.staff_credentials (
    user_id text primary key,
    name text,
    role text,
    salt text not null,
    hash text not null,
    updated_at timestamptz not null default now()
);

alter table public.staff_credentials add column if not exists name text;
alter table public.staff_credentials add column if not exists role text;

update public.staff_credentials c
set name = u.data ->> 'name',
    role = u.data ->> 'role'
from public.records u
where u.collection = 'users'
  and u.id = c.user_id
  and u.data ->> 'role' in ('admin', 'organizer');

create or replace function public.sync_staff_credential_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.collection = 'users' then
      delete from public.staff_credentials where user_id = old.id;
    end if;
    return old;
  end if;

  if new.collection = 'users' then
    if new.data ->> 'role' in ('admin', 'organizer') then
      update public.staff_credentials
      set name = coalesce(new.data ->> 'name', ''),
          role = new.data ->> 'role',
          updated_at = now()
      where user_id = new.id;
    else
      delete from public.staff_credentials where user_id = new.id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists records_sync_staff_credential_identity on public.records;
create trigger records_sync_staff_credential_identity
after insert or update or delete on public.records
for each row execute function public.sync_staff_credential_identity();

-- ----------------------------------------------------------------------------
-- Sessions. `id` is the SHA-256 of the cookie token, never the token itself.
-- expires_at = null → browser-session cookie ("Remember me" off).
-- ----------------------------------------------------------------------------
create table if not exists public.sessions (
    id text primary key,
    user_id text not null,
    expires_at timestamptz,
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now()
);

create index if not exists sessions_user_idx on public.sessions (user_id);

create index if not exists sessions_expiry_idx on public.sessions (expires_at)
where
    expires_at is not null;

-- ----------------------------------------------------------------------------
-- Password reset codes (hashed, 15-minute lifetime).
-- ----------------------------------------------------------------------------
create table if not exists public.password_reset_codes (
    email text primary key,
    salt text not null,
    hash text not null,
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Google signup verification codes (hashed; short-lived and attempt-limited).
-- ----------------------------------------------------------------------------
create table if not exists public.google_signup_codes (
    email text primary key,
    salt text not null,
    hash text not null,
    expires_at timestamptz not null,
    attempts integer not null default 0,
    created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Idempotency: the first answer per (user, key) for 24 h, written in the same
-- transaction as the change it belongs to.
-- ----------------------------------------------------------------------------
create table if not exists public.idempotency_keys (
  user_id     text        not null,
  key         text        not null,
  action      text        not null,
  fingerprint text        not null,
  status_code integer     not null,
  response    jsonb       not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  primary key (user_id, key)
);

create index if not exists idempotency_expiry_idx on public.idempotency_keys (expires_at);

-- ============================================================================
-- One transaction for a whole store action: record upserts + deletes + the
-- idempotency record. Called by the API with the service role.
-- ============================================================================
create or replace function public.eventopia_commit(
  p_upserts     jsonb default '[]'::jsonb,
  p_deletes     jsonb default '[]'::jsonb,
  p_idempotency jsonb default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(jsonb_array_length(p_upserts), 0) > 0 then
    insert into public.records (collection, id, data, updated_at)
    select x->>'collection', x->>'id', coalesce(x->'data', '{}'::jsonb), now()
    from jsonb_array_elements(p_upserts) as x
    where x->>'collection' not in ('events', 'reservations', 'venues')
    on conflict (collection, id) do update
      set data = excluded.data,
          updated_at = now();

    insert into public.events (id, data, updated_at)
    select x->>'id', coalesce(x->'data', '{}'::jsonb), now()
    from jsonb_array_elements(p_upserts) as x
    where x->>'collection' = 'events'
    on conflict (id) do update
      set data = excluded.data,
          updated_at = now();

    insert into public.venues (id, data, updated_at)
    select x->>'id', coalesce(x->'data', '{}'::jsonb), now()
    from jsonb_array_elements(p_upserts) as x
    where x->>'collection' = 'venues'
    on conflict (id) do update
      set data = excluded.data,
          updated_at = now();

    insert into public.reservations (id, data, event_name, venue_name, updated_at)
    select
      x->>'id',
      coalesce(x->'data', '{}'::jsonb),
      coalesce(e.data->>'title', x->'data'->>'title', ''),
      coalesce(v.data->>'name', ''),
      now()
    from jsonb_array_elements(p_upserts) as x
    left join public.events e on e.id = x->'data'->>'eventId'
    left join public.venues v on v.id = x->'data'->>'venueId'
    where x->>'collection' = 'reservations'
    on conflict (id) do update
      set data = excluded.data,
          event_name = excluded.event_name,
          venue_name = excluded.venue_name,
          updated_at = now();
  end if;

  if coalesce(jsonb_array_length(p_deletes), 0) > 0 then
    delete from public.records r
    using jsonb_array_elements(p_deletes) as x
    where r.collection = x->>'collection'
      and r.id = x->>'id'
      and r.collection not in ('events', 'reservations', 'venues');

    delete from public.events e
    using jsonb_array_elements(p_deletes) as x
    where x->>'collection' = 'events'
      and e.id = x->>'id';

    delete from public.reservations r
    using jsonb_array_elements(p_deletes) as x
    where x->>'collection' = 'reservations'
      and r.id = x->>'id';

    delete from public.venues v
    using jsonb_array_elements(p_deletes) as x
    where x->>'collection' = 'venues'
      and v.id = x->>'id';
  end if;

  if p_idempotency is not null then
    insert into public.idempotency_keys (user_id, key, action, fingerprint, status_code, response, expires_at)
    values (
      p_idempotency->>'user_id',
      p_idempotency->>'key',
      p_idempotency->>'action',
      p_idempotency->>'fingerprint',
      coalesce((p_idempotency->>'status_code')::int, 200),
      coalesce(p_idempotency->'response', '{}'::jsonb),
      coalesce((p_idempotency->>'expires_at')::timestamptz, now() + interval '24 hours')
    )
    on conflict (user_id, key) do nothing;
  end if;
end;
$$;

-- ============================================================================
-- Activity log, newest first, one keyset page at a time.
-- Admins see everything; an organizer sees their own entries.
-- Filters: free text (actor name / message), actor id, type, actor role.
-- Returns { items, total }; the API encodes the next cursor from the last item.
-- ============================================================================
create or replace function public.eventopia_activity_page(
  p_user_id   text,
  p_is_admin  boolean,
  p_limit     integer default 40,
  p_cursor_at timestamptz default null,
  p_cursor_id text default null,
  p_q         text default null,
  p_actor     text default null,
  p_type      text default null,
  p_role      text default null
) returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with filtered as (
    select
      a.id,
      a.data,
      ((a.data->>'createdAt')::timestamptz) as created_at
    from public.records a
    left join public.records u
      on u.collection = 'users'
     and u.id = (a.data->>'actorId')
    where a.collection = 'activities'
      and (p_is_admin or a.data->>'actorId' = p_user_id)
      and (p_actor is null or a.data->>'actorId' = p_actor)
      and (p_type is null or a.data->>'type' = p_type)
      and (p_role is null or u.data->>'role' = p_role)
      and (
        p_q is null
        or strpos(
             lower(coalesce(u.data->>'name', '') || ' ' || coalesce(a.data->>'message', '')),
             lower(p_q)
           ) > 0
      )
  ),
  counted as (
    select count(*)::int as total from filtered
  ),
  page as (
    select *
    from filtered
    where p_cursor_at is null
       or (created_at, id) < (p_cursor_at, p_cursor_id)
    order by created_at desc, id desc
    limit least(greatest(coalesce(p_limit, 40), 1), 100) + 1
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(p.data order by p.created_at desc, p.id desc)
      from page p
    ), '[]'::jsonb),
    'total', (select total from counted)
  );
$$;

-- ============================================================================
-- Access control: the API only (service_role). No direct browser access.
-- ============================================================================
alter table public.records enable row level security;

alter table public.events enable row level security;

alter table public.reservations enable row level security;

alter table public.venues enable row level security;

alter table public.staff_credentials enable row level security;

alter table public.sessions enable row level security;

alter table public.password_reset_codes enable row level security;

alter table public.google_signup_codes enable row level security;

alter table public.idempotency_keys enable row level security;

revoke all on public.records from anon, authenticated;

revoke all on public.events from anon, authenticated;

revoke all on public.reservations from anon, authenticated;

revoke all on public.venues from anon, authenticated;

revoke all on public.staff_credentials from anon, authenticated;

revoke all on public.sessions from anon, authenticated;

revoke all on public.password_reset_codes from anon, authenticated;

revoke all on public.google_signup_codes from anon, authenticated;

revoke all on public.idempotency_keys from anon, authenticated;

grant all on public.records to service_role;

grant all on public.events to service_role;

grant all on public.reservations to service_role;

grant all on public.venues to service_role;

grant all on public.staff_credentials to service_role;

grant all on public.sessions to service_role;

grant all on public.password_reset_codes to service_role;

grant all on public.google_signup_codes to service_role;

grant all on public.idempotency_keys to service_role;

revoke all on function public.eventopia_commit (jsonb, jsonb, jsonb)
from public, anon, authenticated;

grant
execute on function public.eventopia_commit (jsonb, jsonb, jsonb) to service_role;

revoke all on function public.eventopia_activity_page (
    text,
    boolean,
    integer,
    timestamptz,
    text,
    text,
    text,
    text,
    text
)
from public, anon, authenticated;

grant
execute on function public.eventopia_activity_page (
    text,
    boolean,
    integer,
    timestamptz,
    text,
    text,
    text,
    text,
    text
) to service_role;