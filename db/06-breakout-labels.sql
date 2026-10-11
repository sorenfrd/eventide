-- Eventide: breakouts become free-text labels ("2", "A", "Track B").
-- Run once in the SQL Editor after db/05-demo-reset.sql. Safe to re-run; keeps data.
--
-- Converts sessions.breakout_num from a number to text (0 becomes empty, meaning
-- no breakout) and updates save_event so an empty registration limit or breakout
-- saves cleanly.

begin;

do $$
begin
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'sessions' and column_name = 'breakout_num') <> 'text' then
    alter table public.sessions alter column breakout_num drop default;
    alter table public.sessions alter column breakout_num type text
      using case when breakout_num is null or breakout_num = 0 then '' else breakout_num::text end;
    alter table public.sessions alter column breakout_num set default '';
  end if;
end $$;
update public.sessions set breakout_num = '' where breakout_num = '0';

-- Older inserts (including the nightly demo reset) may still write 0 for "no breakout".
create or replace function private.blank_zero_breakout() returns trigger
language plpgsql set search_path = '' as $f$
begin
  if new.breakout_num is null or trim(new.breakout_num) = '0' then new.breakout_num := ''; end if;
  return new;
end $f$;
drop trigger if exists sessions_blank_zero_breakout on public.sessions;
create trigger sessions_blank_zero_breakout before insert or update on public.sessions
  for each row execute function private.blank_zero_breakout();

-- Same function as db/04-save-event.sql, with text breakouts and tolerant numbers.
create or replace function public.save_event(p_account text, p_event text, p_version int, p_data jsonb)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_cur int;
  v_new int;
  e jsonb := coalesce(p_data -> 'event', '{}');
