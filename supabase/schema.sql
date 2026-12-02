-- Evolved Life Co. member app: database for the live pilot (Supabase / Postgres)
-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste all -> Run.
-- Every rule the app depends on (who can read chat, host-only actions,
-- capacity and waitlist promotion) is enforced here, not in the browser.

create extension if not exists pgcrypto;

-- ---------- settings ----------
create table if not exists public.app_config (
  id int primary key default 1 check (id = 1),
  invite_code text not null default 'LEASIDE'
);
insert into public.app_config default values on conflict do nothing;
alter table public.app_config enable row level security; -- no policies: read only through functions

-- ---------- tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  role text not null default 'member' check (role in ('member', 'host')),
  created_at timestamptz not null default now()
);

create table if not exists public.member_private (
  user_id uuid primary key references public.profiles on delete cascade,
  email text not null,
  prefs jsonb not null default '{"email": true, "sms": false, "reminders": true, "chatDigest": false}'
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  type text not null check (type in ('walk', 'run', 'ride', 'social')),
  starts_at timestamptz not null,
  duration_min int not null default 60 check (duration_min between 15 and 720),
  capacity int not null check (capacity between 1 and 500),
  location text not null default '',
  address text not null default '',
  description text not null default '',
  host_id uuid references public.profiles on delete set null default auth.uid(),
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  cancel_reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  status text not null check (status in ('confirmed', 'waitlist', 'cancelled', 'removed')),
  attended boolean,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now()
);
create unique index if not exists registrations_one_active
  on public.registrations (event_id, user_id) where status in ('confirmed', 'waitlist');

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles on delete cascade default auth.uid(),
  text text not null check (char_length(text) between 1 and 1000),
  kind text not null default 'chat' check (kind in ('chat', 'update')),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages on delete cascade,
  reporter_id uuid not null references public.profiles on delete cascade default auth.uid(),
  reason text not null check (char_length(reason) between 1 and 80),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text not null default '',
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade default auth.uid(),
  name text not null,
  contact text not null check (char_length(contact) between 3 and 200),
  contact_method text not null check (contact_method in ('email', 'phone')),
  interest text not null,
  timeline text not null,
  notes text not null default '' check (char_length(notes) <= 500),
  consent boolean not null check (consent),
  source text not null default 'Member app — Leaside pilot',
  owner text not null default '',
  next_action text not null default '',
  status text not null default 'new' check (status in ('new', 'handed-off', 'contacted', 'closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  text text not null,
  event_id uuid references public.events on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- helpers ----------
create or replace function public.is_host() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'host');
$$;

create or replace function public.can_access_chat(eid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_host() or exists (
    select 1 from registrations where event_id = eid and user_id = auth.uid() and status = 'confirmed');
$$;

create or replace function public.fmt_day(ts timestamptz) returns text
language sql immutable as $$
  select to_char(ts at time zone 'America/Toronto', 'Dy, Mon FMDD');
$$;

-- ---------- sign-up: invitation code is checked on the server ----------
create or replace function public.check_invite(code text) returns boolean
language sql stable security definer set search_path = public as $$
  select upper(trim(coalesce(code, ''))) = (select upper(invite_code) from app_config where id = 1);
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.check_invite(new.raw_user_meta_data ->> 'invite_code') then
    raise exception 'Invalid invitation code';
  end if;
  insert into profiles (id, name)
    values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)), 80));
  insert into member_private (user_id, email) values (new.id, new.email);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.get_invite_code() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_host() then raise exception 'Only hosts can do that.'; end if;
  return (select invite_code from app_config where id = 1);
end $$;

