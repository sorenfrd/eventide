-- Eventide database schema with Row Level Security.
--
-- Run this once in the Supabase SQL Editor. It DROPS and recreates every
-- Eventide table, so all existing rows are deleted. Run db/02-demo-data.sql
-- afterwards to load the demo event.
--
-- Security model
--   * Sign-in is handled by Supabase Auth. No passwords are stored here.
--   * A person's profile is the row in public.users whose email matches the
--     email they signed in with. That row sets their account and role.
--   * Anonymous visitors (the public anon key) can read and write nothing.
--   * Members of an account can read and change that account's event data.
--     Which screens each role sees is still decided by the app.
--   * Only an account's admin, or the platform owner, can add users or change
--     roles. Anyone can edit their own name and phone.
--   * The platform owner can see and manage every account.
--   * The public agenda embed reads through the server with the service role
--     key, which bypasses these rules.

begin;

drop table if exists public.session_signups cascade;
drop table if exists public.announcements cascade;
drop table if exists public.documents cascade;
drop table if exists public.agenda_settings cascade;
drop table if exists public.tags cascade;
drop table if exists public.session_types cascade;
drop table if exists public.attendees cascade;
drop table if exists public.sessions cascade;
drop table if exists public.speakers cascade;
drop table if exists public.events cascade;
drop table if exists public.users cascade;
drop table if exists public.accounts cascade;

create table public.accounts (
  id text primary key,
  name text not null default '',
  created_at timestamptz not null default now()
);

create table public.users (
  id text primary key,
  account_id text not null references public.accounts(id) on delete cascade,
  email text not null,
  name text not null default '',
  role text not null default 'attendee' check (role in ('owner','admin','editor','speaker','attendee')),
  phone text not null default '',
  speaker_id text,
  created_at timestamptz not null default now()
);
create unique index users_email_key on public.users (lower(email));

