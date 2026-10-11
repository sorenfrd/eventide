// End-to-end save check on the live demo. This one DOES write: it creates a session
// ("QA live test B2", breakout "B-2", no registration limit), confirms it survives a
// reload, then deletes it and confirms the delete stuck. The demo resets nightly anyway.
// Usage: node scripts/live-save-test.mjs
import { SITE, launch, enterAs } from './_browser.mjs';
const TITLE = 'QA live test B2';

(async () => {
  const b = await launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const openSessions = async () => {
    if (await p.locator('.demo-row').count()) await enterAs(p, 'Organizer');
    await p.click('.ni:has-text("Sessions")'); await p.waitForTimeout(1500);
  };
  await enterAs(p, 'Organizer'); await openSessions();
  await p.click('button.btn-p:has-text("New")'); await p.waitForTimeout(500);
  await p.locator('.fg:has(label:text-is("Title *")) input').last().fill(TITLE);
  await p.locator('#sf-breakout').fill('B-2');
  await p.locator('input[placeholder="Unlimited"]').fill('');
  await p.locator('button.btn-p:text-is("Create")').last().click(); await p.waitForTimeout(3500);
  const errorBanner = await p.locator('text=/couldn.t save|not saved|failed/i').count();
  await p.reload({ waitUntil: 'networkidle' }); await openSessions();
  const persisted = await p.locator(`text=${TITLE}`).count();
  await p.click(`button[aria-label="Delete ${TITLE}"]`); await p.waitForTimeout(3500);
  await p.reload({ waitUntil: 'networkidle' }); await openSessions();
  const afterDelete = await p.locator(`text=${TITLE}`).count();
  await b.close();
  console.log({ errorBanner, persisted, afterDelete, errs });
  process.exit(errorBanner === 0 && persisted > 0 && afterDelete === 0 && !errs.length ? 0 : 1);
})();
