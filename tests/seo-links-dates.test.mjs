import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import related from '../scripts/related.js';
import { normalize } from '../scripts/sitemap-lastmod.mjs';

const { pickRelated } = related;
const raw = JSON.parse(readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));
const products = (Array.isArray(raw) ? raw : raw.products).map(p => ({ ...p }));

test('every piece gets links from "You May Also Like" and none is flooded', () => {
  const inbound = new Map(products.map(p => [p, 0]));
  for (const p of products) {
    const r = pickRelated(p, products, () => false);
    assert.equal(r.length, 4);
    assert.equal(new Set(r).size, 4);
    assert.ok(!r.includes(p));
    for (const q of r) inbound.set(q, inbound.get(q) + 1);
  }
  const n = [...inbound.values()];
  assert.ok(Math.min(...n) >= 1, `min ${Math.min(...n)}`);
  assert.ok(Math.max(...n) <= 30, `max ${Math.max(...n)}`);
});

test('every colour of a model gets its share of links', () => {
  const list = Array.from({ length: 12 }, (_, i) => ({ id: i, cat: 'rings' }));
  const colours = list.slice(4, 7);
  for (const c of colours) c._variants = colours.filter(x => x !== c);
  const linked = new Map();
  for (const p of list) {
    const r = pickRelated(p, list, () => false, linked);
    assert.ok(r.filter(q => colours.includes(q)).length <= 1);
  }
  for (const c of colours) assert.ok(linked.get(c) >= 1);
});

test('variants, set pieces and sold-out pieces are not suggested', () => {
  const p = products[0], [v, s, o] = products.slice(1, 4);
  const r = pickRelated({ ...p, _variants: [v], _set: [s] }, products, q => q === o);
  for (const q of [v, s, o]) assert.ok(!r.includes(q));
});

const page = ({ head = '', nav = 'Shop', text = 'Amber ring', title = 'T' } = {}) =>
  `<html><head><title>${title}</title>${head}</head><body><header><div>${nav}</div></header><main><p>${text}</p></main><footer>f</footer></body></html>`;

test('sitemap date: shell and version changes are not a content change, text and title are', () => {
  const base = normalize(page());
  assert.equal(normalize(page({ nav: 'New menu', head: '<script src="/app.js?v=2"></script>' })), base);
  assert.notEqual(normalize(page({ text: 'Another ring' })), base);
  assert.notEqual(normalize(page({ title: 'New' })), base);
});

test('/amber-rings is merged into /rings: 301 for EN, ID and KA, nothing links to the old URL', async () => {
  const { readFileSync, readdirSync, existsSync } = await import('node:fs');
  const root = new URL('../', import.meta.url);
  const read = f => readFileSync(new URL(f, root), 'utf8');
  const { redirects } = JSON.parse(read('vercel.json'));
  for (const p of ['', '/id', '/ka']) {
    const r = redirects.find(x => x.source === `${p}/amber-rings`);
    assert.equal(r?.destination, `${p}/rings`);
    assert.equal(r?.permanent, true);
  }
  assert.ok(!existsSync(new URL('amber-rings.html', root)));
  const pages = ['', 'journal/'].flatMap(d =>
    readdirSync(new URL(`./${d}`, root)).filter(f => f.endsWith('.html')).map(f => d + f));
  const oldLink = /href="(https:\/\/www\.amberrajewelry\.com)?(\/(id|ka))?\/amber-rings"/;
  assert.deepEqual(pages.filter(f => oldLink.test(read(f))), []);
  assert.ok(!/\/amber-rings</.test(read('sitemap.xml')));
});
