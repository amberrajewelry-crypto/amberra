// node --test tests/georgian-lari.test.mjs — /ka: lari prices, language of the order and emails, redirects.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  load(url, ctx, next) {
    if (!url.endsWith('.json')) return next(url, ctx);
    return { format: 'module', shortCircuit: true,
      source: `export default ${readFileSync(fileURLToPath(url), 'utf8')}` };
  },
});
const { mailLang, statusEmail } = await import('../api/_order.js');
const { codeEmail } = await import('../api/account.js');
const { default: middleware, pickLang } = await import('../middleware.js');
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

function currency(lang) {
  const window = {};
  const document = { readyState: 'complete', querySelectorAll: () => [], dispatchEvent() {},
    documentElement: { getAttribute: () => lang } };
  vm.runInNewContext(read('currency.js'), { window, document, Intl, Event: class {}, Promise });
  return window;
}

test('lari: up to the next 5, thousands apart, dollars and rupiah unchanged', () => {
  const ka = currency('ka');
  assert.equal(ka.formatPrice(149), '390\u00a0₾');   // 385.36
  assert.equal(ka.formatPrice(1000), '2\u00a0590\u00a0₾');
  assert.equal(ka.priceValue(0), 0);
  assert.equal(currency('en').formatPrice(149), '$149');
  assert.equal(currency('id').priceValue(149), 2750000);
});
test('currency.js and the page builder use the same rates and steps', () => {
  const js = read('currency.js'), mjs = read('scripts/build-i18n.mjs');
  for (const l of ['id', 'ka']) {
    const pick = s => s.match(new RegExp(`${l}: \\{ code: '(\\w+)', rate: ([\\d.]+), step: (\\d+)`)).slice(1);
    assert.deepEqual(pick(js), pick(mjs));
  }
});
test('order and emails follow the page language', () => {
  assert.deepEqual(['ka', 'id', 'en', 'xx', undefined].map(mailLang), ['ka', 'id', 'en', 'en', 'en']);
  const mail = statusEmail({ id: 'A-1', status: 'paid', data: { lang: 'ka', lines: [{ name: 'Ring', qty: 1 }] } });
  assert.match(mail.subject, /^გადახდა მიღებულია · A-1$/);
  assert.match(codeEmail('123456', 'ka').subject, /შესვლის კოდი/);
});
test('/ka opens and is offered by device language; removed languages still redirect', () => {
  assert.equal(pickLang('ka-GE,ka;q=0.9,en;q=0.8'), 'ka');
  const r = middleware(new Request('https://x.test/shop', { headers: { 'accept-language': 'ka', 'user-agent': 'Safari' } }));
  assert.equal(new URL(r.headers.get('location')).pathname, '/ka/shop');
  const { redirects } = JSON.parse(read('vercel.json'));
  assert.ok(!redirects.some(x => /^\/:lang\(.*\bru\b.*\bka\b/.test(x.source)));
  const id = redirects.filter(x => x.source.startsWith('/id/')).length;
  assert.equal(redirects.filter(x => x.source.startsWith('/ka/')).length, id);
});
