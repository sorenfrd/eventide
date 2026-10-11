# How the redesign happened

A record of the decisions behind the Eventide redesign: what was considered, what was chosen and why. It's the raw material for a portfolio case study. Soren directed the work; it was built with Claude Code (a coding agent), using the Impeccable design plugin for direction-setting and review.

## Starting point

Eventide was a working prototype built in the same repo:

- **Interface:** a dark, neon-accented UI (teal brand colour, bright stat cards, spaced capital labels, a display typeface).
- **Data and sign-in:** sample data was hard-coded in the page, the sign-in screen listed every demo password, and passwords were checked against a column in the app's own tables.
- **Code:** almost the whole app was one file, `src/app/page.jsx`.

The brief: redesign it for a portfolio, keeping every feature, every piece of data and all the copy, on desktop and phone. The priority screens were the login, the organizer dashboard, sessions and the public agenda.

## Direction

- **Several visual directions were explored first,** including distinctive "themed world" options. Soren rejected them as looking worse than the most conventional option, and chose the category standard instead.
- **Benchmarks:** Stripe Dashboard, Luma and Vercel. That means neutral surfaces, one typeface (Geist), tabular figures, and colour reserved for data.
- **One deliberate signature, the room timeline.** Each room is a row across the day, and every session is a block whose width matches its real duration. It answers the organizer's real question ("what's happening where, right now?") better than a list.
- **No mockup phase.** Soren chose to build directly in the real app to save time and credits (about $170 of cloud credits).
- **Dark mode was added at Soren's request.** It was cheap because every colour already came from one set of tokens.

## Decisions driven by Soren's feedback

- **"Data should absolutely not be hard coded."** An early version still fell back to sample data. Logging in as the owner made data flash and then disappear, and an error could look the same as an empty event. All sample data was removed. Everything now loads from Supabase, with a real loading state and a paused-saving state if a load fails.
- **The owner account must be private.** It was removed from the public demo list, and the demo sign-in became one-click role buttons instead of printed passwords.
- **Keep real authentication** for future development, with test accounts for the demo. Sign-in moved to Supabase Auth, with Row Level Security on every table, and access-check helpers moved into a private database schema after a security-advisor review.
- **"Fix saving."** Saves became one transactional database function with version checks. If two people edit at once, the later save is refused instead of silently overwriting the first person's work, and failures show a real error instead of "Saved!".
- **Input bug found by Soren:** Breakout and Registration Limit started at 0 and couldn't be cleared, and breakouts aren't always numbers. Breakout became a free-text label ("2", "A", "Track B"). An empty registration limit now means unlimited. The rest of the platform was checked for similar inputs.
- **"What about 30+ rooms at once?"** Soren had run events with more than 30 parallel breakouts. The timeline gained:
  - track filters and room search;
  - an 8-room cap on the dashboard, with a "Show all" button;
  - compact rows in a scroll box with a sticky time axis and room column;
  - natural room ordering, so Room 2 comes before Room 10.

  It was tested with a mock 31-room day before Soren saw it, and the public agenda got the same treatment.

## Portfolio polish

- **The demo maintains itself.** A one-click demo panel, a fuller two-day sample event, and a nightly database reset, so visitors can edit freely.
- **Sharing:** link-preview images that use the bundled Geist font.
- **README:** a case study with a demo GIF and before-and-after screenshots of the same live data.
- **Review:** a design reviewer pass ended with "ship with fixes". The fixes applied:
  - inset for the sticky room column;
  - the now marker no longer covers the hour label;
  - two-line titles in busy views;
  - long words wrap instead of being clipped;
  - a minimum hour width on the public agenda.
- **Quality checks:** CI runs lint and a production build, and a daily request keeps the free database awake. The 7 lint errors that existed before this work were fixed. The recording for the demo GIF caught an empty-dashboard flash on sign-in, which was fixed.

## Process notes worth telling

- **Verify against the real thing.** Every change was checked in a real browser against live data, including a live save round trip (create, reload, delete). Read-only captures logged any write attempt to prove they changed nothing.
- **Database changes were tested before running.** Each SQL script ran in a local Postgres emulator with the security rules in place before Soren ran it on the live project.
- **Two snags worth knowing:**
  - The Supabase SQL editor misread `SELECT ... INTO` inside a function as creating a table, and offered to add security rules that broke the script. The script was rewritten to avoid it.
  - A copied preview cut the file off at 99 lines. The fix was pasting the full SQL directly.

## Where it could go next

See [`HANDOFF.md`](HANDOFF.md). The main paused item is splitting `page.jsx` into components.
