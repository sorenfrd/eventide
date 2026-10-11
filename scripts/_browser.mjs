// Shared helpers for the capture and test scripts. Requires Playwright
// (`npm i -D playwright`, then `npx playwright install chromium`).
import { chromium } from 'playwright';

const SITE = process.env.SITE_URL || 'https://eventide-amber.vercel.app';

// Some sandboxes only reach the internet through HTTPS_PROXY; local servers must not use it.
function launch(url = SITE) {
  const local = /^http:\/\/(localhost|127\.0\.0\.1)/.test(url);
  return chromium.launch(process.env.HTTPS_PROXY && !local ? { proxy: { server: process.env.HTTPS_PROXY } } : {});
}

// Signs in through the "Explore the demo" panel on the login screen.
async function enterAs(page, role, url = SITE) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.click(`.demo-row:has(.dr-role:text-is("${role}"))`);
  await page.waitForSelector(role === 'Organizer' || role === 'Editor' ? '.stats' : 'main h1', { timeout: 30000 });
  await page.waitForTimeout(1500);
}

// Records any request that would change data, so captures can prove they wrote nothing.
function watchWrites(page, list) {
  page.on('request', (r) => {
    if (r.url().includes('supabase.co/rest') && !['GET', 'HEAD', 'OPTIONS'].includes(r.method())) list.push(`${r.method()} ${r.url()}`);
  });
}

export { SITE, launch, enterAs, watchWrites };
