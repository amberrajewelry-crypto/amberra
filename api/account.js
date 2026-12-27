// api/account.js — customer account: sign-in by an emailed code, profile, orders, wishlist.
// POST { action, ... }. The owner's address (where orders are emailed) also sees all orders.
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { guard } from './_guard.js';
import { q, normEmail } from './_db.js';
import { EMAIL_RE, ownerEmail, mailLang, sendMail, statusEmail, wrap, row } from './_order.js';

const RATE = { max: 120, windowMs: 10 * 60 * 1000 };
const CODE_RATE = { max: 10, windowMs: 10 * 60 * 1000 };
const CODE_MIN = 10, CODE_TRIES = 5, CODE_PAUSE_S = 60, CODES_PER_HOUR = 5;
// Orders are emailed through the same Resend plan: sign-in codes must not use up its daily limit.
const CODES_PER_DAY = 50;
const SESSION_DAYS = 30;
const COOKIE = '__Host-amb_s';
const STATUSES = ['received', 'paid', 'shipped', 'cancelled'];
const MAX_ORDERS = 200, MAX_WISH = 200, MAX_ID = 1e6;

const sha = v => createHash('sha256').update(v).digest('hex');
const isOwner = email => email === normEmail(ownerEmail());
const field = (v, max) => String(v ?? '').trim().slice(0, max);
const ids = v => (Array.isArray(v) ? v : []).filter(n => Number.isInteger(n) && n > 0 && n < MAX_ID).slice(0, MAX_WISH);