create table public.events (
  id text primary key,
  account_id text not null references public.accounts(id) on delete cascade,
  name text not null default '',
  date date,
  end_date date,
  location text not null default '',
  description text not null default '',
  ticket_types jsonb not null default '[]',
  tracks jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table public.speakers (
  id text primary key,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  name text not null default '',
  title text not null default '',
  org text not null default '',
  email text not null default '',
  bio text not null default '',
  photo text,
  color text not null default '#71717A',
  social jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.sessions (
  id text primary key,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  title text not null default '',
  description text not null default '',
  track text not null default '',
  start_time time,
  end_time time,
  date date,
  type text not null default 'talk',
  room text not null default '',
  breakout_num int not null default 0,
  capacity int not null default 0,
  speaker_ids text[] not null default '{}',
  tag_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.attendees (
  id text primary key,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  name text not null default '',
  email text not null default '',
  phone text not null default '',
  ticket text not null default 'General',
  checked_in boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.session_signups (
  attendee_id text not null references public.attendees(id) on delete cascade,
  session_id text not null,
  account_id text not null references public.accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (attendee_id, session_id)
);

create table public.session_types (
  id text primary key default gen_random_uuid()::text,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  value text not null,
  label text not null default '',
  color text not null default '#71717A'
);

create table public.tags (
  id text primary key default gen_random_uuid()::text,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  label text not null default '',
  color text not null default '#71717A'
);

create table public.agenda_settings (
  id text primary key default gen_random_uuid()::text,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null unique references public.events(id) on delete cascade,
  colors jsonb not null default '{}',
  layout jsonb not null default '{}',
  features jsonb not null default '{}'
);

create table public.documents (
  id text primary key,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  name text not null default '',
  url text not null default '',
  type text not null default 'link',
  session_id text,
  uploaded_by text not null default '',
  created_at timestamptz not null default now()
);

create table public.announcements (
  id text primary key,
  account_id text not null references public.accounts(id) on delete cascade,
  event_id text not null references public.events(id) on delete cascade,
  title text not null default '',
  body text not null default '',
  author text not null default '',
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);

-- ── Who is signed in ────────────────────────────────────────────────────
-- security definer so the lookups are not themselves blocked by RLS.

create or replace function public.auth_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.users where lower(email) = public.auth_email() limit 1
$$;

create or replace function public.my_account() returns text
language sql stable security definer set search_path = public as $$
  select account_id from public.users where lower(email) = public.auth_email() limit 1
$$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'owner', false)
$$;

create or replace function public.in_account(acct text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() or (acct is not null and acct = public.my_account())
$$;

create or replace function public.admin_of(acct text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() or (acct = public.my_account() and public.my_role() = 'admin')
$$;

-- ── Row Level Security ──────────────────────────────────────────────────

alter table public.accounts enable row level security;
alter table public.users enable row level security;

create policy accounts_read on public.accounts for select to authenticated using (public.in_account(id));
create policy accounts_owner_write on public.accounts for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
create policy accounts_admin_rename on public.accounts for update to authenticated
  using (public.admin_of(id)) with check (public.admin_of(id));

create policy users_read on public.users for select to authenticated using (public.in_account(account_id));
create policy users_admin_write on public.users for all to authenticated
  using (public.admin_of(account_id)) with check (public.admin_of(account_id));
create policy users_self_update on public.users for update to authenticated
  using (lower(email) = public.auth_email()) with check (lower(email) = public.auth_email());

-- Non-admins may edit their own name and phone, never their role, account or email.
create or replace function public.protect_user_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.role() = 'authenticated' and not public.admin_of(old.account_id) then
    if new.role is distinct from old.role
       or new.account_id is distinct from old.account_id
       or lower(new.email) is distinct from lower(old.email)
       or new.speaker_id is distinct from old.speaker_id then
      raise exception 'Only an admin can change role, account, email or speaker link';
    end if;
  end if;
  return new;
end $$;
create trigger users_protect before update on public.users
  for each row execute function public.protect_user_fields();

do $$
declare t text;
begin
  foreach t in array array['events','speakers','sessions','attendees','session_signups',
                           'session_types','tags','agenda_settings','documents','announcements']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated
                    using (public.in_account(account_id)) with check (public.in_account(account_id))',
                   t || '_members', t);
  end loop;
end $$;

-- ── Self-registration ───────────────────────────────────────────────────
-- Called right after a new person signs up. If an admin already invited
-- this email, the existing profile is kept. Otherwise the person joins the
-- first client account as an attendee of its earliest event.

create or replace function public.register_attendee(p_name text, p_phone text default '')
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_email text := public.auth_email();
  v_acct text;
  v_event text;
  v_uid text := 'u-' || substr(md5(random()::text), 1, 10);
begin
  if v_email = '' then raise exception 'Not signed in'; end if;
  select account_id into v_acct from public.users where lower(email) = v_email;
  if v_acct is not null then return v_acct; end if;

  select id into v_acct from public.accounts
   where id not in (select account_id from public.users where role = 'owner')
   order by created_at limit 1;
  if v_acct is null then raise exception 'No client account to join'; end if;

  insert into public.users (id, account_id, email, name, role, phone)
  values (v_uid, v_acct, v_email, coalesce(nullif(p_name, ''), v_email), 'attendee', coalesce(p_phone, ''));

  select id into v_event from public.events where account_id = v_acct order by date nulls last, created_at limit 1;
  if v_event is not null then
    insert into public.attendees (id, account_id, event_id, name, email, phone, ticket)
    values ('a-' || substr(md5(random()::text), 1, 10), v_acct, v_event,
            coalesce(nullif(p_name, ''), v_email), v_email, coalesce(p_phone, ''), 'General');
  end if;
  return v_acct;
end $$;

revoke all on function public.register_attendee(text, text) from public, anon;
grant execute on function public.register_attendee(text, text) to authenticated;

commit;
