-- Eventide demo content and nightly reset.
-- Run once in the SQL Editor after db/04-save-event.sql. Safe to re-run.
--
-- private.reset_demo() rebuilds the TechForward Inc. demo account: a two-day
-- summit with sessions, speakers, attendees, sign-ups, announcements and
-- documents. Visitors share the demo logins and can change anything, so a
-- pg_cron job restores it every night at 08:00 UTC. This script also runs the
-- reset once, replacing whatever is in the demo account now.
--
-- Only the demo account (acct-demo) is touched. Other client accounts and the
-- Platform Owner account are left alone. Sign-in passwords live in Supabase
-- Auth and are not changed.

begin;

create extension if not exists pg_cron;

create or replace function private.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare
  acct constant text := 'acct-demo';
  ev constant text := 'ev-acct-demo';
begin
  insert into public.accounts (id, name) values (acct, 'TechForward Inc.')
  on conflict (id) do update set name = excluded.name;

  -- Demo profiles: restore names and roles; remove anyone who self-registered.
  delete from public.users where account_id = acct
    and id not in ('u-admin','u-editor','u-speaker','u-att1');
  insert into public.users (id, account_id, email, name, role, speaker_id) values
    ('u-admin',   acct, 'admin@eventide.io',    'Admin User',     'admin',    null),
    ('u-editor',  acct, 'editor@eventide.io',   'Editor User',    'editor',   null),
    ('u-speaker', acct, 'amara@quantumai.io',   'Dr. Amara Chen', 'speaker',  's1'),
    ('u-att1',    acct, 'attendee@eventide.io', 'Demo Attendee',  'attendee', null)
  on conflict (id) do update set account_id = excluded.account_id, email = excluded.email,
    name = excluded.name, role = excluded.role, speaker_id = excluded.speaker_id;

  -- Events cascade to every per-event table.
  delete from public.events where account_id = acct;

  insert into public.events (id, account_id, name, date, end_date, location, description, ticket_types, tracks) values
    (ev, acct, 'TechForward Summit 2026', '2026-03-15', '2026-03-16', 'Austin Convention Center, TX',
     'Two days on applied AI, quantum computing, design systems and the infrastructure behind them.',
     '[{"id":"tt-1","label":"VIP","color":"#00BE99"},{"id":"tt-2","label":"General","color":"#7B2CBF"},{"id":"tt-3","label":"Student","color":"#0096C7"}]',
     '[{"id":"tr-1","label":"Main Stage","color":"#00BE99"},{"id":"tr-2","label":"Workshop","color":"#F59E0B"},{"id":"tr-3","label":"Technical","color":"#3B82F6"}]');

  insert into public.session_types (account_id, event_id, value, label, color) values
    (acct, ev, 'keynote',   'Keynote',        '#00BE99'),
    (acct, ev, 'talk',      'Talk',           '#0096C7'),
    (acct, ev, 'panel',     'Panel',          '#7B2CBF'),
    (acct, ev, 'workshop',  'Workshop',       '#2DC653'),
    (acct, ev, 'fireside',  'Fireside Chat',  '#E9C46A'),
    (acct, ev, 'break',     'Break / Social', '#6B7280'),
    (acct, ev, 'lightning', 'Lightning Talk', '#EF233C');

  insert into public.tags (id, account_id, event_id, label, color) values
    ('tag1', acct, ev, 'AI/ML',      '#00BE99'),
    ('tag2', acct, ev, 'Design',     '#0096C7'),
    ('tag3', acct, ev, 'Ethics',     '#E63946'),
    ('tag4', acct, ev, 'DevOps',     '#2DC653'),
    ('tag5', acct, ev, 'Leadership', '#E9C46A'),
    ('tag6', acct, ev, 'Security',   '#F77F00'),
    ('tag7', acct, ev, 'Climate',    '#3A86FF');

  insert into public.speakers (id, account_id, event_id, name, title, org, email, bio, color) values
    ('s1',  acct, ev, 'Dr. Amara Chen',   'Chief Research Scientist', 'QuantumAI Labs',       'amara@quantumai.io',     'Pioneer in quantum machine learning. Leads QuantumAI''s hybrid algorithms group.', '#00BE99'),
    ('s2',  acct, ev, 'Marcus Okafor',    'Senior Ethics Researcher', 'AI Ethics Foundation', 'marcus@aief.org',        'Author of ''Code With Conscience''. Advises public agencies on AI accountability.', '#7B2CBF'),
    ('s3',  acct, ev, 'Lina Vasquez',     'Design Systems Director',  'Figma',                'lina@figma.com',         'Scalable design infrastructure leader. Built token pipelines used by 200+ teams.', '#0096C7'),
    ('s4',  acct, ev, 'Raj Patel',        'VP of Engineering',        'CloudScale',           'raj@cloudscale.dev',     'Cloud-native developer tools. Previously ran platform engineering at two unicorns.', '#2DC653'),
    ('s5',  acct, ev, 'Sofia Müller',     'Head of Product',          'DataPipe',             'sofia@datapipe.io',      'B2B SaaS product leader focused on real-time data products.', '#E63946'),
    ('s6',  acct, ev, 'James Wright',     'CTO',                      'NeuralForge',          'james@neuralforge.ai',   'Deep learning infrastructure architect. Runs one of the largest open GPU clusters.', '#F77F00'),
    ('s7',  acct, ev, 'Dr. Elena Ruiz',   'Climate Data Lead',        'TerraMetrics',         'elena@terrametrics.org', 'Builds satellite-data models that track emissions at city scale.', '#3A86FF'),
    ('s8',  acct, ev, 'Kwame Asante',     'Staff Security Engineer',  'Fortline',             'kwame@fortline.io',      'Red-teams ML systems and writes about supply-chain security.', '#8338EC'),
    ('s9',  acct, ev, 'Hannah Lindqvist', 'Principal Designer',       'Northlight',           'hannah@northlight.se',   'Designs accessible interfaces for public services across the Nordics.', '#FF006E'),
    ('s10', acct, ev, 'Ravi Menon',       'Founder',                  'Edgeframe',            'ravi@edgeframe.dev',     'Building on-device inference for low-power hardware.', '#FB5607');

  insert into public.sessions (id, account_id, event_id, title, description, track, start_time, end_time, date, type, room, breakout_num, speaker_ids, tag_ids) values
    -- Day 1, Sunday 15 March
    ('ss1',  acct, ev, 'Opening Keynote: The Quantum Frontier', 'Where quantum computing meets practical AI, and what changes for software teams in the next five years.', 'Main Stage', '09:00','10:00','2026-03-15','keynote','Grand Ballroom',0,'{s1}','{tag1}'),
    ('ss2',  acct, ev, 'Ethics in the Age of AGI', 'Panel on responsible AI governance, audits and who gets a say.', 'Main Stage', '10:15','11:15','2026-03-15','panel','Grand Ballroom',1,'{s2,s8}','{tag3,tag6}'),
    ('ss3',  acct, ev, 'Design Systems at Scale', 'Hands-on workshop for token-based design systems. Bring a laptop.', 'Workshop', '10:15','12:15','2026-03-15','workshop','Room 201',1,'{s3}','{tag2}'),
    ('ss4',  acct, ev, 'Cloud-Native Architecture', 'Deep dive into microservices, serverless and when not to use either.', 'Technical', '10:15','11:15','2026-03-15','talk','Room 102',1,'{s4}','{tag4}'),
    ('ss5',  acct, ev, 'Networking Lunch', 'Connect with attendees and speakers. Vegetarian and vegan options available.', 'Main Stage', '12:30','13:30','2026-03-15','break','Atrium',0,'{}','{}'),
    ('ss6',  acct, ev, 'Fireside Chat: Future of Work', 'AI''s impact on the workplace, from hiring to how teams are structured.', 'Main Stage', '13:30','14:30','2026-03-15','fireside','Grand Ballroom',2,'{s1,s2}','{tag1,tag3,tag5}'),
    ('ss7',  acct, ev, 'Advanced Component Architecture', 'Building resilient component libraries that survive redesigns.', 'Workshop', '13:30','15:30','2026-03-15','workshop','Room 201',2,'{s3,s4}','{tag2,tag4}'),
    ('ss8',  acct, ev, 'Data Pipeline Optimization', 'Real-time data processing at scale, with a live load test.', 'Technical', '13:30','14:30','2026-03-15','talk','Room 102',2,'{s5}','{tag4}'),
    ('ss9',  acct, ev, 'Deep Learning Infrastructure', 'GPU clusters, training pipelines and model serving on a budget.', 'Technical', '15:00','16:00','2026-03-15','talk','Room 102',0,'{s6}','{tag1}'),
    ('ss10', acct, ev, 'Closing Panel: What''s Next', 'Industry leaders discuss the road ahead.', 'Main Stage', '16:15','17:00','2026-03-15','panel','Grand Ballroom',0,'{s1,s2,s5,s6}','{tag1,tag5}'),
    -- Day 2, Monday 16 March
    ('ss11', acct, ev, 'Day 2 Keynote: Measuring the Planet', 'How satellite data and machine learning track emissions city by city.', 'Main Stage', '09:00','10:00','2026-03-16','keynote','Grand Ballroom',0,'{s7}','{tag7,tag1}'),
    ('ss12', acct, ev, 'Securing the ML Supply Chain', 'Poisoned datasets, model theft and the controls that actually help.', 'Technical', '10:15','11:15','2026-03-16','talk','Room 102',1,'{s8}','{tag6,tag1}'),
    ('ss13', acct, ev, 'Accessible by Default', 'Designing public-service interfaces that work for everyone, first time.', 'Main Stage', '10:15','11:15','2026-03-16','talk','Grand Ballroom',1,'{s9}','{tag2}'),
    ('ss14', acct, ev, 'Prototyping On-Device AI', 'Workshop: ship a small model to a low-power board in two hours.', 'Workshop', '10:15','12:15','2026-03-16','workshop','Room 201',1,'{s10}','{tag1,tag4}'),
    ('ss15', acct, ev, 'Lightning Talks', 'Six five-minute talks from attendees. Sign up at the registration desk.', 'Main Stage', '11:30','12:15','2026-03-16','lightning','Grand Ballroom',0,'{}','{}'),
    ('ss16', acct, ev, 'Lunch & Demo Floor', 'Lunch with live demos from sponsors and community projects.', 'Main Stage', '12:30','13:30','2026-03-16','break','Atrium',0,'{}','{}'),
    ('ss17', acct, ev, 'Building Teams That Ship', 'Fireside on hiring, leveling and keeping senior engineers.', 'Main Stage', '13:30','14:30','2026-03-16','fireside','Grand Ballroom',2,'{s4,s5}','{tag5}'),
    ('ss18', acct, ev, 'Climate Models in Production', 'From research notebook to a service that runs every hour.', 'Technical', '13:30','14:30','2026-03-16','talk','Room 102',2,'{s7,s6}','{tag7,tag4}'),
    ('ss19', acct, ev, 'Design Critique Clinic', 'Bring a screen, get feedback from senior designers.', 'Workshop', '13:30','15:00','2026-03-16','workshop','Room 201',2,'{s9,s3}','{tag2}'),
    ('ss20', acct, ev, 'Closing Keynote: Responsible Speed', 'Moving fast without breaking trust.', 'Main Stage', '15:30','16:30','2026-03-16','keynote','Grand Ballroom',0,'{s2}','{tag3,tag5}');

  insert into public.attendees (id, account_id, event_id, name, email, ticket, checked_in) values
    ('a1',  acct, ev, 'Jordan Patel',     'jordan@startup.io',      'VIP',     true),
    ('a2',  acct, ev, 'Sofia M.',         'sofia@techberlin.de',    'General', false),
    ('a3',  acct, ev, 'Kai Tanaka',       'kai@devtokyo.jp',        'VIP',     true),
    ('a4',  acct, ev, 'Priya Sharma',     'priya@uxlabs.in',        'General', true),
    ('a5',  acct, ev, 'Alex Rivera',      'alex@creative.co',       'Student', false),
    ('a6',  acct, ev, 'Demo Attendee',    'attendee@eventide.io',   'General', false),
    ('a7',  acct, ev, 'Maya Goldberg',    'maya@brightpath.io',     'General', true),
    ('a8',  acct, ev, 'Tomás Herrera',    'tomas@lumen.mx',         'General', false),
    ('a9',  acct, ev, 'Aisha Bello',      'aisha@nexa.ng',          'VIP',     true),
    ('a10', acct, ev, 'Liam O''Connor',   'liam@harbour.ie',        'General', false),
    ('a11', acct, ev, 'Chen Wei',         'chen@finlo.sg',          'General', true),
    ('a12', acct, ev, 'Fatima Zahra',     'fatima@atlasdev.ma',     'Student', true),
    ('a13', acct, ev, 'Noah Schmidt',     'noah@kraftwerk.de',      'General', false),
    ('a14', acct, ev, 'Grace Kim',        'grace@seoulsoft.kr',     'VIP',     false),
    ('a15', acct, ev, 'Diego Santos',     'diego@ondaware.br',      'General', true),
    ('a16', acct, ev, 'Ingrid Larsen',    'ingrid@fjordtech.no',    'General', false),
    ('a17', acct, ev, 'Samuel Adeyemi',   'samuel@kora.africa',     'Student', false),
    ('a18', acct, ev, 'Olivia Brown',     'olivia@meadow.co.uk',    'General', true),
    ('a19', acct, ev, 'Arjun Nair',       'arjun@quanta.in',        'General', false),
    ('a20', acct, ev, 'Zoe Martin',       'zoe@petitlab.fr',        'Student', true),
    ('a21', acct, ev, 'Ethan Clarke',     'ethan@ridgeline.ca',     'General', false),
    ('a22', acct, ev, 'Hana Sato',        'hana@kumo.jp',           'VIP',     true),
    ('a23', acct, ev, 'Lucas Rossi',      'lucas@vela.it',          'General', false),
    ('a24', acct, ev, 'Amelia Novak',     'amelia@lipa.cz',         'General', false);

  -- Spread sign-ups deterministically (about a third of sessions per attendee),
  -- skipping meal breaks, then give the demo attendee a sensible schedule.
  insert into public.session_signups (attendee_id, session_id, account_id)
  select a.id, s.id, acct
  from public.attendees a cross join public.sessions s
  where a.event_id = ev and s.event_id = ev and s.type <> 'break' and a.id <> 'a6'
    and abs(hashtext(a.id || ':' || s.id)) % 100 < 34;
  insert into public.session_signups (attendee_id, session_id, account_id) values
    ('a6','ss1',acct),('a6','ss3',acct),('a6','ss6',acct),('a6','ss11',acct),('a6','ss13',acct),('a6','ss17',acct)
  on conflict do nothing;

  -- Workshops have limited seats; leave one full and one nearly full.
  update public.sessions s set capacity = c.n
  from (select session_id, count(*)::int n from public.session_signups group by session_id) c
  where s.id = c.session_id and s.id = 'ss3';
  update public.sessions s set capacity = c.n + 2
  from (select session_id, count(*)::int n from public.session_signups group by session_id) c
  where s.id = c.session_id and s.id in ('ss7','ss14');
  update public.sessions set capacity = 40 where id = 'ss19';

  insert into public.announcements (id, account_id, event_id, title, body, author, pinned, created_at) values
    ('n1', acct, ev, 'Welcome to TechForward Summit 2026', 'Registration opens at 8:00 in the Atrium. Badges are printed on arrival.', 'Admin User', true,  now() - interval '2 days'),
    ('n2', acct, ev, 'Design Systems at Scale is full', 'The Room 201 workshop has reached capacity. A recording will be shared afterwards.', 'Editor User', false, now() - interval '1 day'),
    ('n3', acct, ev, 'Lightning talk sign-ups are open', 'Six five-minute slots on Monday at 11:30. Sign up at the registration desk.', 'Admin User', false, now() - interval '3 hours');

  insert into public.documents (id, account_id, event_id, name, url, type, session_id, uploaded_by, created_at) values
    ('d1', acct, ev, 'Venue map and room guide', 'https://example.com/techforward/venue-map.pdf', 'link', null,  'Admin User',     now() - interval '3 days'),
    ('d2', acct, ev, 'The Quantum Frontier (slides)', 'https://example.com/techforward/quantum-frontier.pdf', 'link', 'ss1', 'Dr. Amara Chen', now() - interval '1 day'),
    ('d3', acct, ev, 'Workshop setup checklist', 'https://example.com/techforward/workshop-setup.pdf', 'link', 'ss3', 'Editor User', now() - interval '1 day');

  insert into public.agenda_settings (account_id, event_id) values (acct, ev);
end $$;

revoke all on function private.reset_demo() from public, anon, authenticated;

-- Nightly reset at 08:00 UTC (early morning across the Americas).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'eventide-demo-reset') then
    perform cron.unschedule('eventide-demo-reset');
  end if;
  perform cron.schedule('eventide-demo-reset', '0 8 * * *', 'select private.reset_demo()');
end $$;

select private.reset_demo();

commit;
