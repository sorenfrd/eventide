# Supabase setup

Eventide signs people in with Supabase Auth and protects every table with Row
Level Security (RLS). Passwords are never stored in Eventide's own tables.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Where to find it | Exposed to the browser? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → Data API → Project URL | Yes (safe) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API Keys → **Publishable key** (`sb_publishable_…`), or the legacy `anon` key | Yes (safe once RLS is on) |
| `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → **Secret keys** (`sb_secret_…`) | **No.** Server only, used by the public agenda embed. Never commit it or paste it anywhere public. (`SUPABASE_SERVICE_ROLE_KEY` with the legacy key also works.) |

## First-time setup

Do steps 1–3 first; they don't affect the running site. Steps 4 and 5 switch the
site over and should be done back to back, because the old code can't sign in
once the new schema is in place.

1. **Email confirmation** (Authentication → Sign In / Providers → Email → **Confirm email**):
   leave it **on** to make people verify their address when they register; they get their
   attendee profile on first sign-in. Turn it off only if you want instant demo registration.
   Supabase's built-in mailer sends only a few emails per hour; add your own SMTP under
   Authentication → Emails before real launch.
2. **Create the sign-in users**: Authentication → Users → Add user → Create new user.
   Tick **Auto Confirm User** for each:
   - `owner@eventide.io`: a strong password only you know (this account manages every client)
   - `admin@eventide.io` / `admin123`
   - `editor@eventide.io` / `editor123`
   - `attendee@eventide.io` / `attendee123`
   - `amara@quantumai.io` / `speaker123`

   The demo passwords match what the login screen shows. Change them here if you change that list.
3. **Add `SUPABASE_SECRET_KEY`** to Vercel (Production and Preview).
4. **Rebuild the database**: SQL Editor → New query → paste all of `db/01-schema.sql` → Run.
   Then a new query with `db/02-demo-data.sql` → Run, then `db/03-hardening.sql` → Run,
   then `db/04-save-event.sql` → Run,
   then `db/05-demo-reset.sql` → Run (loads the full demo and schedules a nightly reset;
   it replaces what 02 loaded, so 02 is only needed if you skip 05).
   Then `db/06-breakout-labels.sql` → Run (breakouts become free-text labels).
   The first script deletes every existing Eventide row. The RLS warning the editor shows
   for the first script is a false alarm: RLS is enabled further down the script.
5. **Deploy** the matching app code (merge to `main`).

## How saving works

Every change saves the whole event through `public.save_event`, in one transaction: it either
fully succeeds or changes nothing, and the app shows an error instead of "Saved!" when it fails.
Each event has a version number; if two people edit the same event, the later save is refused
and the app asks them to reload instead of overwriting the other person's work.

## How access works

- A signed-in person's profile is the row in `users` whose email matches their sign-in email.
  That row sets their account and role.
- To add a teammate: Team → Invite User with their email. They then use **Register here**
  on the login screen with that email and pick their own password; they keep the role you gave them.
- Anyone else who registers joins the first client account as an attendee.
- Members of an account can read and change that account's event data; the app decides which
  screens each role sees. Only admins and the owner can add users or change roles.

## GitHub integration

Supabase's GitHub integration only acts on a `supabase/` folder. These scripts live in `db/`,
so nothing runs automatically; you stay in control of when the database changes.
