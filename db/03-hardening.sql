-- Eventide hardening, from the Supabase Security Advisor.
-- Run once in the SQL Editor after db/01-schema.sql and db/02-demo-data.sql.
-- Safe to re-run. Does not touch any data.
--
--  * Moves the access-check helpers into a private schema the API does not
--    expose, so they can't be called as /rest/v1/rpc/... endpoints.
--  * Pins every function's search_path.
--  * Removes the wide-open "allow_all" policy on the unused integrations table.

begin;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.auth_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.users where lower(email) = private.auth_email() limit 1
$$;

create or replace function private.my_account() returns text
language sql stable security definer set search_path = '' as $$
  select account_id from public.users where lower(email) = private.auth_email() limit 1
$$;

create or replace function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() = 'owner', false)
$$;

create or replace function private.in_account(acct text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_owner() or (acct is not null and acct = private.my_account())
$$;

create or replace function private.admin_of(acct text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_owner() or (acct = private.my_account() and private.my_role() = 'admin')
$$;

create or replace function private.protect_user_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() = 'authenticated' and not private.admin_of(old.account_id) then
    if new.role is distinct from old.role
       or new.account_id is distinct from old.account_id
       or lower(new.email) is distinct from lower(old.email)
       or new.speaker_id is distinct from old.speaker_id then
      raise exception 'Only an admin can change role, account, email or speaker link';
    end if;
  end if;
  return new;
end $$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- Re-point every policy at the private helpers.
drop policy if exists accounts_read on public.accounts;
drop policy if exists accounts_owner_write on public.accounts;
drop policy if exists accounts_admin_rename on public.accounts;
create policy accounts_read on public.accounts for select to authenticated using (private.in_account(id));
create policy accounts_owner_write on public.accounts for all to authenticated
  using (private.is_owner()) with check (private.is_owner());
create policy accounts_admin_rename on public.accounts for update to authenticated
  using (private.admin_of(id)) with check (private.admin_of(id));

drop policy if exists users_read on public.users;
drop policy if exists users_admin_write on public.users;
drop policy if exists users_self_update on public.users;
create policy users_read on public.users for select to authenticated using (private.in_account(account_id));
create policy users_admin_write on public.users for all to authenticated
  using (private.admin_of(account_id)) with check (private.admin_of(account_id));
create policy users_self_update on public.users for update to authenticated
  using (lower(email) = private.auth_email()) with check (lower(email) = private.auth_email());

drop trigger if exists users_protect on public.users;
create trigger users_protect before update on public.users
  for each row execute function private.protect_user_fields();

do $$
declare t text;
begin
  foreach t in array array['events','speakers','sessions','attendees','session_signups',
                           'session_types','tags','agenda_settings','documents','announcements']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_members', t);
    execute format('create policy %I on public.%I for all to authenticated
                    using (private.in_account(account_id)) with check (private.in_account(account_id))',
                   t || '_members', t);
  end loop;
end $$;

-- Self-registration stays a public RPC on purpose (signed-in users only).
create or replace function public.register_attendee(p_name text, p_phone text default '')
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := private.auth_email();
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

-- Old public helpers are no longer referenced.
drop function if exists public.protect_user_fields();
drop function if exists public.admin_of(text);
drop function if exists public.in_account(text);
drop function if exists public.is_owner();
drop function if exists public.my_account();
drop function if exists public.my_role();
drop function if exists public.auth_email();

-- The unused integrations table had a policy letting anyone read and write it.
do $$
begin
  if to_regclass('public.integrations') is not null then
    execute 'drop policy if exists allow_all on public.integrations';
    execute 'alter table public.integrations enable row level security';
  end if;
end $$;

commit;
