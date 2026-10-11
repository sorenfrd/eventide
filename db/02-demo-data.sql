-- Eventide demo content: one client account running TechForward Summit 2026.
--
-- Run once in the Supabase SQL Editor after db/01-schema.sql. It adds profiles
-- for the demo sign-ins; each one also needs a matching user under
-- Authentication > Users (same email) with the password people will type.

begin;

insert into public.accounts (id, name, created_at) values
  ('acct-owner', 'Platform Owner', now() - interval '1 minute'),
  ('acct-demo',  'TechForward Inc.', now());

insert into public.users (id, account_id, email, name, role, speaker_id) values
  ('u-owner',   'acct-owner', 'owner@eventide.io',    'Platform Owner', 'owner',    null),
  ('u-admin',   'acct-demo',  'admin@eventide.io',    'Admin User',     'admin',    null),
  ('u-editor',  'acct-demo',  'editor@eventide.io',   'Editor User',    'editor',   null),
  ('u-speaker', 'acct-demo',  'amara@quantumai.io',   'Dr. Amara Chen', 'speaker',  's1'),
  ('u-att1',    'acct-demo',  'attendee@eventide.io', 'Demo Attendee',  'attendee', null);

insert into public.events (id, account_id, name, date, end_date, location, description, ticket_types, tracks) values
  ('ev-acct-demo', 'acct-demo', 'TechForward Summit 2026', '2026-03-15', '2026-03-15',
   'Austin Convention Center, TX',
   'Annual conference exploring AI, quantum computing, and sustainable tech.',
   '[{"id":"tt-1","label":"VIP","color":"#00BE99"},{"id":"tt-2","label":"General","color":"#7B2CBF"},{"id":"tt-3","label":"Student","color":"#0096C7"}]',
   '[{"id":"tr-1","label":"Main Stage","color":"#00BE99"},{"id":"tr-2","label":"Workshop","color":"#F59E0B"},{"id":"tr-3","label":"Technical","color":"#3B82F6"}]');

insert into public.session_types (account_id, event_id, value, label, color) values
  ('acct-demo','ev-acct-demo','keynote','Keynote','#00BE99'),
  ('acct-demo','ev-acct-demo','talk','Talk','#0096C7'),
  ('acct-demo','ev-acct-demo','panel','Panel','#7B2CBF'),
  ('acct-demo','ev-acct-demo','workshop','Workshop','#2DC653'),
  ('acct-demo','ev-acct-demo','fireside','Fireside Chat','#E9C46A'),
  ('acct-demo','ev-acct-demo','break','Break / Social','#6B7280'),
  ('acct-demo','ev-acct-demo','lightning','Lightning Talk','#EF233C');

insert into public.tags (id, account_id, event_id, label, color) values
  ('tag1','acct-demo','ev-acct-demo','AI/ML','#00BE99'),
  ('tag2','acct-demo','ev-acct-demo','Design','#0096C7'),
  ('tag3','acct-demo','ev-acct-demo','Ethics','#E63946'),
  ('tag4','acct-demo','ev-acct-demo','DevOps','#2DC653'),
  ('tag5','acct-demo','ev-acct-demo','Leadership','#E9C46A');

insert into public.speakers (id, account_id, event_id, name, title, org, email, bio, color) values
  ('s1','acct-demo','ev-acct-demo','Dr. Amara Chen','Chief Research Scientist','QuantumAI Labs','amara@quantumai.io','Pioneer in quantum machine learning.','#00BE99'),
  ('s2','acct-demo','ev-acct-demo','Marcus Okafor','Senior Ethics Researcher','AI Ethics Foundation','marcus@aief.org','Author of ''Code With Conscience''.','#7B2CBF'),
  ('s3','acct-demo','ev-acct-demo','Lina Vasquez','Design Systems Director','Figma','lina@figma.com','Scalable design infrastructure leader.','#0096C7'),
  ('s4','acct-demo','ev-acct-demo','Raj Patel','VP of Engineering','CloudScale','raj@cloudscale.dev','Cloud-native developer tools.','#2DC653'),
  ('s5','acct-demo','ev-acct-demo','Sofia Müller','Head of Product','DataPipe','sofia@datapipe.io','B2B SaaS product leader.','#E63946'),
  ('s6','acct-demo','ev-acct-demo','James Wright','CTO','NeuralForge','james@neuralforge.ai','Deep learning infrastructure architect.','#F77F00');

