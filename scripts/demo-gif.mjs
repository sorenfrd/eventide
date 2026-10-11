// Records the README walkthrough from the live site (read-only), as a .webm in outDir.
// Convert it to the GIF with:
//   ffmpeg -ss 0.8 -i <video>.webm -vf "fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" -loop 0 docs/screenshots/demo.gif
// Usage: node scripts/demo-gif.mjs <outDir>
import { SITE, launch, watchWrites } from './_browser.mjs';
const D = process.argv[2] || '.';

(async () => {
  const b = await launch(); const writes = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', recordVideo: { dir: D, size: { width: 1280, height: 800 } } });
  const p = await ctx.newPage(); watchWrites(p, writes);
  const pause = (ms) => p.waitForTimeout(ms);
  await p.goto(SITE, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); await pause(1800);
  await p.hover('.demo-row:has(.dr-role:text-is("Organizer"))'); await pause(500);
  await p.click('.demo-row:has(.dr-role:text-is("Organizer"))'); await p.waitForSelector('.stats', { timeout: 30000 }); await pause(2600);
  await p.locator('section[aria-labelledby="rt-h"]').scrollIntoViewIfNeeded(); await p.mouse.wheel(0, 260); await pause(1800);
  await p.click('button:has-text("Mon, Mar 16")'); await pause(1800);
  await p.click('button:has-text("Sun, Mar 15")'); await pause(800);
  await p.click('.ni:has-text("Sessions")'); await pause(1800);
  await p.click('.tab:has-text("Timeline")'); await pause(3200);
  await p.click('.ni:has-text("Agenda Builder")'); await pause(1500);
  await p.click('.tab:has-text("Layout")'); await pause(1500);
  await p.click('button:has-text("By room")'); await pause(4500);
  await ctx.close(); await b.close(); console.log('done; writes:', writes);
})();