function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`);
}
const token = req => (String(req.headers.cookie || '').match(/(?:^|;\s*)__Host-amb_s=([\w-]{20,100})/) || [])[1];

async function session(req) {
  const t = token(req);
  if (!t) return '';
  const [s] = await q('SELECT email FROM @sessions WHERE hash = $1 AND expires_at > now()', [sha(t)]);
  return s ? s.email : '';
}

const MAIL = {
  en: { subject: 'Your AMBERRA sign-in code', title: 'Your sign-in code', code: 'Code',
    note: `The code works for ${CODE_MIN} minutes. If you did not ask for it, ignore this email.` },
  id: { subject: 'Kode masuk AMBERRA Anda', title: 'Kode masuk Anda', code: 'Kode',
    note: `Kode berlaku selama ${CODE_MIN} menit. Jika Anda tidak memintanya, abaikan email ini.` },
  ka: { subject: 'თქვენი AMBERRA-ს შესვლის კოდი', title: 'თქვენი შესვლის კოდი', code: 'კოდი',
    note: `კოდი მოქმედებს ${CODE_MIN} წუთის განმავლობაში. თუ ის არ მოგითხოვიათ, ამ წერილს ყურადღება ნუ მიაქცევთ.` },
};
export function codeEmail(code, lang) {
  const t = MAIL[mailLang(lang)];
  return { subject: t.subject, html: wrap(t.title,
    row(t.code, `<strong style="font-size:26px;letter-spacing:.2em">${code}</strong>`)
    + `<tr><td colspan="2" style="padding:16px 0;line-height:1.6">${t.note}</td></tr>`) };
}

async function sendCode(req, res) {
  const email = normEmail(req.body.email);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'invalid_email' });
  await q("DELETE FROM @codes WHERE sent_at < now() - interval '1 day'");
  await q('DELETE FROM @sessions WHERE expires_at < now()');
  const id = randomBytes(12).toString('hex');
  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  const [made] = await q(`INSERT INTO @codes (id, email, hash) SELECT $1, $2, $3
    WHERE NOT EXISTS (SELECT 1 FROM @codes WHERE email = $2 AND sent_at > now() - make_interval(secs => $4))
      AND (SELECT count(*) FROM @codes WHERE email = $2 AND sent_at > now() - interval '1 hour') < $5
      AND ($6 OR (SELECT count(*) FROM @codes) < $7)
    RETURNING id`, [id, email, sha(id + code), CODE_PAUSE_S, CODES_PER_HOUR, isOwner(email), CODES_PER_DAY]);
  if (!made) return res.status(429).json({ error: 'wait' });
  if (!await sendMail({ to: email, ...codeEmail(code, req.body.lang) }, id)) {
    await q('DELETE FROM @codes WHERE id = $1', [id]);
    return res.status(502).json({ error: 'send_failed' });
  }
  return res.status(200).json({ sent: true });
}

async function verify(req, res) {
  const email = normEmail(req.body.email);
  // The attempt is counted before the comparison, so parallel guesses cannot get extra tries.
  const [c] = await q(`UPDATE @codes SET attempts = attempts + 1
    WHERE id = (SELECT id FROM @codes WHERE email = $1 ORDER BY sent_at DESC LIMIT 1)
      AND NOT used AND attempts < $2 AND sent_at > now() - make_interval(mins => $3)
    RETURNING id, hash`, [email, CODE_TRIES, CODE_MIN]);
  const code = String(req.body.code ?? '').replace(/\s/g, '');
  const ok = c && timingSafeEqual(Buffer.from(c.hash), Buffer.from(sha(c.id + code)))
    && (await q('UPDATE @codes SET used = true WHERE id = $1 AND NOT used RETURNING id', [c.id])).length;
  if (!ok) return res.status(400).json({ error: 'bad_code' });
  const t = randomBytes(32).toString('base64url');
  await q('INSERT INTO @customers (email) VALUES ($1) ON CONFLICT (email) DO NOTHING', [email]);
  await q('INSERT INTO @sessions (hash, email, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))',
    [sha(t), email, SESSION_DAYS]);
  setCookie(res, t, SESSION_DAYS * 86400);
  return res.status(200).json({ signedIn: true });
}

const ORDER_COLS = 'id, status, created_at, data';
const ACTIONS = {
  async me(email, body) {
    const [c] = await q('SELECT name, phone, address FROM @customers WHERE email = $1', [email]);
    const out = { signedIn: true, email, owner: isOwner(email), customer: c || {} };
    if (!body.orders) return out;
    const rows = out.owner
      ? await q(`SELECT ${ORDER_COLS} FROM @orders ORDER BY created_at DESC LIMIT $1`, [MAX_ORDERS])
      : await q(`SELECT ${ORDER_COLS} FROM @orders WHERE email = $1 ORDER BY created_at DESC LIMIT $2`, [email, MAX_ORDERS]);
    out.orders = rows.map(r => ({ id: r.id, status: r.status, date: r.created_at, ...r.data }));
    return out;
  },
  async save(email, body) {
    await q(`INSERT INTO @customers (email, name, phone, address) VALUES ($1, $2, $3, $4)
      ON CONFLICT (email) DO UPDATE SET name = $2, phone = $3, address = $4`,
    [email, field(body.name, 200), field(body.phone, 60), field(body.address, 600)]);
    return { saved: true };
  },
  // The browser sends what changed since the last sync; other devices' changes stay.
  async wish(email, body) {
    const [r] = await q(`INSERT INTO @customers (email, wishlist) VALUES ($1, $2::int[])
      ON CONFLICT (email) DO UPDATE SET wishlist = (ARRAY(
        SELECT x FROM unnest(@customers.wishlist || $2::int[]) WITH ORDINALITY AS t(x, n)
        WHERE x <> ALL($3::int[]) GROUP BY x ORDER BY min(n)))[1:${MAX_WISH}]
      RETURNING wishlist`, [email, ids(body.add), ids(body.remove)]);
    return { wishlist: r.wishlist };
  },
  async status(email, body) {
    if (!isOwner(email)) return { code: 403, error: 'forbidden' };
    if (!STATUSES.includes(body.status)) return { code: 400, error: 'invalid_status' };
    const [o] = await q(`UPDATE @orders AS o SET status = $2
      FROM (SELECT id, status AS was FROM @orders WHERE id = $1 FOR UPDATE) AS p
      WHERE o.id = p.id RETURNING o.id, o.status, o.email, o.data, p.was`, [field(body.id, 60), body.status]);
    if (!o) return { code: 404, error: 'not_found' };
    // A new status only, and never after the buyer has deleted the account (email is NULL).
    const mail = o.email && o.was !== o.status && statusEmail(o);
    if (!mail) return { status: o.status };
    return { status: o.status, mailed: await sendMail({ to: o.email, ...mail }, `${o.id}-${o.status}`) };
  },
  // The order itself stays with the shop (delivery, warranty), but no longer opens from this email.
  async delete(email) {
    if (isOwner(email)) return { code: 403, error: 'forbidden' };
    await q('UPDATE @orders SET email = NULL WHERE email = $1', [email]);
    await q('DELETE FROM @customers WHERE email = $1', [email]);
    await q('DELETE FROM @codes WHERE email = $1', [email]);
    await q('DELETE FROM @sessions WHERE email = $1', [email]);
    return { signedIn: false };
  },
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body && typeof req.body === 'object' ? req.body : (req.body = {});
  const signIn = body.action === 'code';
  if (guard(req, res, signIn ? CODE_RATE : RATE, signIn ? 'code' : 'account')) return;
  try {
    if (signIn) return await sendCode(req, res);
    if (body.action === 'verify') return await verify(req, res);
    if (body.action === 'logout') {
      const t = token(req);
      if (t) await q('DELETE FROM @sessions WHERE hash = $1', [sha(t)]);
      setCookie(res, '', 0);
      return res.status(200).json({ signedIn: false });
    }
    if (!Object.hasOwn(ACTIONS, body.action)) return res.status(400).json({ error: 'unknown_action' });
    const email = await session(req);
    if (!email) return res.status(200).json({ signedIn: false });
    const { code = 200, ...out } = await ACTIONS[body.action](email, body);
    if (body.action === 'delete' && code === 200) setCookie(res, '', 0);
    return res.status(code).json(out);
  } catch (e) {
    console.error('account', body.action, e.code || e.message);
    return res.status(500).json({ error: 'server' });
  }
}