-- ---------- waitlist ----------
-- Policy: first come, first served; automatic promotion with a notice;
-- RSVPs close at the start time; lowering capacity never bumps anyone.
create or replace function public.promote_waitlist(eid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare ev events; nxt registrations;
begin
  select * into ev from events where id = eid for update;
  if not found or ev.status <> 'scheduled' then return; end if;
  loop
    exit when (select count(*) from registrations where event_id = eid and status = 'confirmed') >= ev.capacity;
    select * into nxt from registrations where event_id = eid and status = 'waitlist'
      order by created_at limit 1 for update;
    exit when not found;
    update registrations set status = 'confirmed', updated_at = now() where id = nxt.id;
    insert into notices (user_id, text, event_id) values (nxt.user_id,
      format('A spot opened up — you’re now confirmed for %s on %s. The event chat is unlocked.', ev.title, public.fmt_day(ev.starts_at)), eid);
  end loop;
end $$;

create or replace function public.register_for_event(eid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare ev events; st text; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Please sign in first.'; end if;
  select * into ev from events where id = eid for update;
  if not found or ev.status <> 'scheduled' then raise exception 'This event isn’t open for RSVPs.'; end if;
  if ev.starts_at <= now() then raise exception 'RSVPs close when the event starts.'; end if;
  if exists (select 1 from registrations where event_id = eid and user_id = uid and status in ('confirmed', 'waitlist')) then
    raise exception 'You’re already on the list.';
  end if;
  st := case when (select count(*) from registrations where event_id = eid and status = 'confirmed') < ev.capacity
             then 'confirmed' else 'waitlist' end;
  insert into registrations (event_id, user_id, status) values (eid, uid, st);
  return st;
end $$;

-- Cancel your own RSVP, or (hosts) remove someone. Returns who got the spot, if anyone.
create or replace function public.cancel_registration(eid uuid, target uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare ev events; r registrations; uid uuid := auth.uid(); tid uuid := coalesce(target, auth.uid()); promoted text;
begin
  if uid is null then raise exception 'Please sign in first.'; end if;
  if tid <> uid and not public.is_host() then raise exception 'Only hosts can remove other members.'; end if;
  select * into ev from events where id = eid for update;
  if not found then raise exception 'Event not found.'; end if;
  if ev.starts_at <= now() and not public.is_host() then raise exception 'Cancellations close when the event starts.'; end if;
  select * into r from registrations where event_id = eid and user_id = tid and status in ('confirmed', 'waitlist') for update;
  if not found then raise exception 'No active RSVP found.'; end if;
  update registrations set status = case when tid = uid then 'cancelled' else 'removed' end, updated_at = now() where id = r.id;
  if tid <> uid then
    insert into notices (user_id, text, event_id) values (tid,
      format('A host removed your RSVP for %s on %s.', ev.title, public.fmt_day(ev.starts_at)), eid);
  end if;
  if r.status = 'confirmed' then
    perform public.promote_waitlist(eid);
    select p.name into promoted from registrations x join profiles p on p.id = x.user_id
      where x.event_id = eid and x.status = 'confirmed' and x.updated_at = now() and x.id <> r.id
      order by x.created_at limit 1;
  end if;
  return promoted;
end $$;

create or replace function public.set_attendance(reg_id uuid, came boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_host() then raise exception 'Only hosts can do that.'; end if;
  update registrations set attended = came, updated_at = now() where id = reg_id;
end $$;

create or replace function public.cancel_event(eid uuid, reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare ev events; why text := left(trim(coalesce(reason, '')), 300);
begin
  if not public.is_host() then raise exception 'Only hosts can do that.'; end if;
  update events set status = 'cancelled', cancel_reason = why where id = eid returning * into ev;
  if not found then raise exception 'Event not found.'; end if;
  insert into notices (user_id, text, event_id)
    select user_id, format('%s on %s has been cancelled.%s', ev.title, public.fmt_day(ev.starts_at),
                           case when why <> '' then ' ' || why else '' end), eid
    from registrations where event_id = eid and status in ('confirmed', 'waitlist');
  insert into messages (event_id, user_id, kind, text)
    values (eid, auth.uid(), 'update', 'This event has been cancelled.' || case when why <> '' then ' ' || why else '' end);
end $$;

-- capacity raised -> promote; new events get the creating host
create or replace function public.events_after_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.capacity > old.capacity then perform public.promote_waitlist(new.id); end if;
  return new;
end $$;
drop trigger if exists events_capacity_promote on public.events;
create trigger events_capacity_promote after update of capacity on public.events
  for each row execute function public.events_after_update();

-- host updates in chat notify confirmed attendees
create or replace function public.messages_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev events;
begin
  if new.kind = 'update' and new.text not like 'This event has been cancelled.%' then
    select * into ev from events where id = new.event_id;
    insert into notices (user_id, text, event_id)
      select user_id, format('Host update for %s: “%s”', ev.title,
                             case when char_length(new.text) > 80 then left(new.text, 80) || '…' else new.text end), new.event_id
      from registrations where event_id = new.event_id and status = 'confirmed' and user_id <> new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages
  for each row execute function public.messages_after_insert();

-- internal helpers are not callable from the app
revoke execute on function public.promote_waitlist(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.events_after_update() from public, anon, authenticated;
revoke execute on function public.messages_after_insert() from public, anon, authenticated;
revoke execute on function public.register_for_event(uuid) from public, anon;
revoke execute on function public.cancel_registration(uuid, uuid) from public, anon;
revoke execute on function public.set_attendance(uuid, boolean) from public, anon;
revoke execute on function public.cancel_event(uuid, text) from public, anon;
revoke execute on function public.get_invite_code() from public, anon;
grant execute on function public.check_invite(text) to anon, authenticated;
grant execute on function public.register_for_event(uuid), public.cancel_registration(uuid, uuid),
  public.set_attendance(uuid, boolean), public.cancel_event(uuid, text), public.get_invite_code() to authenticated;

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.member_private enable row level security;
alter table public.events enable row level security;
alter table public.registrations enable row level security;
alter table public.messages enable row level security;
alter table public.reports enable row level security;
alter table public.inquiries enable row level security;
alter table public.notices enable row level security;

-- explicit API access (works whether or not the project grants access to new tables automatically)
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.member_private, public.events, public.registrations,
  public.messages, public.reports, public.inquiries, public.notices to authenticated;
grant insert, update on public.events to authenticated;
grant insert on public.messages, public.reports, public.inquiries to authenticated;
grant execute on function public.is_host(), public.can_access_chat(uuid), public.fmt_day(timestamptz) to authenticated;

-- column-level limits on what members can change
revoke insert, update, delete on public.profiles, public.member_private, public.registrations, public.notices from anon, authenticated;
grant update (name) on public.profiles to authenticated;
grant update (prefs) on public.member_private to authenticated;
grant update (read) on public.notices to authenticated;
revoke update, delete on public.messages, public.reports, public.inquiries from anon, authenticated;
grant update (hidden) on public.messages to authenticated;
grant update (status, resolution) on public.reports to authenticated;
grant update (owner, next_action, status) on public.inquiries to authenticated;
revoke delete on public.events from anon, authenticated;

drop policy if exists "profiles readable by members" on public.profiles;
create policy "profiles readable by members" on public.profiles for select to authenticated using (true);
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own contact or host" on public.member_private;
create policy "own contact or host" on public.member_private for select to authenticated using (user_id = auth.uid() or public.is_host());
drop policy if exists "edit own prefs" on public.member_private;
create policy "edit own prefs" on public.member_private for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "events readable by members" on public.events;
create policy "events readable by members" on public.events for select to authenticated using (true);
drop policy if exists "hosts create events" on public.events;
create policy "hosts create events" on public.events for insert to authenticated with check (public.is_host());
drop policy if exists "hosts edit events" on public.events;
create policy "hosts edit events" on public.events for update to authenticated using (public.is_host()) with check (public.is_host());

drop policy if exists "registrations readable by members" on public.registrations;
create policy "registrations readable by members" on public.registrations for select to authenticated using (true);

drop policy if exists "chat readable by attendees" on public.messages;
create policy "chat readable by attendees" on public.messages for select to authenticated
  using (public.can_access_chat(event_id) and (not hidden or public.is_host()));
drop policy if exists "attendees post" on public.messages;
create policy "attendees post" on public.messages for insert to authenticated
  with check (user_id = auth.uid() and public.can_access_chat(event_id)
              and (kind = 'chat' or public.is_host())
              and (public.is_host() or exists (select 1 from events e where e.id = event_id and e.status = 'scheduled')));
drop policy if exists "hosts moderate" on public.messages;
create policy "hosts moderate" on public.messages for update to authenticated using (public.is_host()) with check (public.is_host());

drop policy if exists "members report" on public.reports;
create policy "members report" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and exists (select 1 from messages m where m.id = message_id));
drop policy if exists "hosts read reports" on public.reports;
create policy "hosts read reports" on public.reports for select to authenticated using (public.is_host() or reporter_id = auth.uid());
drop policy if exists "hosts resolve reports" on public.reports;
create policy "hosts resolve reports" on public.reports for update to authenticated using (public.is_host()) with check (public.is_host());

drop policy if exists "members request" on public.inquiries;
create policy "members request" on public.inquiries for insert to authenticated with check (user_id = auth.uid() and consent);
drop policy if exists "own requests or host" on public.inquiries;
create policy "own requests or host" on public.inquiries for select to authenticated using (user_id = auth.uid() or public.is_host());
drop policy if exists "hosts track requests" on public.inquiries;
create policy "hosts track requests" on public.inquiries for update to authenticated using (public.is_host()) with check (public.is_host());

drop policy if exists "own notices" on public.notices;
create policy "own notices" on public.notices for select to authenticated using (user_id = auth.uid());
drop policy if exists "mark own notices read" on public.notices;
create policy "mark own notices read" on public.notices for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- live updates ----------
do $$
declare t text;
begin
  foreach t in array array['events', 'registrations', 'messages', 'notices', 'reports', 'inquiries', 'profiles'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- starter events (only if there are none yet) ----------
do $$
declare
  local_now timestamp := now() at time zone 'America/Toronto';
  sat date := (date_trunc('week', local_now) + interval '5 days')::date;
  sun date;
begin
  if exists (select 1 from events) then return; end if;
  if sat + time '09:00' <= local_now then sat := sat + 7; end if;
  sun := sat + 1;
  insert into events (title, type, starts_at, duration_min, capacity, location, address, description, host_id) values
    ('Walk & Coffee', 'walk', (sat + time '09:00') at time zone 'America/Toronto', 75, 20, 'Evolved Life Co. storefront', '225 McRae Drive, Leaside',
     'An easy-paced 45-minute loop through Leaside, then coffee back at the front lounge. All paces welcome — nobody gets left behind.', null),
    ('Sunday Social 5K', 'run', (sun + time '08:30') at time zone 'America/Toronto', 60, 8, 'Meet at the storefront', '225 McRae Drive, Leaside',
     'A conversational-pace 5K out to Sunnybrook Park and back. Capped at 8 so the group stays together. Coffee after.', null),
    ('Walk & Coffee', 'walk', (sat + 7 + time '09:00') at time zone 'America/Toronto', 75, 20, 'Evolved Life Co. storefront', '225 McRae Drive, Leaside',
     'An easy-paced 45-minute loop through Leaside, then coffee back at the front lounge. All paces welcome — nobody gets left behind.', null),
    ('Holiday Neighbours Social', 'social', (sat + 5 + time '18:30') at time zone 'America/Toronto', 120, 25, 'Evolved Life Co. storefront', '225 McRae Drive, Leaside',
     'Warm drinks and snacks in the front lounge. Bring a neighbour. No workout required.', null);
end $$;

-- ---------- make yourself a host (run after you have signed up in the app) ----------
-- update public.profiles set role = 'host'
--   where id = (select id from auth.users where email = 'you@example.com');
-- Starter events have no host yet; claim them once you are a host:
-- update public.events set host_id = (select id from auth.users where email = 'you@example.com') where host_id is null;
