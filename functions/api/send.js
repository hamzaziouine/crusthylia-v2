// Cloudflare Pages Function: POST /api/send
// Relays the contact + reservation forms to the bakery inbox through Resend.
// Env (Pages > Settings > Variables): RESEND_API_KEY (secret), MAIL_TO, MAIL_FROM
// MAIL_TO may hold several addresses separated by commas.

const FORMS = {
  contact: {
    subject: (d) => `Contact site — ${d.subject || 'Message'} — ${d.name}`,
    fields: [
      ['name', 'Nom'],
      ['email', 'Email'],
      ['phone', 'Téléphone'],
      ['subject', 'Sujet'],
      ['message', 'Message'],
    ],
    required: ['name', 'email'],
  },
  reservation: {
    subject: (d) => `Réservation — ${d.date || '?'} ${d.heure || ''} — ${d.convives || '?'} pers. — ${d.nom}`,
    fields: [
      ['nom', 'Nom'],
      ['telephone', 'Téléphone'],
      ['date', 'Date'],
      ['heure', 'Heure'],
      ['convives', 'Convives'],
      ['evenement', "Type d'événement"],
      ['infos', 'Informations'],
    ],
    required: ['nom', 'telephone', 'date'],
  },
};

const MAX_LEN = 2000;
const DEFAULT_FROM = "Crusthy'lia Site <onboarding@resend.dev>";

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Mail headers must stay on one line.
const oneLine = (s) => String(s).replace(/[\r\n]+/g, ' ').trim();

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function onRequestPost({ request, env }) {
  // Fail loudly (in logs) but gracefully (to the visitor) when the project is not configured.
  const to = String(env.MAIL_TO || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!env.RESEND_API_KEY || to.length === 0) {
    console.error('send_not_configured', { hasKey: Boolean(env.RESEND_API_KEY), mailTo: env.MAIL_TO ?? null });
    return json(500, { ok: false, error: 'not_configured' });
  }

  let data;
  try {
    data = await request.json();
  } catch {
    return json(400, { ok: false, error: 'invalid_json' });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return json(400, { ok: false, error: 'invalid_json' });

  // Honeypot: bots fill the hidden "website" field. Pretend success.
  if (data.website) return json(200, { ok: true });

  const form = FORMS[data.form];
  if (!form) return json(400, { ok: false, error: 'unknown_form' });

  const clean = {};
  for (const [key] of form.fields) {
    clean[key] = String(data[key] ?? '').trim().slice(0, MAX_LEN);
  }
  if (form.required.some((k) => !clean[k])) return json(400, { ok: false, error: 'missing_fields' });

  const subject = oneLine(form.subject(clean));
  const rows = form.fields
    .filter(([key]) => clean[key])
    .map(([key, label]) =>
      `<tr><td style="padding:6px 12px;font-weight:bold;vertical-align:top">${label}</td>` +
      `<td style="padding:6px 12px;white-space:pre-wrap">${escapeHtml(clean[key])}</td></tr>`)
    .join('');
  const text = form.fields
    .filter(([key]) => clean[key])
    .map(([key, label]) => `${label}: ${clean[key]}`)
    .join('\n');

  const payload = {
    from: oneLine(env.MAIL_FROM || DEFAULT_FROM),
    to,
    subject,
    html: `<h2 style="font-family:sans-serif">${escapeHtml(subject)}</h2>` +
      `<table style="font-family:sans-serif;font-size:14px;border-collapse:collapse">${rows}</table>`,
    text,
  };
  if (data.form === 'contact' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) {
    payload.reply_to = clean.email;
  }

  let res;
  try {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('resend_unreachable', String(err));
    return json(502, { ok: false, error: 'send_failed' });
  }
  if (!res.ok) {
    console.error('resend_error', res.status, await res.text());
    return json(502, { ok: false, error: 'send_failed' });
  }
  const { id } = await res.json().catch(() => ({}));
  return json(200, { ok: true, id });
}
