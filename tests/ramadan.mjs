// E2E check of the Ramadan ftour booking page against the local `npm run dev` server
// (wrangler pages dev on :8788). wa.me is blocked; the popup URL is decoded and checked.
// Usage: npm run dev   (other terminal)   then: node tests/ramadan.mjs
import { chromium, devices } from '@playwright/test';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8788';
const results = [];
const browser = await chromium.launch();

async function openPage(ctxOptions = {}) {
  const ctx = await browser.newContext(ctxOptions);
  await ctx.route('https://wa.me/**', (r) => r.fulfill({ status: 200, body: 'blocked by test' }));
  let apiCalls = 0;
  await ctx.route('**/api/send', (r) => { apiCalls++; r.fulfill({ status: 200, body: '{}' }); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/ramadan`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#rt-plan [data-table="T1"]');
  return { ctx, page, errors, apiCalls: () => apiCalls };
}

async function chooseGuest(page, n, formula, drink, soup, option) {
  await page.selectOption(`#g${n}-formula`, formula);
  if (soup) await page.selectOption(`#g${n}-soup`, soup);
  await page.selectOption(`#g${n}-drink`, drink);
  if (option) await page.selectOption(`#g${n}-option`, option);
}

async function submitForPopup(page, click = (p) => p.click('#ramadan-form button[type="submit"]')) {
  const popupP = page.waitForEvent('popup', { timeout: 8000 });
  await click(page);
  const popup = await popupP;
  await popup.waitForLoadState('domcontentloaded').catch(() => {});
  const url = popup.url();
  return { url, text: new URL(url).searchParams.get('text') || '' };
}

// ---- 1. Desktop: full flow, 5 guests (one per formula), table chosen by keyboard ----
{
  const { ctx, page, errors, apiCalls } = await openPage({ viewport: { width: 1280, height: 900 } });
  await page.fill('#rt-date', '2027-02-18');
  await page.selectOption('#rt-time', '18:30');
  await page.selectOption('#rt-guests', '5');
  const t1Disabled = await page.getAttribute('[data-table="T1"]', 'aria-disabled');
  await page.click('[data-table="T3"]', { force: true }); // 4 seats < 5: must be ignored
  const t3Pressed = await page.getAttribute('[data-table="T3"]', 'aria-pressed');
  await page.focus('[data-table="T5"]');
  await page.keyboard.press('Enter');
  const t5Pressed = await page.getAttribute('[data-table="T5"]', 'aria-pressed');
  const noPref = await page.getAttribute('#rt-no-pref', 'aria-pressed');
  await chooseGuest(page, 1, 'express', 'Nes-nes');
  await chooseGuest(page, 2, 'traditionnel', 'Thé à la menthe', 'Soupe de légumes');
  await chooseGuest(page, 3, 'gourmand', 'Café au lait', 'Harira');
  await chooseGuest(page, 4, 'authentique', 'Cappuccino', 'Soupe chinoise', 'Fruits de mer');
  await chooseGuest(page, 5, 'crusthylia', 'Lait verveine', 'Harira');
  const express1HasSoup = await page.$('#g1-soup');
  const tradDrinks = await page.$$eval('#g2-drink option', (o) => o.map((x) => x.value).filter(Boolean));
  const totalShown = await page.textContent('#rt-total');
  await page.fill('#rt-name', 'TEST Playwright');
  await page.fill('#rt-phone', '+212 6 00 00 00 00');
  await page.fill('#rt-note', 'e2e test, ignorer');
  const { url, text } = await submitForPopup(page);
  // 55 + 75 + 149 + (169 + 20) + 199 = 667
  results.push({
    name: 'desktop full flow',
    text,
    checks: {
      popup_is_wa_me: url.startsWith('https://wa.me/212764745159?text='),
      no_api_send: apiCalls() === 0,
      t1_disabled_for_5: t1Disabled === 'true',
      small_table_click_ignored: t3Pressed === 'false',
      t5_selected_by_keyboard: t5Pressed === 'true' && noPref === 'false',
      express_has_no_soup_choice: express1HasSoup === null,
      trad_has_4_drinks: tradDrinks.length === 4 && !tradDrinks.includes('Cappuccino'),
      summary_total_667: totalShown.trim() === '667 DH',
      date: text.includes('jeudi 18 février 2027'),
      time: text.includes("Heure d'arrivée : 18h30"),
      guests: text.includes('Personnes : 5'),
      table: text.includes('Table souhaitée : T5, terrasse (6 places)'),
      formulas: ['Ftour Express - 55 DH', 'Ftour Traditionnel - 75 DH', 'Ftour Gourmand - 149 DH',
        'Ftour Authentique - 189 DH', "Ftour Crusthy'lia - 199 DH"].every((s) => text.includes(s)),
      soups: text.includes('soupe : Soupe de légumes') && text.includes('soupe : Soupe chinoise'),
      drinks: ['Nes-nes', 'Thé à la menthe', 'Café au lait', 'Cappuccino', 'Lait verveine'].every((d) => text.includes(`boisson : ${d}`)),
      pastilla_option: text.includes('pastilla : fruits de mer (+20 DH)'),
      total: text.includes('Total : 667 DH'),
      contact: text.includes('Nom : TEST Playwright') && text.includes('Téléphone : +212 6 00 00 00 00') && text.includes('Note : e2e test, ignorer'),
      no_honeypot: !text.includes('website'),
      no_page_errors: errors.length === 0,
    },
  });
  await ctx.close();
}

// ---- 2. Validation failures: nothing opens, errors listed ----
{
  const { ctx, page, errors } = await openPage({ viewport: { width: 1280, height: 900 } });
  let popups = 0;
  page.on('popup', () => popups++);
  await page.click('#ramadan-form button[type="submit"]');
  await page.waitForTimeout(800);
  const emptyErrors = await page.$$eval('#rt-errors li', (l) => l.map((x) => x.textContent));
  const errorsVisible = await page.isVisible('#rt-errors');
  const focused = await page.evaluate(() => document.activeElement?.id);
  // Out-of-range date + bad phone + a guest without drink, everything else filled
  await page.fill('#rt-date', '2027-04-01');
  await page.selectOption('#rt-time', '19:00');
  await page.selectOption('#rt-guests', '1');
  await page.selectOption('#g1-formula', 'gourmand');
  await page.selectOption('#g1-soup', 'Harira');
  await page.fill('#rt-name', 'TEST');
  await page.fill('#rt-phone', '12ab');
  await page.click('#ramadan-form button[type="submit"]');
  await page.waitForTimeout(800);
  const partialErrors = await page.$$eval('#rt-errors li', (l) => l.map((x) => x.textContent));
  const dateInvalid = await page.getAttribute('#rt-date', 'aria-invalid');
  results.push({
    name: 'validation failure',
    emptyErrors, partialErrors,
    checks: {
      no_popup: popups === 0,
      errors_shown: errorsVisible && emptyErrors.length >= 5,
      focus_on_first_invalid: focused === 'rt-date',
      lists_missing_formulas: emptyErrors.some((e) => e.includes('Convive 2 : choisissez une formule')),
      date_out_of_range: partialErrors.some((e) => e.includes('pendant le Ramadan')) && dateInvalid === 'true',
      bad_phone: partialErrors.some((e) => e.includes('téléphone')),
      missing_drink: partialErrors.some((e) => e.includes('Convive 1 : choisissez la boisson')),
      no_extra_errors: partialErrors.length === 3,
      no_page_errors: errors.length === 0,
    },
  });
  await ctx.close();
}

// ---- 3. Mobile 390x844: tap flow, table reset when group grows, no horizontal scroll ----
{
  const { ctx, page, errors } = await openPage({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.fill('#rt-date', '2027-03-09');
  await page.selectOption('#rt-time', '19:15');
  await page.selectOption('#rt-guests', '2');
  await page.tap('[data-table="S1"]');
  const s1Pressed = await page.getAttribute('[data-table="S1"]', 'aria-pressed');
  await page.selectOption('#rt-guests', '3'); // S1 has 2 seats: selection must reset
  const resetStatus = await page.textContent('#rt-table-status');
  const noPref = await page.getAttribute('#rt-no-pref', 'aria-pressed');
  await page.tap('[data-table="S3"]');
  await chooseGuest(page, 1, 'authentique', 'Thé classique', 'Harira'); // pastilla default = poulet
  await page.tap('#rt-copy-first');
  const g3Formula = await page.inputValue('#g3-formula');
  await page.fill('#rt-name', 'TEST Mobile');
  await page.fill('#rt-phone', '0600000000');
  const overflowAfter = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const { url, text } = await submitForPopup(page, (p) => p.tap('#ramadan-form button[type="submit"]'));
  results.push({
    name: 'mobile 390x844',
    text,
    checks: {
      popup_is_wa_me: url.startsWith('https://wa.me/212764745159?text='),
      no_horizontal_scroll: overflow <= 0 && overflowAfter <= 0,
      tap_selects_table: s1Pressed === 'true',
      table_reset_on_bigger_group: noPref === 'true' && resetStatus.includes('trop petite'),
      copy_to_all: g3Formula === 'authentique',
      date: text.includes('mardi 9 mars 2027'),
      table: text.includes('S3, salle intérieure (4 places)'),
      three_authentique: (text.match(/Ftour Authentique - 169 DH/g) || []).length === 3,
      pastilla_poulet: text.includes('pastilla : poulet') && !text.includes('+20 DH'),
      total: text.includes('Total : 507 DH'),
      no_note_line: !text.includes('Note :'),
      no_page_errors: errors.length === 0,
    },
  });
  await ctx.close();
}

await browser.close();
let fail = 0;
for (const r of results) {
  const bad = Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k);
  fail += bad.length;
  console.log(`[${bad.length ? 'FAIL' : 'PASS'}] ${r.name} (${Object.keys(r.checks).length} checks)${bad.length ? ` failed: ${bad.join(', ')}` : ''}`);
  if (bad.length) console.log(JSON.stringify(r, null, 1));
}
if (results[0]?.text) console.log('\n--- WhatsApp text (desktop run) ---\n' + results[0].text);
process.exit(fail ? 1 : 0);
