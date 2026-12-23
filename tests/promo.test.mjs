// node --test tests/promo.test.mjs — SUNWISH: percent, rounding, end date, client/server equality.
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
const { applyPromo } = await import('../api/_order.js');
const cfg = JSON.parse(readFileSync(new URL('../data/promo.json', import.meta.url), 'utf8'));
const cart = (...p) => ({ total: p.reduce((a, b) => a + b, 0), description: 'x', lines: p.map(price => ({ name: 'x', price, qty: 1 })) });
const live = Date.parse('2027-01-10T23:59:59+08:00');

test('one piece 15%, two or more 20%, rounded down', () => {
  assert.equal(applyPromo(cart(149), 'sunwish', live).total, 126);
  assert.equal(applyPromo(cart(149, 149), 'SUNWISH', live).total, 238);
  assert.equal(applyPromo(cart(229, 199, 109), 'SUNWISH', live).total, 429);
});
test('two of the same piece count as two', () => {
  assert.equal(applyPromo({ total: 200, description: '', lines: [{ price: 100, qty: 2 }] }, 'SUNWISH', live).promo.pct, 20);
});
test('no code, wrong code, ended', () => {
  assert.equal(applyPromo(cart(149), '', live).total, 149);
  assert.equal(applyPromo(cart(149), 'SUN', live).error, 'promo_invalid');
  assert.equal(applyPromo(cart(149), 'SUNWISH', live + 1000).error, 'promo_invalid');
});
test('app.js uses the same values', () => {
  const m = readFileSync(new URL('../app.js', import.meta.url), 'utf8').match(/const PROMO=(\{.*?\});/)[1];
  const { giftName, ...server } = cfg;
  assert.ok(giftName);
  assert.deepEqual(new Function('return ' + m)(), server);
});
