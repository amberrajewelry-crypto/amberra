// node --test tests/payment.test.mjs — order pricing, stock, customer data, order handler.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Vercel bundles bare JSON imports; plain node needs a shim.
registerHooks({
  load(url, ctx, next) {
    if (!url.endsWith('.json')) return next(url, ctx);
    return { format: 'module', shortCircuit: true,
      source: `export default ${readFileSync(fileURLToPath(url), 'utf8')}` };
  },
});
const read = f => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const products = read('products.json');
const extra = read('catalog-extra.json');
const { priceCart, readCustomer } = await import('../api/_order.js');
const { assignSlugs } = await import('../api/products.js');
const order = (await import('../api/order.js')).default;

const single = products.find(p => extra[p.rec]?.stock === 1);
const sold = products.find(p => extra[p.rec]?.stock === 0);
const customer = { name: 'Test', email: 'test@example.com', phone: '+62 812 000 0000', address: 'Ubud <b>1</b>' };
let ip = 0, sent;
const call = async (h, body, headers = {}) => {
  const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await h({ method: 'POST', body, headers: { origin: 'https://x.com', host: 'x.com', 'x-forwarded-for': `10.0.0.${++ip}`, ...headers } }, res);
  return res;
};
const mockFetch = (mailOk = true) => {
  sent = [];
  globalThis.fetch = async (url, o) => {
    sent.push({ url: String(url), body: JSON.parse(o.body), headers: o.headers });
    return { ok: mailOk, json: async () => ({}) };
  };
};
process.env.RESEND_API_KEY = 'k';

test('price comes from the catalog', () => {
  assert.equal(priceCart([{ id: single.id, qty: 1, price: 1 }]).total, single.price);
});
test('old carts with a slug id are priced', () => {
  const p = assignSlugs(structuredClone(products)).find(x => x.id === single.id);
  assert.equal(priceCart([{ id: p.slug, qty: 1 }]).lines[0].id, single.id);
});
test('bad carts are rejected', () => {
  for (const c of [null, [], [{ id: 'x' }], [{ id: single.id, qty: 0 }], [{ id: single.id, qty: 1.5 }], [{ id: single.id, qty: -1 }]]) {
    assert.equal(priceCart(c).error, 'invalid_cart');
  }
});
test('sold out and over stock, also split over two sizes', () => {
  assert.equal(priceCart([{ id: sold.id, qty: 1 }]).error, 'sold_out');
  assert.equal(priceCart([{ id: single.id, qty: 2 }]).error, 'not_enough');
  assert.equal(priceCart([{ id: single.id, size: 'A' }, { id: single.id, size: 'B' }]).error, 'not_enough');
});
test('size text survives', () => {
  assert.match(priceCart([{ id: single.id, size: 'US 8.5 · Ø 18.5 mm' }]).description, /US 8\.5 · Ø 18\.5 mm/);
});
test('customer data is required', () => {
  assert.ok(readCustomer(customer));
  for (const k of ['name', 'email', 'phone', 'address']) assert.equal(readCustomer({ ...customer, [k]: '' }), null);
});
test('order is emailed with escaped contacts', async () => {
  mockFetch();
  const r = await call(order, { items: [{ id: single.id }], total: single.price, customer });
  assert.equal(r.code, 200); assert.match(r.body.orderId, /^AMBERRA-/);
  assert.equal(sent.length, 1); assert.match(sent[0].body.html, /Ubud &lt;b&gt;1/);
});
test('order fails loudly when the email is not accepted', async () => {
  mockFetch(false);
  assert.equal((await call(order, { items: [{ id: single.id }], total: single.price, customer })).code, 502);
});
test('changed price is reported, nothing is sent', async () => {
  mockFetch();
  const r = await call(order, { items: [{ id: single.id }], total: 1, customer });
  assert.equal(r.code, 409); assert.deepEqual(r.body.prices, [single.price]); assert.equal(sent.length, 0);
});
test('foreign origin is refused', async () => {
  assert.equal((await call(order, {}, { origin: 'https://evil.com' })).code, 403);
});
