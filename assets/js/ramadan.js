// Ramadan ftour booking (ramadan.html). Everything runs in the browser: the form
// builds a WhatsApp message and opens wa.me. Nothing is posted to /api/send.
(() => {
  'use strict';

  // Ramadan 2027 (1448 AH) booking window. Astronomical forecasts (IAC, Saudi Hijri calendar,
  // NRIAG, checked 2026-12-05): new moon 2027-02-06 03:56 UTC, first fast Mon 2027-02-08.
  // Eid al-Fitr is forecast for 9 or 10 March, so the last possible ftour is 2027-03-10.
  // Morocco confirms by moon sighting on 29 Sha'ban: adjust here if it differs, then bump ?v= in ramadan.html.
  const RAMADAN_2027 = { start: '2027-02-08', end: '2027-03-10' };

  const WA_NUMBER = '212764745159';
  const MAX_GUESTS = 12;

  // Arrival slots around ftour. Sunset in Marrakech moves later across the month
  // (about 18:20 early February, about 18:45 early March): adjust if needed.
  const TIME_SLOTS = ['18:00', '18:15', '18:30', '18:45', '19:00', '19:15', '19:30'];

  const DRINKS = ['Thé classique', 'Thé à la menthe', 'Café au lait', 'Nes-nes'];
  const DRINKS_PLUS = [...DRINKS, 'Lait verveine', 'Cappuccino'];

  // Prices in DH from the restaurant's Ramadan menu. Keep in sync with the formula
  // cards and the JSON-LD Menu in ramadan.html.
  const FORMULAS = [
    { id: 'express', name: 'Ftour Express', price: 55, soups: null, drinks: DRINKS },
    { id: 'traditionnel', name: 'Ftour Traditionnel', price: 75, soups: ['Harira', 'Soupe de légumes'], drinks: DRINKS },
    { id: 'gourmand', name: 'Ftour Gourmand', price: 149, soups: ['Harira', 'Soupe chinoise'], drinks: DRINKS },
    {
      id: 'authentique', name: 'Ftour Authentique', price: 169, soups: ['Harira', 'Soupe chinoise'], drinks: DRINKS_PLUS,
      option: { label: 'Pastilla', choices: [{ value: 'Poulet', extra: 0 }, { value: 'Fruits de mer', extra: 20 }] },
    },
    { id: 'crusthylia', name: "Ftour Crusthy'lia", price: 199, soups: ['Harira', 'Soupe chinoise'], drinks: DRINKS_PLUS },
  ];

  // ILLUSTRATIVE floor plan only: the owner must adjust ids, zones, seats and
  // positions to the real room. x/y = table centre in the SVG viewBox (360 x 260).
  // shape: 'round' (2 seats), 'square' (4 seats), 'rect' (6 seats).
  const TABLES = [
    { id: 'T1', label: 'T1', zone: 'Terrasse', seats: 2, x: 55, y: 70, shape: 'round' },
    { id: 'T2', label: 'T2', zone: 'Terrasse', seats: 2, x: 135, y: 70, shape: 'round' },
    { id: 'T3', label: 'T3', zone: 'Terrasse', seats: 4, x: 55, y: 145, shape: 'square' },
    { id: 'T4', label: 'T4', zone: 'Terrasse', seats: 4, x: 135, y: 145, shape: 'square' },
    { id: 'T5', label: 'T5', zone: 'Terrasse', seats: 6, x: 95, y: 215, shape: 'rect' },
    { id: 'S1', label: 'S1', zone: 'Salle intérieure', seats: 2, x: 230, y: 70, shape: 'round' },
    { id: 'S2', label: 'S2', zone: 'Salle intérieure', seats: 4, x: 310, y: 70, shape: 'square' },
    { id: 'S3', label: 'S3', zone: 'Salle intérieure', seats: 4, x: 230, y: 145, shape: 'square' },
    { id: 'S4', label: 'S4', zone: 'Salle intérieure', seats: 2, x: 310, y: 145, shape: 'round' },
    { id: 'S5', label: 'S5', zone: 'Salle intérieure', seats: 6, x: 270, y: 215, shape: 'rect' },
  ];

  const $ = (id) => document.getElementById(id);
  const form = $('ramadan-form');
  if (!form) return;

  const FIELD = 'w-full bg-transparent border-0 border-b border-outline-variant/40 py-3 px-0 focus:ring-0 focus:border-secondary transition-all outline-none';
  const LABEL = 'font-label text-xs font-bold uppercase tracking-widest text-outline';
  const findFormula = (id) => FORMULAS.find((f) => f.id === id);
  const fmtDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });

  const state = { guests: [], table: null };

  // ---- Date, time, guests ------------------------------------------------------
  const dateInput = $('rt-date');
  dateInput.min = RAMADAN_2027.start;
  dateInput.max = RAMADAN_2027.end;
  const rangeText = `du ${fmtDate(RAMADAN_2027.start).replace(/^\S+ /, '')} au ${fmtDate(RAMADAN_2027.end).replace(/^\S+ /, '')}`;
  document.querySelectorAll('[data-ramadan-range]').forEach((n) => { n.textContent = rangeText; });

  const timeSelect = $('rt-time');
  TIME_SLOTS.forEach((t) => timeSelect.add(new Option(t.replace(':', 'h'), t)));

  const guestsSelect = $('rt-guests');
  for (let n = 1; n <= MAX_GUESTS; n++) guestsSelect.add(new Option(`${n} ${n > 1 ? 'personnes' : 'personne'}`, String(n)));
  guestsSelect.value = '2';
  const guestCount = () => Number(guestsSelect.value) || 0;

  // ---- Floor plan --------------------------------------------------------------
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => {
    const n = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    return n;
  };
  const chairPositions = (t) => {
    if (t.shape === 'round') return [[t.x - 28, t.y], [t.x + 28, t.y]];
    if (t.shape === 'square') return [[t.x, t.y - 30], [t.x, t.y + 30], [t.x - 30, t.y], [t.x + 30, t.y]];
    return [-28, 0, 28].flatMap((dx) => [[t.x + dx, t.y - 28], [t.x + dx, t.y + 28]]);
  };

  const plan = $('rt-plan');
  const svg = svgEl('svg', { viewBox: '0 0 360 260', class: 'w-full h-auto', role: 'group', 'aria-labelledby': 'rt-plan-title' });
  [['Terrasse', 8, 172], ['Salle intérieure', 188, 172]].forEach(([name, x, w]) => {
    svg.append(svgEl('rect', { x, y: 24, width: w, height: 230, rx: 12, class: 'rt-zone' }));
    const label = svgEl('text', { x: x + w / 2, y: 16, 'text-anchor': 'middle', class: 'rt-zone-label' });
    label.textContent = name;
    svg.append(label);
  });
  const tableNodes = new Map();
  TABLES.forEach((t) => {
    const g = svgEl('g', { class: 'rt-table', role: 'button', tabindex: '0', 'data-table': t.id, 'aria-pressed': 'false' });
    chairPositions(t).forEach(([cx, cy]) => g.append(svgEl('circle', { cx, cy, r: 6, class: 'rt-chair' })));
    if (t.shape === 'round') g.append(svgEl('circle', { cx: t.x, cy: t.y, r: 20, class: 'rt-shape' }));
    else {
      const [w, h] = t.shape === 'square' ? [44, 44] : [88, 40];
      g.append(svgEl('rect', { x: t.x - w / 2, y: t.y - h / 2, width: w, height: h, rx: 6, class: 'rt-shape' }));
    }
    const name = svgEl('text', { x: t.x, y: t.y - 1, 'text-anchor': 'middle', class: 'rt-name' });
    name.textContent = t.label;
    const seats = svgEl('text', { x: t.x, y: t.y + 11, 'text-anchor': 'middle', class: 'rt-seats' });
    seats.textContent = `${t.seats} pl.`;
    g.append(name, seats);
    g.addEventListener('click', () => chooseTable(t.id));
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chooseTable(t.id); }
    });
    tableNodes.set(t.id, g);
    svg.append(g);
  });
  plan.append(svg);

  const noPrefBtn = $('rt-no-pref');
  const tableStatus = $('rt-table-status');
  noPrefBtn.addEventListener('click', () => chooseTable(null));

  function tableText(id) {
    const t = TABLES.find((x) => x.id === id);
    return t ? `${t.label}, ${t.zone.toLowerCase()} (${t.seats} places)` : 'pas de préférence';
  }

  function chooseTable(id, message) {
    if (id) {
      const t = TABLES.find((x) => x.id === id);
      if (!t || t.seats < guestCount()) return;
    }
    state.table = id;
    tableNodes.forEach((g, tid) => g.setAttribute('aria-pressed', String(tid === id)));
    noPrefBtn.setAttribute('aria-pressed', String(id === null));
    tableStatus.textContent = message || (id
      ? `Table choisie : ${tableText(id)}.`
      : "Pas de préférence : l'équipe vous installe au mieux.");
  }

  function refreshTables() {
    const n = guestCount();
    TABLES.forEach((t) => {
      const g = tableNodes.get(t.id);
      const off = t.seats < n;
      g.setAttribute('aria-disabled', String(off));
      g.setAttribute('tabindex', off ? '-1' : '0');
      g.setAttribute('aria-label', `Table ${t.label}, ${t.zone.toLowerCase()}, ${t.seats} places${off ? ', trop petite pour votre groupe' : ''}`);
    });
    $('rt-big-group').hidden = n <= Math.max(...TABLES.map((t) => t.seats));
    const current = TABLES.find((t) => t.id === state.table);
    if (current && current.seats < n) {
      chooseTable(null, `La table ${current.label} (${current.seats} places) est trop petite pour ${n} personnes : choix remis sur « pas de préférence ».`);
    }
  }

  // ---- Per-guest formulas --------------------------------------------------------
  const guestsWrap = $('rt-guest-list');

  function field(id, label, options, value, placeholder) {
    const wrap = document.createElement('div');
    wrap.className = 'flex flex-col gap-2';
    const l = document.createElement('label');
    l.htmlFor = id;
    l.className = LABEL;
    l.textContent = label;
    const s = document.createElement('select');
    s.id = id;
    s.name = id;
    s.className = `${FIELD} cursor-pointer`;
    if (placeholder) s.add(new Option(placeholder, ''));
    options.forEach(([v, text]) => s.add(new Option(text, v)));
    s.value = value || '';
    wrap.append(l, s);
    return { wrap, select: s };
  }

  function renderDeps(i) {
    const g = state.guests[i];
    const deps = guestsWrap.querySelector(`[data-guest="${i}"] .rt-deps`);
    deps.replaceChildren();
    const f = findFormula(g.formula);
    if (!f) return;
    if (f.soups) {
      if (!f.soups.includes(g.soup)) g.soup = '';
      const { wrap, select } = field(`g${i + 1}-soup`, 'Soupe', f.soups.map((s) => [s, s]), g.soup, 'Choisir la soupe');
      select.addEventListener('change', () => { g.soup = select.value; update(); });
      deps.append(wrap);
    } else g.soup = '';
    if (!f.drinks.includes(g.drink)) g.drink = '';
    const drink = field(`g${i + 1}-drink`, 'Boisson chaude', f.drinks.map((d) => [d, d]), g.drink, 'Choisir la boisson');
    drink.select.addEventListener('change', () => { g.drink = drink.select.value; update(); });
    deps.append(drink.wrap);
    if (f.option) {
      if (!f.option.choices.some((c) => c.value === g.option)) g.option = f.option.choices[0].value;
      const opt = field(`g${i + 1}-option`, f.option.label,
        f.option.choices.map((c) => [c.value, c.extra ? `${c.value} (+${c.extra} DH)` : c.value]), g.option);
      opt.select.addEventListener('change', () => { g.option = opt.select.value; update(); });
      deps.append(opt.wrap);
    } else g.option = '';
  }

  function addGuestBlock(i) {
    const fs = document.createElement('fieldset');
    fs.dataset.guest = String(i);
    fs.className = 'rounded-xl border border-outline-variant/30 bg-surface-container-low p-5 md:p-6';
    const legend = document.createElement('legend');
    legend.className = 'px-2 font-headline text-lg text-primary font-bold';
    legend.textContent = `Convive ${i + 1}`;
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5';
    const formula = field(`g${i + 1}-formula`, 'Formule',
      FORMULAS.map((f) => [f.id, `${f.name} (${f.price} DH)`]), state.guests[i].formula, 'Choisir la formule');
    formula.select.addEventListener('change', () => {
      state.guests[i].formula = formula.select.value;
      renderDeps(i);
      update();
    });
    const deps = document.createElement('div');
    deps.className = 'rt-deps contents';
    grid.append(formula.wrap, deps);
    fs.append(legend, grid);
    guestsWrap.append(fs);
    renderDeps(i);
  }

  function syncGuests() {
    const n = guestCount();
    while (state.guests.length < n) {
      state.guests.push({ formula: '', soup: '', drink: '', option: '' });
      addGuestBlock(state.guests.length - 1);
    }
    while (state.guests.length > n) {
      state.guests.pop();
      guestsWrap.lastElementChild.remove();
    }
    $('rt-copy-first').hidden = n < 2;
  }

  $('rt-copy-first').addEventListener('click', () => {
    const first = state.guests[0];
    if (!first.formula) {
      $('rt-copy-status').textContent = "Choisissez d'abord la formule du convive 1.";
      return;
    }
    state.guests.forEach((g, i) => {
      if (i === 0) return;
      Object.assign(g, first);
      guestsWrap.querySelector(`[data-guest="${i}"] select`).value = g.formula;
      renderDeps(i);
    });
    $('rt-copy-status').textContent = 'Le choix du convive 1 a été appliqué à tous les convives.';
    update();
  });

  guestsSelect.addEventListener('change', () => {
    syncGuests();
    refreshTables();
    update();
  });

  // ---- Summary -------------------------------------------------------------------
  function guestPrice(g) {
    const f = findFormula(g.formula);
    if (!f) return 0;
    const extra = f.option?.choices.find((c) => c.value === g.option)?.extra || 0;
    return f.price + extra;
  }

  function update() {
    const list = $('rt-summary-list');
    list.replaceChildren();
    let total = 0;
    state.guests.forEach((g, i) => {
      const f = findFormula(g.formula);
      const li = document.createElement('li');
      li.className = 'flex justify-between gap-4';
      const left = document.createElement('span');
      const right = document.createElement('span');
      right.className = 'font-bold whitespace-nowrap';
      if (f) {
        const price = guestPrice(g);
        total += price;
        const extra = price - f.price;
        left.textContent = `Convive ${i + 1} : ${f.name}${extra ? ` + pastilla fruits de mer (+${extra} DH)` : ''}`;
        right.textContent = `${price} DH`;
      } else {
        left.textContent = `Convive ${i + 1} : formule à choisir`;
        left.className = 'text-on-surface-variant italic';
        right.textContent = '-';
      }
      li.append(left, right);
      list.append(li);
    });
    $('rt-total').textContent = `${total} DH`;
  }

  // ---- Validation + WhatsApp -------------------------------------------------------
  function validate() {
    const errors = [];
    const bad = (el, msg) => { errors.push({ el, msg }); el.setAttribute('aria-invalid', 'true'); };
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));

    const d = dateInput.value;
    if (!d || d < RAMADAN_2027.start || d > RAMADAN_2027.end) bad(dateInput, `Choisissez une date pendant le Ramadan (${rangeText}).`);
    if (!TIME_SLOTS.includes(timeSelect.value)) bad(timeSelect, "Choisissez une heure d'arrivée.");
    const n = guestCount();
    if (!Number.isInteger(n) || n < 1 || n > MAX_GUESTS) bad(guestsSelect, `Le nombre de personnes doit être entre 1 et ${MAX_GUESTS}.`);
    state.guests.forEach((g, i) => {
      const f = findFormula(g.formula);
      const sel = (k) => $(`g${i + 1}-${k}`);
      if (!f) { bad(sel('formula'), `Convive ${i + 1} : choisissez une formule.`); return; }
      if (f.soups && !f.soups.includes(g.soup)) bad(sel('soup'), `Convive ${i + 1} : choisissez la soupe.`);
      if (!f.drinks.includes(g.drink)) bad(sel('drink'), `Convive ${i + 1} : choisissez la boisson chaude.`);
    });
    const name = $('rt-name');
    if (!name.value.trim()) bad(name, 'Indiquez votre nom.');
    const phone = $('rt-phone');
    const digits = phone.value.replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 15 || /[^\d\s+().-]/.test(phone.value)) bad(phone, 'Indiquez un numéro de téléphone valide.');
    return errors;
  }

  function buildMessage() {
    const lines = [
      "🌙 Réservation Ftour Ramadan - Crusthy'lia",
      '',
      `📅 Date : ${fmtDate(dateInput.value)}`,
      `🕕 Heure d'arrivée : ${timeSelect.value.replace(':', 'h')}`,
      `👥 Personnes : ${guestCount()}`,
      `📍 Table souhaitée : ${state.table ? tableText(state.table) : 'pas de préférence'}`,
      '',
      '🍽️ Formules :',
    ];
    let total = 0;
    state.guests.forEach((g, i) => {
      const f = findFormula(g.formula);
      const price = guestPrice(g);
      total += price;
      const details = [];
      if (g.soup) details.push(`soupe : ${g.soup}`);
      details.push(`boisson : ${g.drink}`);
      if (g.option) details.push(`pastilla : ${g.option.toLowerCase()}${price > f.price ? ` (+${price - f.price} DH)` : ''}`);
      lines.push(`${i + 1}. ${f.name} - ${price} DH`, `   ${details.join(' · ')}`);
    });
    lines.push('', `💰 Total : ${total} DH`, '', `👤 Nom : ${$('rt-name').value.trim()}`, `📞 Téléphone : ${$('rt-phone').value.trim()}`);
    const note = $('rt-note').value.trim();
    if (note) lines.push(`📝 Note : ${note}`);
    lines.push('', 'Merci de me confirmer la réservation et la table.');
    return lines.join('\n');
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (form.elements.website.value) return; // honeypot filled: silently ignore bots
    const errorBox = $('rt-errors');
    const errors = validate();
    if (errors.length) {
      const ul = errorBox.querySelector('ul');
      ul.replaceChildren(...errors.map(({ msg }) => {
        const li = document.createElement('li');
        li.textContent = msg;
        return li;
      }));
      errorBox.hidden = false;
      errors[0].el.focus();
      return;
    }
    errorBox.hidden = true;
    const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(buildMessage())}`;
    // Must stay synchronous inside the submit handler, or popup blockers stop it.
    const win = window.open(url, '_blank');
    if (!win) window.location.href = url;
    $('rt-sent').textContent = 'WhatsApp s\'ouvre avec votre demande : il vous reste à envoyer le message.';
  });

  syncGuests();
  refreshTables();
  chooseTable(null);
  update();
})();
