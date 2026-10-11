-- Eventide: save a whole event in one all-or-nothing step.
-- Run once in the SQL Editor after db/03-hardening.sql. Safe to re-run; keeps data.
--
-- The app sends the full event (sessions, speakers, attendees, sign-ups, labels,
-- agenda settings, documents, announcements). Everything is replaced inside one
-- transaction, so a failure part-way changes nothing.
--
-- Each event carries a version number. A save must name the version it started
-- from; if someone else saved in the meantime, the save is refused (error 40001)
-- instead of silently overwriting their changes.
--
-- Runs with the caller's rights (security invoker), so Row Level Security applies.

begin;

alter table public.events add column if not exists version int not null default 0;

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

  select version into v_cur from public.events where id = p_event and account_id = p_account for update;
  if not found then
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
         coalesce((x ->> 'breakoutNum')::int, 0), coalesce((x ->> 'capacity')::int, 0),
         array(select jsonb_array_elements_text(coalesce(x -> 'speakers', '[]'))),
         array(select jsonb_array_elements_text(coalesce(x -> 'tags', '[]')))
  from jsonb_array_elements(coalesce(p_data -> 'sessions', '[]')) x;

  -- Sign-ups are removed with their attendees (on delete cascade).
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
