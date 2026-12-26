// node --test tests/ga-events.test.mjs — the order form reports begin_checkout to Google Analytics.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const fn = name => {
  const m = src.match(new RegExp(`^function ${name}\\((?:.*\\}$|[\\s\\S]*?^\\})`, 'm'));
  assert.ok(m, `${name} not found`);
  return m[0];
};

function open(cart) {
  const sent = [];
  const el = { classList: { add() {} } };
  const noop = () => {};
  const ctx = { cart, gtag: (...a) => sent.push(a), closeCart: noop, coError: noop, coSend: noop,
    renderCheckout: noop, document: { getElementById: () => el, body: { style: {} } } };
  vm.runInNewContext(`${fn('gaItem')}\n${fn('gaEvent')}\n${fn('openCheckout')}\nopenCheckout();`, ctx);
  return JSON.parse(JSON.stringify(sent));
}

test('opening the order form sends begin_checkout with the pieces and the total', () => {
  const sent = open([{ id: 195, name: 'Moon Chain', price: '40', qty: 2 }]);
  assert.equal(sent.length, 1);
  const [kind, name, data] = sent[0];
  assert.deepEqual([kind, name, data.currency, data.value], ['event', 'begin_checkout', 'USD', 80]);
  assert.deepEqual(data.items, [{ item_id: '195', item_name: 'Moon Chain', price: 40, quantity: 2 }]);
});

test('an empty cart sends nothing', () => {
  assert.deepEqual(open([]), []);
});