insert into public.sessions (id, account_id, event_id, title, description, track, start_time, end_time, date, type, room, breakout_num, capacity, speaker_ids, tag_ids) values
  ('ss1','acct-demo','ev-acct-demo','Opening Keynote: The Quantum Frontier','Where quantum computing meets practical AI.','Main Stage','09:00','10:00','2026-03-15','keynote','Grand Ballroom',0,0,'{s1}','{tag1}'),
  ('ss2','acct-demo','ev-acct-demo','Ethics in the Age of AGI','Panel on responsible AI governance.','Main Stage','10:15','11:15','2026-03-15','panel','Grand Ballroom',1,0,'{s2}','{tag3}'),
  ('ss3','acct-demo','ev-acct-demo','Design Systems at Scale','Hands-on workshop for token-based design systems.','Workshop','10:15','12:15','2026-03-15','workshop','Room 201',1,6,'{s3}','{tag2}'),
  ('ss4','acct-demo','ev-acct-demo','Cloud-Native Architecture','Deep dive into microservices and serverless.','Technical','10:15','11:15','2026-03-15','talk','Room 102',1,0,'{s4}','{tag4}'),
  ('ss5','acct-demo','ev-acct-demo','Networking Lunch','Connect with attendees and speakers.','Main Stage','12:30','13:30','2026-03-15','break','Atrium',0,0,'{}','{}'),
  ('ss6','acct-demo','ev-acct-demo','Fireside Chat: Future of Work','AI''s impact on the workplace.','Main Stage','13:30','14:30','2026-03-15','fireside','Grand Ballroom',2,0,'{s1,s2}','{tag1,tag3,tag5}'),
  ('ss7','acct-demo','ev-acct-demo','Advanced Component Architecture','Building resilient component libraries.','Workshop','13:30','15:30','2026-03-15','workshop','Room 201',2,3,'{s3,s4}','{tag2,tag4}'),
  ('ss8','acct-demo','ev-acct-demo','Data Pipeline Optimization','Real-time data processing at scale.','Technical','13:30','14:30','2026-03-15','talk','Room 102',2,0,'{s5}','{tag4}'),
  ('ss9','acct-demo','ev-acct-demo','Deep Learning Infrastructure','GPU clusters, training pipelines, and model serving.','Technical','15:00','16:00','2026-03-15','talk','Room 102',0,0,'{s6}','{tag1}'),
  ('ss10','acct-demo','ev-acct-demo','Closing Panel: What''s Next','Industry leaders discuss the road ahead.','Main Stage','16:15','17:00','2026-03-15','panel','Grand Ballroom',0,0,'{s1,s2,s5,s6}','{tag1,tag5}');

insert into public.attendees (id, account_id, event_id, name, email, ticket, checked_in) values
  ('a1','acct-demo','ev-acct-demo','Jordan Patel','jordan@startup.io','VIP',true),
  ('a2','acct-demo','ev-acct-demo','Sofia M.','sofia@techberlin.de','General',false),
  ('a3','acct-demo','ev-acct-demo','Kai Tanaka','kai@devtokyo.jp','VIP',true),
  ('a4','acct-demo','ev-acct-demo','Priya Sharma','priya@uxlabs.in','General',false),
  ('a5','acct-demo','ev-acct-demo','Alex Rivera','alex@creative.co','Student',false),
  ('a6','acct-demo','ev-acct-demo','Demo Attendee','attendee@eventide.io','General',false);

insert into public.session_signups (attendee_id, session_id, account_id) values
  ('a1','ss1','acct-demo'),('a1','ss3','acct-demo'),('a1','ss6','acct-demo'),('a1','ss10','acct-demo'),
  ('a2','ss1','acct-demo'),('a2','ss2','acct-demo'),('a2','ss3','acct-demo'),('a2','ss8','acct-demo'),
  ('a3','ss1','acct-demo'),('a3','ss4','acct-demo'),('a3','ss7','acct-demo'),('a3','ss9','acct-demo'),
  ('a4','ss1','acct-demo'),('a4','ss3','acct-demo'),('a4','ss6','acct-demo'),('a4','ss7','acct-demo'),
  ('a5','ss2','acct-demo'),('a5','ss3','acct-demo'),('a5','ss6','acct-demo'),('a5','ss10','acct-demo'),
  ('a6','ss1','acct-demo'),('a6','ss7','acct-demo');

commit;
