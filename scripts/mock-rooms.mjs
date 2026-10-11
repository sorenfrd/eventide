// Fills the demo event with a mock 31-room day, in the browser only, to check how
// the timeline handles large events. Nothing is sent to the database: session reads
// are answered with mock rows, and any write is reported.
// Usage: node scripts/mock-rooms.mjs [outDir]         (screenshot of the capped dashboard)
//        SITE_URL=http://localhost:3000 node scripts/mock-rooms.mjs /tmp/out
import { SITE, launch, enterAs, watchWrites } from './_browser.mjs';
const O = process.argv[2] || 'docs/screenshots';

const tracks = ['Main Stage', 'Workshop', 'Technical'];
const words = [['Scaling', 'Designing', 'Securing', 'Shipping', 'Measuring'], ['APIs', 'Teams', 'Models', 'Pipelines', 'Interfaces']];
const rows = [];
for (let i = 1; i <= 31; i++) {
  const room = i === 1 ? 'Grand Ballroom' : `Breakout ${i - 1}`;
  [['10:15', '11:15'], ['13:30', '15:00'], ['15:30', '16:15']].forEach(([a, b], k) => rows.push({
    id: `m${i}-${k}`, account_id: 'acct-demo', event_id: 'ev-acct-demo',
    title: `${words[0][(i + k) % 5]} ${words[1][(i * 3 + k) % 5]}`, description: '', track: tracks[i % 3],
    start_time: `${a}:00`, end_time: `${b}:00`, date: '2026-03-15', type: 'talk', room,
    breakout_num: String(i), capacity: 0, speaker_ids: [], tag_ids: [],
  }));
}

(async () => {
  const b = await launch(SITE); const writes = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); watchWrites(p, writes);
  await p.route(/rest\/v1\/sessions\?/, (r) => r.request().method() === 'GET'
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }) : r.continue());
  await enterAs(p, 'Organizer', SITE);
  const sec = p.locator('section[aria-labelledby="rt-h"]');
  await sec.screenshot({ path: `${O}/large-event.png` });
  await p.click('button:has-text("Show all")'); await p.waitForTimeout(400);
  const rowsShown = await p.locator('section[aria-labelledby="rt-h"] .rt-row').count();
  await b.close(); console.log({ rowsAfterShowAll: rowsShown, writes });
})();
