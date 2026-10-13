# Scripts

Browser scripts for checking the live demo and recapturing the README media. They need
Playwright: `npm i -D playwright` and `npx playwright install chromium`. Set `SITE_URL` to
point them at a local server (`SITE_URL=http://localhost:3000`); the default is the live site.

| Script | Writes to the database? | What it does |
|---|---|---|
| `screenshots.mjs` | No | Recaptures `docs/screenshots/*.png` |
| `mock-rooms.mjs` | No | Shows a mock 31-room day (browser only) and captures `large-event.png` |
| `demo-gif.mjs` | No | Records the walkthrough video; the ffmpeg line in the file turns it into `demo.gif` |
| `live-save-test.mjs` | **Yes**, then cleans up | Creates, reloads and deletes a test session to prove saving works |
| `walkthrough/` | No (runs against a mock) | Records the marketing site's walkthrough video from a local build; see its README |

The read-only scripts report any write request they see; the list should always be empty.
