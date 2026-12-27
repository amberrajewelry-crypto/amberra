// node --test tests/account.test.mjs — sign-in, orders, wishlist, owner view, deletion.
// Real SQL on an in-memory Postgres (PGlite); emails are caught, nothing is sent.
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

registerHooks({
  load(url, ctx, next) {
    if (!url.endsWith('.json')) return next(url, ctx);
    return { format: 'module', shortCircuit: true,
      source: `export default ${readFileSync(fileURLToPath(url), 'utf8')}` };
  },
});
const OWNER = 'owner@example.com', ANNA = 'anna@example.com', BEN = 'ben@example.com';
process.env.CONTACT_EMAIL = 'Owner@Example.com';
process.env.RESEND_API_KEY = 'test';
const { q, saveOrder, setRunner } = await import('../api/_db.js');
const { default: account } = await import('../api/account.js');

const mails = [];
let mailOk = true, ip = 0;
globalThis.fetch = async (url, opt) => {
  assert.match(String(url), /^https:\/\/api\.resend\.com\//);
  mails.push(JSON.parse(opt.body));
  return { ok: mailOk, status: mailOk ? 200 : 500, json: async () => ({}), text: async () => '' };
};
before(() => {
  const db = new PGlite();
  setRunner(async (text, params) => (await db.query(text, params)).rows);
});
beforeEach(async () => {
  mails.length = 0; mailOk = true; ip++;
  for (const t of ['orders', 'customers', 'codes', 'sessions']) await q(`DELETE FROM @${t}`);
});

async function call(action, data = {}, cookie = '', headers = {}) {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await account({ method: 'POST', body: { action, ...data },
    headers: { host: 'www.amberrajewelry.com', origin: 'https://www.amberrajewelry.com', 'x-forwarded-for': `10.0.0.${ip}`, cookie, ...headers } }, res);
  return res;
}
const lastCode = () => mails.at(-1).html.match(/>(\d{6})</)[1];
async function signIn(email) {
  assert.equal((await call('code', { email })).code, 200);
  const r = await call('verify', { email, code: lastCode() });
  assert.equal(r.code, 200);
  return r.h['Set-Cookie'].split(';')[0];
}
const order = (id, email) => saveOrder({ orderId: id, lang: 'en',
  cart: { total: 126, subtotal: 149, promo: { code: 'SUNWISH', pct: 15 }, lines: [{ id: 1, name: 'Ring', size: '7', qty: 1, price: 149 }] },
  customer: { name: 'A', email, phone: '123', address: 'Bali', note: '' } });

test('sign-in: code goes to the buyer, works once, cookie is protected', async () => {
  await call('code', { email: ' Anna@Example.com ', lang: 'id' });
  assert.deepEqual(mails[0].to, [ANNA]);
  assert.match(mails[0].subject, /Kode masuk/);
  const code = lastCode();
  const ok = await call('verify', { email: ANNA, code });
  assert.match(ok.h['Set-Cookie'], /^__Host-.*Path=\/;.*HttpOnly; Secure; SameSite=Lax$/);
  assert.equal(ok.h['Cache-Control'], 'no-store');
  assert.equal((await call('verify', { email: ANNA, code })).body.error, 'bad_code');
});
test('five wrong tries burn the code', async () => {
  await call('code', { email: ANNA });
  const code = lastCode(), wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await call('verify', { email: ANNA, code: wrong })).code, 400);
  assert.equal((await call('verify', { email: ANNA, code })).code, 400);
});
test('expired code and a code of another email are refused', async () => {
  await call('code', { email: ANNA });
  const code = lastCode();
  assert.equal((await call('verify', { email: BEN, code })).code, 400);
  await q("UPDATE @codes SET sent_at = now() - interval '11 minutes'");
  assert.equal((await call('verify', { email: ANNA, code })).code, 400);
});
test('limits: one code a minute, five an hour, failed email frees the slot', async () => {
  mailOk = false;
  assert.equal((await call('code', { email: ANNA })).code, 502);
  mailOk = true;
  assert.equal((await call('code', { email: ANNA })).code, 200);
  assert.equal((await call('code', { email: ANNA })).code, 429);
  for (let i = 0; i < 4; i++) {
    await q("UPDATE @codes SET sent_at = sent_at - interval '2 minutes'");
    assert.equal((await call('code', { email: ANNA })).code, 200);
  }
  await q("UPDATE @codes SET sent_at = sent_at - interval '2 minutes'");
  assert.equal((await call('code', { email: ANNA })).code, 429);
});
test('daily ceiling stops buyers but not the owner', async () => {
  await q("INSERT INTO @codes (id, email, hash) SELECT 'x' || n, 'u' || n, '' FROM generate_series(1, 50) n");
  assert.equal((await call('code', { email: ANNA })).code, 429);
  assert.equal((await call('code', { email: OWNER })).code, 200);
});
test('a buyer sees only own orders and cannot change a status', async () => {
  assert.ok(await order('AMBERRA-AAAAA', 'ANNA@example.com'));
  assert.ok(await order('AMBERRA-BBBBB', BEN));
  const c = await signIn(ANNA);
  const { body } = await call('me', { orders: true }, c);
  assert.deepEqual(body.orders.map(o => o.id), ['AMBERRA-AAAAA']);
  assert.equal(body.orders[0].status, 'received');
  assert.equal(body.orders[0].total, 126);
  assert.equal(body.owner, false);
  assert.equal((await call('status', { id: 'AMBERRA-AAAAA', status: 'paid' }, c)).code, 403);
});
test('the owner sees all orders and sets the status', async () => {
  await order('AMBERRA-AAAAA', ANNA); await order('AMBERRA-BBBBB', BEN);
  const c = await signIn(OWNER);
  assert.equal((await call('me', { orders: true }, c)).body.orders.length, 2);
  assert.equal((await call('status', { id: 'AMBERRA-AAAAA', status: 'shipped' }, c)).body.status, 'shipped');
  assert.equal((await call('status', { id: 'AMBERRA-AAAAA', status: 'x' }, c)).code, 400);
  assert.equal((await call('status', { id: 'nope', status: 'paid' }, c)).code, 404);
  assert.equal((await call('delete', {}, c)).code, 403);
  assert.equal((await call('me', { orders: true }, await signIn(ANNA))).body.orders[0].status, 'shipped');
});
test('the buyer gets one email when the order is paid and one when it is shipped', async () => {
  await order('AMBERRA-AAAAA', ANNA);
  const c = await signIn(OWNER);
  mails.length = 0;
  const set = status => call('status', { id: 'AMBERRA-AAAAA', status }, c);
  assert.deepEqual((await set('paid')).body, { status: 'paid', mailed: true });
  assert.deepEqual((await set('paid')).body, { status: 'paid' });
  await set('shipped');
  assert.deepEqual(mails.map(m => [m.to[0], m.subject]), [
    [ANNA, 'Payment received · AMBERRA-AAAAA'], [ANNA, 'Your order is on its way · AMBERRA-AAAAA']]);
  assert.match(mails[0].html, /Ring · 7 × 1/);
  assert.deepEqual((await set('cancelled')).body, { status: 'cancelled' });
  mailOk = false;
  assert.deepEqual((await set('paid')).body, { status: 'paid', mailed: false });
  mailOk = true; mails.length = 0;
  await q('UPDATE @orders SET email = NULL');
  assert.deepEqual((await set('shipped')).body, { status: 'shipped' });
  assert.equal(mails.length, 0);
});
test('details are saved; wishlist merges changes from two devices in order', async () => {
  const c = await signIn(ANNA);
  await call('save', { name: 'Anna', phone: '+62', address: 'Ubud' }, c);
  assert.deepEqual((await call('me', {}, c)).body.customer, { name: 'Anna', phone: '+62', address: 'Ubud' });
  assert.deepEqual((await call('wish', { add: [5, 3], remove: [] }, c)).body.wishlist, [5, 3]);
  assert.deepEqual((await call('wish', { add: [9, 3], remove: [5] }, c)).body.wishlist, [3, 9]);
  assert.deepEqual((await call('wish', { add: ['1;DROP', -1, 2.5], remove: 'x' }, c)).body.wishlist, [3, 9]);
});
test('sign-out and deletion', async () => {
  await order('AMBERRA-AAAAA', ANNA);
  let c = await signIn(ANNA);
  await call('logout', {}, c);
  assert.deepEqual((await call('me', {}, c)).body, { signedIn: false });
  await q('DELETE FROM @codes');
  c = await signIn(ANNA);
  await call('delete', {}, c);
  assert.deepEqual((await call('me', {}, c)).body, { signedIn: false });
  assert.equal((await q('SELECT 1 FROM @customers')).length, 0);
  assert.deepEqual(await q('SELECT id, email FROM @orders'), [{ id: 'AMBERRA-AAAAA', email: null }]);
  assert.equal((await call('me', { orders: true }, await signIn(ANNA))).body.orders.length, 0);
});
test('foreign site, unknown action, broken database', async () => {
  assert.equal((await call('me', {}, '', { origin: 'https://evil.example' })).code, 403);
  assert.equal((await call('constructor')).code, 400);
  setRunner(async () => { throw new Error('down'); });
  assert.equal(await order('AMBERRA-CCCCC', ANNA), false); // the order itself still goes through
  assert.equal((await call('code', { email: ANNA })).code, 500);
});
