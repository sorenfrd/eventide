# Walkthrough video

Makes the walkthrough on the marketing site (`eventide-marketing/img/walkthrough.mp4` and
`walkthrough-still.webp`) from a local build, so it can be recorded anywhere, including
sandboxes that cannot reach the live site. Nothing touches the real database: the app runs
against a fake Supabase in the browser, filled from the demo rows in `db/05-demo-reset.sql`.

Needs Playwright (global install or `npm i -D playwright`), ffmpeg, and Python 3 with
numpy and Pillow.

1. **Seed:** `python3 scripts/walkthrough/seed.py > /tmp/walk/seed.json`
2. **Build and serve** with placeholder keys. The values only have to exist; every request
   to `mock.supabase.co` is answered by `mock.mjs`.
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=x npm run build
   NEXT_PUBLIC_SUPABASE_URL=https://mock.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=x npx next start -p 3000
   ```
   Use the production server: the dev server draws its tools badge into the recording.
3. **Record:** `node scripts/walkthrough/shots.mjs /tmp/walk`. The local build is served under
   `https://eventide-amber.vercel.app` inside the browser, so the embed code reads as it does
   in production. The page runs at 2560x1600 with CSS zoom 2 for a sharp 2x source, and each
   shot saves screencast frames plus the pointer path. The attendee's sign-up goes to the
   mock; the script prints the writes it absorbed.
4. **Composite:** `python3 scripts/walkthrough/composite.py /tmp/walk /tmp/walk/walkthrough.mp4 27`
   draws the cursor, moves the camera only while the cursor travels and holds it still otherwise, crossfades the shots (the last wraps into the first)
   and encodes h264 High 4.0 at 30 fps, 1280x800.
5. **Still:** `ffmpeg -ss 25.0 -i walkthrough.mp4 -frames:v 1 still.png`, saved as webp at quality 82.

The shots, in order: the dashboard switching days; the sessions list opening a session
for editing; the Agenda Builder's colour presets (Midnight, Eventide, Night); its layout (glass cards, sharp corners, compact then spacious density); the
feature toggles and the live embed code; then the attendee signing in, registering for a
session and seeing it on their schedule.