begin
  if not private.in_account(p_account) then
    raise exception 'You do not have access to this account' using errcode = '42501';
  end if;

  -- Lock the event row, then read its version. (Written without SELECT ... INTO so
  -- the Supabase editor doesn't mistake it for creating a table.)
  perform 1 from public.events where id = p_event and account_id = p_account for update;
  v_cur := (select version from public.events where id = p_event and account_id = p_account);
  if v_cur is null then
    insert into public.events (id, account_id) values (p_event, p_account);
    v_cur := 0;
  elsif p_version is not null and p_version <> v_cur then
    raise exception 'This event was changed by someone else' using errcode = '40001';
  end if;
  v_new := v_cur + 1;

  update public.events set
    name = coalesce(e ->> 'name', ''),
    date = nullif(e ->> 'date', '')::date,
    end_date = nullif(e ->> 'endDate', '')::date,
    location = coalesce(e ->> 'location', ''),
    description = coalesce(e ->> 'description', ''),
    ticket_types = coalesce(p_data -> 'ticketTypes', '[]'),
    tracks = coalesce(p_data -> 'tracks', '[]'),
    version = v_new
  where id = p_event;

  delete from public.speakers where event_id = p_event;
  insert into public.speakers (id, account_id, event_id, name, title, org, email, bio, photo, color, social)
  select x ->> 'id', p_account, p_event, coalesce(x ->> 'name', ''), coalesce(x ->> 'title', ''),
         coalesce(x ->> 'org', ''), coalesce(x ->> 'email', ''), coalesce(x ->> 'bio', ''),
         x ->> 'photo', coalesce(x ->> 'color', '#71717A'), coalesce(x -> 'social', '{}')
  from jsonb_array_elements(coalesce(p_data -> 'speakers', '[]')) x;

  delete from public.sessions where event_id = p_event;
  insert into public.sessions (id, account_id, event_id, title, description, track, start_time, end_time,
                               date, type, room, breakout_num, capacity, speaker_ids, tag_ids)
  select x ->> 'id', p_account, p_event, coalesce(x ->> 'title', ''), coalesce(x ->> 'description', ''),
         coalesce(x ->> 'track', ''), nullif(x ->> 'startTime', '')::time, nullif(x ->> 'endTime', '')::time,
         nullif(x ->> 'date', '')::date, coalesce(nullif(x ->> 'type', ''), 'talk'), coalesce(x ->> 'room', ''),
         case when coalesce(trim(x ->> 'breakoutNum'), '') in ('', '0') then '' else trim(x ->> 'breakoutNum') end,
         coalesce(nullif(regexp_replace(coalesce(x ->> 'capacity', ''), '[^0-9]', '', 'g'), '')::int, 0),
         array(select jsonb_array_elements_text(coalesce(x -> 'speakers', '[]'))),
         array(select jsonb_array_elements_text(coalesce(x -> 'tags', '[]')))
  from jsonb_array_elements(coalesce(p_data -> 'sessions', '[]')) x;

  delete from public.attendees where event_id = p_event;
  insert into public.attendees (id, account_id, event_id, name, email, phone, ticket, checked_in)
  select x ->> 'id', p_account, p_event, coalesce(x ->> 'name', ''), coalesce(x ->> 'email', ''),
         coalesce(x ->> 'phone', ''), coalesce(nullif(x ->> 'ticket', ''), 'General'),
         coalesce((x ->> 'checkedIn')::boolean, false)
  from jsonb_array_elements(coalesce(p_data -> 'attendees', '[]')) x;
  insert into public.session_signups (attendee_id, session_id, account_id)
  select distinct x ->> 'id', s, p_account
  from jsonb_array_elements(coalesce(p_data -> 'attendees', '[]')) x,
       jsonb_array_elements_text(coalesce(x -> 'signups', '[]')) s;

  delete from public.session_types where event_id = p_event;
  insert into public.session_types (id, account_id, event_id, value, label, color)
  select coalesce(x ->> 'id', gen_random_uuid()::text), p_account, p_event, x ->> 'value',
         coalesce(x ->> 'label', ''), coalesce(x ->> 'color', '#71717A')
  from jsonb_array_elements(coalesce(p_data -> 'sTypes', '[]')) x;

  delete from public.tags where event_id = p_event;
  insert into public.tags (id, account_id, event_id, label, color)
  select coalesce(x ->> 'id', gen_random_uuid()::text), p_account, p_event,
         coalesce(x ->> 'label', ''), coalesce(x ->> 'color', '#71717A')
  from jsonb_array_elements(coalesce(p_data -> 'tags', '[]')) x;

  insert into public.agenda_settings (account_id, event_id, colors, layout, features)
  values (p_account, p_event, coalesce(p_data -> 'aC', '{}'), coalesce(p_data -> 'aL', '{}'), coalesce(p_data -> 'aF', '{}'))
  on conflict (event_id) do update
    set colors = excluded.colors, layout = excluded.layout, features = excluded.features;

  delete from public.documents where event_id = p_event;
  insert into public.documents (id, account_id, event_id, name, url, type, session_id, uploaded_by, created_at)
  select x ->> 'id', p_account, p_event, coalesce(x ->> 'name', ''), coalesce(x ->> 'url', ''),
         coalesce(nullif(x ->> 'type', ''), 'link'), x ->> 'sessionId', coalesce(x ->> 'uploadedBy', ''),
         coalesce((x ->> 'createdAt')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_data -> 'documents', '[]')) x;

  delete from public.announcements where event_id = p_event;
  insert into public.announcements (id, account_id, event_id, title, body, author, pinned, created_at)
  select x ->> 'id', p_account, p_event, coalesce(x ->> 'title', ''), coalesce(x ->> 'body', ''),
         coalesce(x ->> 'author', ''), coalesce((x ->> 'pinned')::boolean, false),
         coalesce((x ->> 'createdAt')::timestamptz, now())
  from jsonb_array_elements(coalesce(p_data -> 'announcements', '[]')) x;

  return v_new;
end $$;

revoke all on function public.save_event(text, text, int, jsonb) from public, anon;
grant execute on function public.save_event(text, text, int, jsonb) to authenticated;

commit;
