/**
 * Stevens Ford Section 179 landing page -> DriveCentric lead relay
 * Cloudflare Worker (also runs on any platform with the Fetch API).
 *
 * Flow: browser POSTs JSON -> validate -> build ADF/XML -> email it to the
 * store's DriveCentric ADF intake address via Resend -> return 200 only
 * after Resend accepts the message. The landing page fires generate_lead
 * and the Google Ads conversion only on that 200.
 *
 * Required environment variables (set as Worker secrets):
 *   DRIVECENTRIC_ADF_EMAIL  Store's ADF lead intake address (from DriveCentric / dealership)
 *   RESEND_API_KEY          Resend API key
 *   FROM_EMAIL              Verified sender, e.g. leads@offers.stevensauto.com
 *   ALLOWED_ORIGINS         Comma-separated, e.g. https://offers.stevensauto.com
 * Optional:
 *   NOTIFY_EMAIL            Readable copy for the commercial sales manager
 *   PROVIDER_NAME           Lead source as it should appear in DriveCentric
 *                           (default "OCM Digital - Section 179 LP")
 *   VENDOR_NAME             Default "Stevens Ford"
 */

const MAX_LEN = { name: 120, business: 160, email: 200, phone: 40, notes: 2000, utm: 200, url: 500 };
const INTERESTS = { 'Super Duty': 'Super Duty', 'Transit': 'Transit', 'Not Sure': '' };

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const cors = allowed.includes(origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' }
      : {};

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    }
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405, cors);
    if (!allowed.includes(origin)) return json({ ok: false, error: 'origin_not_allowed' }, 403, cors);

    let body;
    try { body = await request.json(); } catch { return json({ ok: false, error: 'bad_json' }, 400, cors); }

    // Honeypot: bots fill the hidden "website" field. Pretend success, send nothing.
    if (body.website) return json({ ok: true }, 200, cors);

    const lead = clean(body);
    const problems = validate(lead);
    if (problems.length) return json({ ok: false, error: 'invalid', fields: problems }, 422, cors);

    const adf = buildAdf(lead, {
      provider: env.PROVIDER_NAME || 'OCM Digital - Section 179 LP',
      vendor: env.VENDOR_NAME || 'Stevens Ford',
      now: new Date().toISOString()
    });

    try {
      await sendEmail(env, {
        To: env.DRIVECENTRIC_ADF_EMAIL,
        Subject: `New commercial lead: ${lead.interest || 'Not sure'} - ${lead.name}`,
        TextBody: adf
      });
      if (env.NOTIFY_EMAIL) {
        // Best effort; a failed copy must not block the CRM lead.
        sendEmail(env, { To: env.NOTIFY_EMAIL, Subject: `Section 179 LP lead: ${lead.name}`, TextBody: readable(lead) }).catch(() => {});
      }
    } catch (err) {
      console.error('lead_send_failed', err.message);
      return json({ ok: false, error: 'send_failed' }, 502, cors);
    }
    return json({ ok: true }, 200, cors);
  }
};

export function clean(b) {
  const s = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);
  return {
    name: s(b.name, MAX_LEN.name),
    business: s(b.business, MAX_LEN.business),
    email: s(b.email, MAX_LEN.email).toLowerCase(),
    phone: s(b.phone, MAX_LEN.phone).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''),
    interest: Object.prototype.hasOwnProperty.call(INTERESTS, b.interest) ? INTERESTS[b.interest] : '',
    notes: s(b.notes, MAX_LEN.notes),
    utm_source: s(b.utm_source, MAX_LEN.utm), utm_medium: s(b.utm_medium, MAX_LEN.utm),
    utm_campaign: s(b.utm_campaign, MAX_LEN.utm), utm_term: s(b.utm_term, MAX_LEN.utm),
    utm_content: s(b.utm_content, MAX_LEN.utm), gclid: s(b.gclid, MAX_LEN.utm),
    page: s(b.page, MAX_LEN.url),
    ab_variant: s(b.ab_variant, 4)
  };
}

export function validate(l) {
  const bad = [];
  if (l.name.length < 2) bad.push('name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(l.email)) bad.push('email');
  if (l.phone.length !== 10) bad.push('phone');
  return bad;
}

const x = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export function buildAdf(l, { provider, vendor, now }) {
  const tracking = [
    l.utm_source && `utm_source=${l.utm_source}`, l.utm_medium && `utm_medium=${l.utm_medium}`,
    l.utm_campaign && `utm_campaign=${l.utm_campaign}`, l.utm_term && `utm_term=${l.utm_term}`,
    l.utm_content && `utm_content=${l.utm_content}`, l.gclid && `gclid=${l.gclid}`
  ].filter(Boolean).join('; ');
  const comments = [
    'NEW commercial vehicle quote request (Section 179 landing page).',
    l.business && `Business: ${l.business}`,
    `Vehicle interest: ${l.interest || 'Not sure'}`,
    l.notes && `Customer notes: ${l.notes}`,
    tracking && `Tracking: ${tracking}`,
    l.ab_variant && `Landing page version: ${l.ab_variant.toUpperCase()}`,
    l.page && `Landing page: ${l.page}`
  ].filter(Boolean).join('\n');
  const phone = `${l.phone.slice(0, 3)}-${l.phone.slice(3, 6)}-${l.phone.slice(6)}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<?adf version="1.0"?>
<adf>
  <prospect status="new">
    <requestdate>${x(now)}</requestdate>
    <vehicle interest="buy" status="new">
      <make>Ford</make>
      ${l.interest ? `<model>${x(l.interest)}</model>` : ''}
    </vehicle>
    <customer>
      <contact>
        <name part="full">${x(l.name)}</name>
        <email>${x(l.email)}</email>
        <phone type="voice">${x(phone)}</phone>
      </contact>
      <comments>${x(comments)}</comments>
    </customer>
    <vendor>
      <vendorname>${x(vendor)}</vendorname>
    </vendor>
    <provider>
      <name part="full">${x(provider)}</name>
      <service>${x(l.utm_source ? `${l.utm_source}/${l.utm_medium || 'unknown'}` : 'Website')}</service>
      ${l.page ? `<url>${x(l.page)}</url>` : ''}
    </provider>
  </prospect>
</adf>`;
}

function readable(l) {
  return [`Name: ${l.name}`, `Business: ${l.business || '-'}`, `Email: ${l.email}`, `Phone: ${l.phone}`,
    `Vehicle interest: ${l.interest || 'Not sure'}`, `Notes: ${l.notes || '-'}`,
    `Source: ${l.utm_source || '-'} / ${l.utm_medium || '-'} / ${l.utm_campaign || '-'}`, `Page: ${l.page || '-'}`].join('\n');
}

async function sendEmail(env, msg) {
  if (!env.RESEND_API_KEY || !env.FROM_EMAIL || !msg.To) throw new Error('email_not_configured');
  const res = await fetch(env.RESEND_API || 'https://api.resend.com/emails', {
    method: 'POST',
    // Resend rejects requests without a User-Agent, and Cloudflare doesn't add one
    headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'stevens-trucks/1.0' },
    body: JSON.stringify({ from: env.FROM_EMAIL, to: [msg.To], subject: msg.Subject, text: msg.TextBody })
  });
  if (!res.ok) throw new Error(`resend_${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}
