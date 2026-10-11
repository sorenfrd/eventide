# Eventide

An event management platform for conferences and summits. Organizers run the whole event (sessions, speakers, attendees, tracks, tickets, announcements and documents) and publish an embeddable public agenda. Speakers and attendees get their own views.

**Live demo: [eventide-amber.vercel.app](https://eventide-amber.vercel.app)**. Pick a role on the sign-in screen to explore a two-day sample event, TechForward Summit 2026. The demo data resets every night.

![Walkthrough: signing in as the organizer, the room timeline, the sessions timeline and the public agenda](docs/screenshots/demo.gif)

## What you can try

| Role | What they see |
|---|---|
| **Organizer** | Dashboard with registrations, check-in, tickets and capacity alerts; full editing of sessions, speakers and attendees; Agenda Builder with live preview and embed code; team management |
| **Editor** | Content editing without team settings |
| **Speaker** | Their own sessions and profile |
| **Attendee** | The agenda, session sign-ups and a personal schedule |

| Sessions, with list and timeline views | Public agenda, by room | Attendee schedule on a phone |
|---|---|---|
| ![Sessions list](docs/screenshots/sessions.png) | ![Public agenda by room](docs/screenshots/agenda-rooms.png) | ![Attendee schedule on mobile](docs/screenshots/attendee-mobile.png) |

## Before and after

Eventide started as a working prototype with a dark, neon-accented interface: stat cards with brightly coloured borders and numbers, spaced capital labels, coloured type badges and a green brand colour competing with the data. The redesign keeps every feature, screen and piece of data, and changes how they're presented. Both versions below show the same live demo event.

| Before | After |
|---|---|
| ![Original dashboard](docs/screenshots/before/dashboard.png) | ![Redesigned dashboard](docs/screenshots/dashboard.png) |
| ![Original sessions list](docs/screenshots/before/sessions.png) | ![Redesigned sessions list](docs/screenshots/sessions.png) |

| Before, on a phone | After, on a phone |
|---|---|
| <img src="docs/screenshots/before/attendee-mobile.png" alt="Original attendee schedule on a phone" width="300"> | <img src="docs/screenshots/attendee-mobile.png" alt="Redesigned attendee schedule on a phone" width="300"> |

What changed:

- **Colour carries meaning.** The interface is neutral, so colour only marks tracks, session types and states such as "near capacity".
- **A schedule you can see.** The dashboard leads with the room timeline instead of a list, so overlaps and gaps are visible at a glance.
- **Calmer type.** One typeface (Geist) in sentence case with tabular figures, instead of a display font and spaced capitals.
- **Light and dark themes**, and an "Explore the demo" panel that replaced the passwords printed on the sign-in screen.
- **Real data and real security underneath.** The prototype checked passwords stored in its own tables. The rebuilt version uses Supabase Auth, Row Level Security and atomic, versioned saves.

## How it's built

- **Next.js 16 and React 19.** The app is a single client-rendered page; the public agenda embed is a server route (`/api/agenda/[acctId]`) that returns standalone HTML for any host site.
- **Supabase Auth** for sign-in and registration. No passwords are stored in application tables; a person's profile is matched to their sign-in by email.
- **Row Level Security on every table.** Anonymous requests can read nothing, each client account sees only its own data, and only account admins or the platform owner can add users or change roles; a trigger stops people promoting themselves. The access-check helpers live in a private schema the API doesn't expose. See [`db/`](db).
- **Atomic saves with conflict detection.** Saving an event goes through one Postgres function, `save_event`, which replaces the event's data in a single transaction, so a failure changes nothing. Each event carries a version number, so if two people edit at once the later save is refused rather than silently overwriting the other person's work.
- **Multi-tenant.** A platform owner manages client accounts; each account runs its own events and team.
- **A demo that maintains itself.** A `pg_cron` job rebuilds the sample event nightly, so visitors can edit freely.
- **Checked on every push.** GitHub Actions runs lint and a production build, and a daily request keeps the free Supabase project from pausing.

## Design

The interface follows the conventions of tools like Stripe Dashboard, Linear and Vercel: neutral surfaces, one typeface (Geist) with tabular figures, and colour reserved for data such as tracks, session types and states. Light and dark themes come from a single set of design tokens.

![Dashboard in dark mode](docs/screenshots/dashboard-dark.png)

The one deliberate signature is the **room timeline**: each room is a row across the day and every session is a block whose width matches its real duration. It appears on the dashboard, as the Timeline view of the sessions list, and as the "By room" layout of the public agenda. The design system is documented in [`DESIGN.md`](DESIGN.md).

The timeline also holds up for large events. With dozens of parallel rooms, the dashboard shows the first eight with a "Show all" control, and the timeline adds track filters and room search. Once a day has more than ten rooms, it switches to compact rows in a bounded scroll area with a sticky time axis and room column. The public agenda's "By room" view works the same way.

![Room timeline with 31 parallel rooms, capped at eight with track filters (mock data)](docs/screenshots/large-event.png)

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase project values
npm run dev
```

The app needs a Supabase project. [`docs/supabase-setup.md`](docs/supabase-setup.md) walks through creating the sign-in users, running the SQL in `db/` in order, and the three environment variables:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The publishable (or legacy anon) key; safe in the browser because of RLS |
| `SUPABASE_SECRET_KEY` | Server-only key used by the public agenda embed |

## Project layout

```
src/app/page.jsx                     The application (all screens)
src/app/api/agenda/[acctId]/route.js Public agenda embed
src/lib/agendaRooms.js               "By room" agenda layout, shared by preview and embed
db/01-schema.sql                     Tables and Row Level Security
db/02-demo-data.sql                  Minimal demo data (superseded by 05)
db/03-hardening.sql                  Private helper schema, pinned search paths
db/04-save-event.sql                 Atomic, versioned event saves
db/05-demo-reset.sql                 Full demo content and the nightly reset job
db/06-breakout-labels.sql            Breakouts as free-text labels
```
