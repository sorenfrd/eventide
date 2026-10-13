// Shared recorder: opens the local app against the mock, moves a logged cursor
// and saves CDP screencast frames per shot. Adapted from eventide-marketing/scripts/walkthrough.
import fs from 'fs';
import { createRequire } from 'module';
import { makeMock } from './mock.mjs';
const require = createRequire(import.meta.url);
const { chromium } = (() => { try { return require('playwright'); } catch { return require('/opt/node22/lib/node_modules/playwright'); } })();

// The local build is served under the live site's origin so embed URLs read as they do in production.
export const LOCAL = process.env.SITE_URL || 'http://localhost:3000';
export const SITE = 'https://eventide-amber.vercel.app';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open({ role = 'Organizer', seed, colorScheme = 'dark' } = {}) {
  const b = await chromium.launch({ args: ['--force-color-profile=srgb', '--hide-scrollbars'] });
  // The screencast captures CSS pixels, so the page runs at 2560x1600 with CSS zoom 2 for a sharp 2x source.
  // Zoom doubles vh units, so pages taller than the viewport are scrolled into place before each shot.
  const ctx = await b.newContext({ viewport: { width: 2560, height: 1600 }, deviceScaleFactor: 1, colorScheme });
  await ctx.addInitScript(() => { if (window !== window.top) return; const z = () => { document.documentElement.style.zoom = '2'; }; if (document.documentElement) z(); addEventListener('DOMContentLoaded', z); });
  const p = await ctx.newPage();
  p.writes = [];
  p.on('request', (r) => { if (/supabase\.co\/rest/.test(r.url()) && !['GET', 'HEAD', 'OPTIONS'].includes(r.method())) p.writes.push(`${r.method()} ${r.url()}`); });
  if (seed) await ctx.route(/mock\.supabase\.co/, makeMock(seed));
  await ctx.route((u) => u.origin === SITE, async (route) => {
    const r = route.request(); const url = LOCAL + r.url().slice(SITE.length);
    const res = await ctx.request.fetch(url, { method: r.method(), headers: { ...r.headers(), host: 'localhost:3000' }, data: r.postDataBuffer() || undefined, maxRedirects: 0 });
    await route.fulfill({ response: res });
  });
  await p.goto(SITE, { waitUntil: 'networkidle' });
  await enter(p, role);
  p.mx = -80; p.my = 1800; p.log = [];
  return { b, ctx, p };
}
export async function enter(p, role) {
  await p.getByRole('button', { name: new RegExp('^' + role) }).click({ timeout: 15000 });
  await (role === 'Organizer' || role === 'Editor' ? p.getByRole('button', { name: 'New session' }) : p.locator('main h1, main .pt').first()).waitFor({ timeout: 30000 });
  await p.evaluate(() => document.fonts.ready); await p.evaluate(() => scrollTo(0, 0));
  await sleep(600);
}
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export async function move(p, x, y, dur = 800) {
  const x0 = p.mx, y0 = p.my, dx = x - x0, dy = y - y0;
  const len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, bow = Math.min(120, len * .12);
  const cx = (x0 + x) / 2 + nx * bow, cy = (y0 + y) / 2 + ny * bow;
  const t0 = Date.now();
  while (true) {
    const t = Math.min(1, (Date.now() - t0) / dur), e = ease(t);
    const px = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x, py = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y;
    await p.mouse.move(px, py); p.log.push([Date.now() / 1000, px, py, 0]);
    if (t >= 1) break;
    await sleep(8);
  }
  p.mx = x; p.my = y;
}
// Bounding boxes already include the page's CSS zoom.
export async function moveTo(p, loc, dur = 800, ox = .5, oy = .5) {
  const bb = await loc.boundingBox();
  if (!bb) throw new Error('moveTo: no box for ' + loc);
  await move(p, bb.x + bb.width * ox, bb.y + bb.height * oy, dur);
}
export async function click(p) { p.log.push([Date.now() / 1000, p.mx, p.my, 1]); await p.mouse.down(); await sleep(90); await p.mouse.up(); p.log.push([Date.now() / 1000, p.mx, p.my, 2]); }
export async function clickOn(p, loc, dur = 800, ox = .5, oy = .5, settle = 120) { await moveTo(p, loc, dur, ox, oy); await sleep(settle); await click(p); }
export async function place(p, x, y) { await p.mouse.move(x, y); p.mx = x; p.my = y; p.log.push([Date.now() / 1000, x, y, 0]); }
export async function record(p, dir, fn) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const cdp = await p.context().newCDPSession(p);
  const frames = []; let n = 0; p.log = [[Date.now() / 1000, p.mx, p.my, 0]];
  cdp.on('Page.screencastFrame', (f) => {
    const name = `${dir}/${String(n++).padStart(5, '0')}.jpg`;
    fs.writeFileSync(name, Buffer.from(f.data, 'base64'));
    frames.push([name, f.metadata.timestamp]);
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: 2560, maxHeight: 1600, everyNthFrame: 1 });
  await sleep(300);
  const tStart = Date.now() / 1000;
  await fn();
  const tEnd = Date.now() / 1000;
  await sleep(200);
  await cdp.send('Page.stopScreencast');
  fs.writeFileSync(`${dir}/frames.json`, JSON.stringify({ frames, tStart, tEnd, log: p.log }));
  console.log(dir, frames.length, 'frames over', (tEnd - tStart).toFixed(2), 's');
}
