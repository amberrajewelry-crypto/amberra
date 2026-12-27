// api/_order.js — shared order logic: pricing, stock, customer data, owner emails
// (underscore = not deployed as a function).
import products from '../data/products.json';
import EXTRA from '../data/catalog-extra.json';
import PROMO from '../data/promo.json';
import { esc } from './contact.js';
import { assignSlugs } from './products.js';

export const SITE = 'https://www.amberrajewelry.com';
const MAX_LINES = 30;
const MAX_QTY = 20;
const MIN_PHONE_DIGITS = 7;
export const EMAIL_RE = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,}$/i;

const BY_ID = new Map(products.map(p => [p.id, p]));
// Carts saved before 23.12.2026 from product pages hold the slug instead of the id.
const BY_SLUG = new Map(assignSlugs(structuredClone(products)).map(p => [p.slug, BY_ID.get(p.id)]));

// Pieces in the inventory sheet are mostly single; no stock value = no known limit.
function available(p) {
  const stock = EXTRA[p.rec]?.stock;
  return Number.isInteger(stock) ? Math.min(stock, MAX_QTY) : MAX_QTY;
}

// Prices and stock come only from the catalog; the client sends {id, qty, size}.
// Returns { total, lines, description } or { error, item?, available? }.
export function priceCart(items) {
  if (!Array.isArray(items) || !items.length || items.length > MAX_LINES) return { error: 'invalid_cart' };
  const used = new Map();
  const lines = [];
  for (const it of items) {
    const p = BY_ID.get(Number(it?.id)) || BY_SLUG.get(it?.id);
    const qty = Number(it?.qty ?? 1);
    if (!p || !(Number(p.price) > 0) || !Number.isInteger(qty) || qty < 1) return { error: 'invalid_cart' };
    const max = available(p);
    const sum = (used.get(p.id) || 0) + qty;
    used.set(p.id, sum);
    if (max < 1) return { error: 'sold_out', item: p.name };
    if (sum > max) return { error: 'not_enough', item: p.name, available: max };
    const size = String(it.size || '').replace(/[^\p{L}\p{N}.,·\-–/() ]/gu, '').trim().slice(0, 40);
    lines.push({ id: p.id, name: p.name, size, qty, price: Number(p.price) });
  }
  const total = Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 100) / 100;
  const description = lines
    .map(l => l.name + (l.size ? ` (${l.size})` : '') + (l.qty > 1 ? ` x${l.qty}` : ''))
    .join(', ').slice(0, 500);
  return { total, lines, description };
}

// Seasonal code (data/promo.json, same values in app.js): one piece or several, never combined.
// The total is rounded down to a whole dollar, so the discount is never below the promised one.
export function applyPromo(cart, code, now = Date.now()) {
  if (!code) return cart;
  if (String(code).trim().toUpperCase() !== PROMO.code || now >= Date.parse(PROMO.ends)) return { error: 'promo_invalid' };
  const pieces = cart.lines.reduce((s, l) => s + l.qty, 0);
  const pct = pieces > 1 ? PROMO.many : PROMO.one;
  const total = Math.floor(Math.round(cart.total * (100 - pct)) / 100);
  return {
    ...cart, total, subtotal: cart.total,
    promo: { code: PROMO.code, pct, discount: Math.round((cart.total - total) * 100) / 100, gift: PROMO.gift ? PROMO.giftName : '' },
    description: `${cart.description.slice(0, 440)} | ${PROMO.code} -${pct}%${PROMO.gift ? ' + candle' : ''}`,
  };
}

export function readCustomer(c) {
  const f = (v, max) => String(v ?? '').trim().slice(0, max);
  const out = {
    name: f(c?.name, 200), email: f(c?.email, 200), phone: f(c?.phone, 60),
    address: f(c?.address, 600), note: f(c?.note, 2000),
  };
  if (!out.name || !out.address || !EMAIL_RE.test(out.email)) return null;
  if (out.phone.replace(/\D/g, '').length < MIN_PHONE_DIGITS) return null;
  return out;
}

