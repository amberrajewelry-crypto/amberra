// api/payment-ipn.js — NOWPayments payment notifications → email to the shop owner.
// Signature: HMAC-SHA512 of the JSON body with recursively sorted keys (header x-nowpayments-sig).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { paymentEmail, mailOwner } from './_order.js';

const NOTIFY = new Set(['finished', 'partially_paid', 'failed']);

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])]));
}

export function validSignature(body, sig, secret) {
  const got = Buffer.from(String(sig || ''), 'hex');
  // The docs show a top-level sort, their SDKs a recursive one: accept either form.
  const forms = [JSON.stringify(sortKeys(body)), JSON.stringify(body, Object.keys(body).sort())];
  return forms.some(s => {
    const want = createHmac('sha512', secret).update(s).digest();
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const secret = String(process.env.NOWPAYMENTS_IPN_SECRET || '').trim();
  if (!secret) return res.status(500).json({ error: 'not_configured' });
  const p = req.body;
  if (!p || typeof p !== 'object' || !validSignature(p, req.headers['x-nowpayments-sig'], secret)) {
    return res.status(401).json({ error: 'bad_signature' });
  }
  if (NOTIFY.has(p.payment_status)) {
    // Same key on retries: Resend sends one email per payment status.
    const ok = await mailOwner(paymentEmail(p), `ipn-${p.payment_id}-${p.payment_status}`);
    if (!ok) return res.status(502).json({ error: 'send_failed' }); // NOWPayments retries
  }
  return res.status(200).json({ ok: true });
}
