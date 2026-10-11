// Recaptures the README screenshots from the live site (read-only).
// Usage: node scripts/screenshots.mjs [outDir]   (default docs/screenshots)
import { SITE, launch, enterAs, watchWrites } from './_browser.mjs';
const O = process.argv[2] || 'docs/screenshots';

(async () => {
  const b = await launch(); const writes = [];
  let ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  let p = await ctx.newPage(); watchWrites(p, writes);
  await p.goto(SITE, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: `${O}/login.png` });
  await enterAs(p, 'Organizer'); await p.screenshot({ path: `${O}/dashboard.png` });
  await p.click('.ni:has-text("Sessions")'); await p.waitForTimeout(800); await p.screenshot({ path: `${O}/sessions.png` });
  await p.click('.ni:has-text("Agenda Builder")'); await p.waitForTimeout(1000);
  await p.click('.tab:has-text("Layout")'); await p.click('button:has-text("By room")'); await p.waitForTimeout(500);
  const html = await p.evaluate(() => document.querySelector('.af iframe').srcdoc);
  const q = await ctx.newPage(); await q.setViewportSize({ width: 1200, height: 820 });
  await q.setContent(html, { waitUntil: 'networkidle' }); await q.evaluate(() => document.fonts.ready);
  await q.screenshot({ path: `${O}/agenda-rooms.png` });
  await ctx.close();

  ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p = await ctx.newPage(); watchWrites(p, writes); await enterAs(p, 'Attendee');
  await p.screenshot({ path: `${O}/attendee-mobile.png` }); await ctx.close();

  ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  p = await ctx.newPage(); watchWrites(p, writes); await enterAs(p, 'Organizer');
  await p.screenshot({ path: `${O}/dashboard-dark.png` }); await ctx.close();

  await b.close(); console.log('done; writes:', writes);
})();