export const newOrderId = () =>
  `AMBERRA-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

export const row = (k, v) =>
  `<tr><td style="padding:8px 0;color:#888;width:130px;vertical-align:top">${k}</td><td style="padding:8px 0">${v}</td></tr>`;

export function wrap(title, rows) {
  return `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;color:#3D3530">
  <div style="background:#3D3530;padding:24px 32px;text-align:center;font-size:11px;letter-spacing:.3em;color:#C49C54">AMBERRA</div>
  <div style="padding:32px"><h2 style="font-size:20px;font-weight:400;margin-bottom:24px">${title}</h2>
  <table style="width:100%;border-collapse:collapse;font-size:13px">${rows}</table></div></div>`;
}

export function orderEmail({ orderId, cart, customer, payment }) {
  const c = Object.fromEntries(Object.entries(customer).map(([k, v]) => [k, esc(v, 2000).replace(/\n/g, '<br>')]));
  const items = cart.lines
    .map(l => `${esc(l.name)}${l.size ? ` · ${esc(l.size)}` : ''} × ${l.qty} — $${l.price * l.qty}`).join('<br>');
  return {
    subject: `New order ${orderId} — $${cart.total} — ${payment}`,
    reply_to: customer.email,
    html: wrap('New order', [
      row('Order', esc(orderId)), row('Payment', `<strong>${esc(payment)}</strong>`),
      row('Pieces', items),
      cart.promo ? row('Promo code', `${cart.promo.code}: −${cart.promo.pct}% (−$${cart.promo.discount} from $${cart.subtotal})`) : '',
      cart.promo?.gift ? row('Gift', `<strong>${cart.promo.gift}</strong> (1 per order, delivery in Bali only)`) : '',
      row('Total', `<strong>$${cart.total}</strong>`),
      row('Name', c.name), row('WhatsApp', c.phone), row('Email', c.email), row('Address', c.address),
      c.note ? row('Note', c.note) : '',
    ].join('')),
  };
}

// Orders go here; the same address opens the owner's view in /account.
export const ownerEmail = () => process.env.CONTACT_EMAIL || 'amberrajewelry@gmail.com';

// Languages of the site and of the emails to the buyer.
export const mailLang = lang => (['id', 'ka'].includes(lang) ? lang : 'en');

// The buyer's email when the owner marks an order as paid or shipped.
const STATUS_MAIL = {
  en: { order: 'Order', pieces: 'Pieces', help: 'Questions? Reply to this email.',
    paid: ['Payment received', 'Thank you. We have received your payment and are preparing your order.'],
    shipped: ['Your order is on its way', 'We have sent your order. If it travels by post or courier, we will send you the tracking number.'] },
  id: { order: 'Pesanan', pieces: 'Perhiasan', help: 'Ada pertanyaan? Balas email ini.',
    paid: ['Pembayaran diterima', 'Terima kasih. Kami telah menerima pembayaran Anda dan sedang menyiapkan pesanan Anda.'],
    shipped: ['Pesanan Anda sedang dikirim', 'Kami telah mengirim pesanan Anda. Jika dikirim melalui pos atau kurir, kami akan mengirimkan nomor pelacakannya kepada Anda.'] },
  ka: { order: 'შეკვეთა', pieces: 'სამკაულები', help: 'გაქვთ შეკითხვა? უპასუხეთ ამ წერილს.',
    paid: ['გადახდა მიღებულია', 'გმადლობთ. თქვენი გადახდა მივიღეთ და შეკვეთას ვამზადებთ.'],
    shipped: ['თქვენი შეკვეთა გზაშია', 'თქვენი შეკვეთა გამოვგზავნეთ. თუ ის ფოსტით ან კურიერით იგზავნება, თვალთვალის ნომერს მოგაწვდით.'] },
};
export function statusEmail({ id, status, data }) {
  const t = STATUS_MAIL[mailLang(data?.lang)];
  if (!Object.hasOwn(t, status) || !Array.isArray(t[status])) return null;
  const [title, text] = t[status];
  const items = (data?.lines || [])
    .map(l => `${esc(l.name)}${l.size ? ` · ${esc(l.size)}` : ''} × ${Number(l.qty) || 1}`).join('<br>');
  const line = s => `<tr><td colspan="2" style="padding:8px 0 16px;line-height:1.6">${s}</td></tr>`;
  return { subject: `${title} · ${id}`, reply_to: ownerEmail(),
    html: wrap(title, line(text) + row(t.order, esc(id)) + row(t.pieces, items) + line(t.help)) };
}

// Sends an email to the shop owner.
export const mailOwner = (mail, idempotencyKey) => sendMail({ ...mail, to: ownerEmail() }, idempotencyKey);

// Never throws: returns true only when Resend accepted the email.
export async function sendMail({ to, subject, html, reply_to }, idempotencyKey) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: 'AMBERRA <noreply@amberrajewelry.com>',
        to: [to],
        subject, html, ...(reply_to ? { reply_to } : {}),
      }),
    });
    return r.ok;
  } catch { return false; }
}

// Validates cart, customer and the total the buyer saw. Sends the error itself and returns null.
export function readOrder(req, res) {
  const priced = priceCart(req.body?.items);
  const cart = priced.error ? priced : applyPromo(priced, req.body?.promo);
  if (cart.error) { res.status(cart.error === 'invalid_cart' ? 400 : 409).json(cart); return null; }
  const customer = readCustomer(req.body?.customer);
  if (!customer) { res.status(400).json({ error: 'invalid_customer' }); return null; }
  if (Number(req.body?.total) !== cart.total) {
    res.status(409).json({ error: 'price_changed', total: cart.total, prices: cart.lines.map(l => l.price) });
    return null;
  }
  const lang = mailLang(req.body?.lang);
  return { cart, customer, orderId: newOrderId(), lang, base: SITE + (lang === 'en' ? '' : `/${lang}`) };
}
