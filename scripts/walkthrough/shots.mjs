// Records the walkthrough shots from the local app against the mock database.
// Usage: node scripts/walkthrough/shots.mjs <workDir>   (needs <workDir>/seed.json from seed.py)
// Read-only: the mock accepts writes in memory; p.writes lists them for the record.
import { open, clickOn, sleep, record, place } from './lib.mjs';
const W = process.argv[2] || '.';
const { b, p } = await open({ seed: `${W}/seed.json` });
const nav = (t) => p.locator('nav .ni', { hasText: t }).first();
const M = p.locator('main');
const shot = (name, fn) => record(p, `${W}/${name}`, fn);

// A: dashboard, room timeline, switch day.
await place(p, 2380, 1540); await sleep(600);
await shot('A', async () => {
  await sleep(500);
  await clickOn(p, M.getByText('Mon, Mar 16'), 1100, .5, .55, 150); await sleep(1500);
});

// B: sessions list, open a session for editing. The zoom doubles the editor's 88vh
// max-height, so for the recording it is capped at the real viewport.
await p.addStyleTag({ content: '.moc{max-height:44vh!important}' });
await clickOn(p, nav('Sessions'), 700); await sleep(900);
await shot('B', async () => {
  await sleep(400);
  await clickOn(p, M.locator('.srow', { hasText: 'Design Systems at Scale' }).first(), 900, .3, .5, 150);
  await sleep(2000);
});
await p.keyboard.press('Escape'); await sleep(400);

// C: Agenda Builder colour presets: Midnight, back to Eventide, then Night (the rest of the shots stay on Night).
await clickOn(p, nav('Agenda Builder'), 700); await sleep(1200);
await shot('C', async () => {
  await sleep(500);
  await clickOn(p, M.getByText('midnight', { exact: true }), 900, .5, .6, 150); await sleep(1300);
  await clickOn(p, M.getByText('eventide', { exact: true }), 600, .5, .6, 150); await sleep(1200);
  await clickOn(p, M.getByText('night', { exact: true }), 600, .5, .6, 150); await sleep(1400);
});

// D: layout on the agenda itself: glass cards, sharp corners, then compact and spacious density.
await shot('D', async () => {
  await sleep(300);
  await clickOn(p, M.getByText('Layout', { exact: true }), 700, .5, .5, 120); await sleep(700);
  await clickOn(p, M.getByText('Glass', { exact: true }), 700, .5, .6, 150); await sleep(1300);
  await clickOn(p, M.getByText('Sharp', { exact: true }), 600, .5, .6, 150); await sleep(1300);
  await clickOn(p, M.getByRole('button', { name: 'Compact' }), 600, .5, .6, 150); await sleep(1200);
  await clickOn(p, M.getByRole('button', { name: 'Spacious' }), 500, .5, .6, 150); await sleep(1500);
});

// E: the feature toggles, then the live embed code.
await shot('E', async () => {
  await sleep(300);
  await clickOn(p, M.getByText('Features', { exact: true }), 700, .5, .5, 120); await sleep(1100);
  await clickOn(p, M.getByText('Embed', { exact: true }).first(), 800, .5, .5, 120); await sleep(1000);
  await clickOn(p, M.getByRole('button', { name: /Copy Embed Code/ }), 800, .5, .5, 150); await sleep(1400);
});

// F: sign out, enter as the attendee, sign up for a session, see the schedule.
await p.getByRole('button', { name: 'Sign Out' }).click(); await sleep(900);
await p.evaluate(() => document.fonts.ready);
await p.evaluate(() => scrollTo(0, 800)); // centre the sign-in shell (zoom doubles its 100vh)
await place(p, 1800, 1500); await sleep(300);
await shot('F', async () => {
  await sleep(500);
  await clickOn(p, p.getByRole('button', { name: /^Attendee/ }), 900, .5, .5, 150);
  await p.locator('main .pt').first().waitFor(); await p.evaluate(() => scrollTo(0, 0)); await sleep(1100);
  await clickOn(p, nav('Browse Sessions'), 800); await sleep(1000);
  const card = M.locator('.card', { hasText: 'Ethics in the Age of AGI' }).first();
  await clickOn(p, card.getByRole('button', { name: /Sign Up/i }), 900, .5, .5, 150); await sleep(1200);
  await clickOn(p, nav('My Schedule'), 800); await sleep(1800);
});
console.log('writes the mock absorbed (none reach a real database):', p.writes);
await b.close();
