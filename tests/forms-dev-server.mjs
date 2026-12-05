// E2E check against the local `wrangler pages dev` server: submitting the forms must
// (1) POST /api/send with the right payload and (2) open a wa.me popup. The /api/send
// route is mocked here so no extra email is sent; real sends are tested with curl.
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8788';
const results = [];
const browser = await chromium.launch();

async function run(name, path, fill, expectBody, expectWa) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  let sent = null;
  await page.route('**/api/send', async (route) => {
    sent = { method: route.request().method(), body: route.request().postDataJSON() };
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  // never actually load WhatsApp
  await ctx.route('https://wa.me/**', (r) => r.fulfill({ status: 200, body: 'blocked by test' }));
  await page.goto(`${BASE}/${path}`, { waitUntil: 'domcontentloaded' });
  await fill(page);
  const popupP = page.waitForEvent('popup', { timeout: 8000 });
  await page.click('form button[type="submit"]');
  const popup = await popupP;
  await popup.waitForLoadState('domcontentloaded').catch(() => {});
  const waUrl = popup.url();
  await page.waitForTimeout(500);
  const decoded = decodeURIComponent(new URL(waUrl).searchParams.get('text') || '');
  const checks = {
    popup_is_wa_me: waUrl.startsWith('https://wa.me/212764745159?text='),
    api_send_posted: sent?.method === 'POST',
    body_ok: !!sent && expectBody(sent.body),
    wa_text_ok: expectWa(decoded),
  };
  results.push({ name, waUrl: waUrl.slice(0, 80) + '...', body: sent?.body, decoded, checks });
  await ctx.close();
}

await run('reservation', 'reservation.html', async (page) => {
  await page.fill('[name="nom"]', 'TEST Playwright');
  await page.fill('[name="telephone"]', '+212600000000');
  await page.fill('[name="date"]', '2026-11-05');
  await page.selectOption('[name="heure"]', '12:00');
  await page.fill('[name="convives"]', '4');
  await page.selectOption('[name="evenement"]', 'Brunch');
  await page.fill('[name="infos"]', 'e2e test — ignore');
}, (b) => b.form === 'reservation' && b.nom === 'TEST Playwright' && b.telephone === '+212600000000'
  && b.date === '2026-11-05' && b.heure === '12:00' && b.convives === '4' && b.website === '',
  (t) => t.includes("Réservation Crusthy'lia") && t.includes('Nom complet: TEST Playwright') && !t.includes('website'));

await run('contact', 'contact.html', async (page) => {
  await page.fill('[name="name"]', 'TEST Playwright');
  await page.fill('[name="email"]', 'test@example.com');
  await page.fill('[name="phone"]', '+212600000000');
  await page.selectOption('[name="subject"]', 'Autre');
  await page.fill('[name="message"]', 'e2e test — ignore');
}, (b) => b.form === 'contact' && b.name === 'TEST Playwright' && b.email === 'test@example.com'
  && b.message === 'e2e test — ignore' && b.website === '',
  (t) => t.includes('je suis TEST Playwright') && t.includes('Sujet : Autre'));

await browser.close();
let fail = 0;
for (const r of results) {
  const bad = Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k);
  fail += bad.length;
  console.log(`[${bad.length ? 'FAIL' : 'PASS'}] ${r.name}`, JSON.stringify(r.checks), bad.length ? JSON.stringify(r, null, 1) : '');
}
process.exit(fail ? 1 : 0);
