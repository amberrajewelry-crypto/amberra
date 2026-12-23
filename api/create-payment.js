// api/create-payment.js — NOWPayments invoice creation.
// Total is computed server-side (api/_order.js); the order is emailed to the owner before the
// buyer leaves for the invoice, so contacts and address are never lost.
import { guard } from './_guard.js';
import { SITE, readOrder, orderEmail, mailOwner } from './_order.js';

const RATE = { max: 5, windowMs: 10 * 60 * 1000 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (guard(req, res, RATE)) return;

  const apiKey = process.env.NOWPAYMENTS_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'not_configured' });

  const o = readOrder(req, res);
  if (!o) return;

  try {
    const r = await fetch('https://api.nowpayments.io/v1/invoice', {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        price_amount: o.cart.total,
        price_currency: 'usd',
        order_id: o.orderId,
        order_description: o.cart.description,
        success_url: `${o.base}/thank-you?order=${o.orderId}`,
        cancel_url: `${o.base}/shop?added=1`,
        // Payment notifications need the IPN secret to be verified (api/payment-ipn.js).
        ...(process.env.NOWPAYMENTS_IPN_SECRET ? { ipn_callback_url: `${SITE}/api/payment-ipn` } : {}),
        is_fixed_rate: false,
        is_fee_paid_by_user: false,
      }),
    });
    const data = await r.json();
    if (!r.ok || !data.invoice_url) return res.status(502).json({ error: 'payment_failed' });

    const mailed = await mailOwner(
      orderEmail({ ...o, payment: 'crypto, waiting for payment', invoiceUrl: data.invoice_url }), o.orderId);
    if (!mailed) return res.status(502).json({ error: 'send_failed' });

    return res.status(200).json({ invoiceUrl: data.invoice_url, orderId: o.orderId });
  } catch {
    return res.status(500).json({ error: 'network' });
  }
}
