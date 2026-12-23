// api/order.js — order without online payment: emails the order to the shop owner.
import { guard } from './_guard.js';
import { readOrder, orderEmail, mailOwner } from './_order.js';

const RATE = { max: 5, windowMs: 10 * 60 * 1000 };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (guard(req, res, RATE)) return;
  const o = readOrder(req, res);
  if (!o) return;
  const ok = await mailOwner(orderEmail({ ...o, payment: 'not paid, contact the buyer' }), o.orderId);
  if (!ok) return res.status(502).json({ error: 'send_failed' });
  return res.status(200).json({ orderId: o.orderId });
}
