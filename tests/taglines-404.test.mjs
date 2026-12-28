// Every piece has its own one-line description, and the site has its own 404 page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const products = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));
const taglines = JSON.parse(fs.readFileSync('data/taglines.json', 'utf8'));

test('no two pieces share a description', () => {
  const seen = new Map();
  for (const p of products) seen.set(p.desc, [...(seen.get(p.desc) || []), p.name]);
  assert.deepEqual([...seen.values()].filter(v => v.length > 1), []);
});

test('own descriptions are the ones in the catalog snapshot', () => {
  for (const p of products) if (taglines[p.rec]) assert.equal(p.desc, taglines[p.rec], p.name);
});

test('own descriptions are translated into every site language', () => {
  for (const l of ['ka', 'id']) {
    const m = JSON.parse(fs.readFileSync(`data/i18n/${l}.json`, 'utf8'));
    assert.deepEqual(Object.values(taglines).filter(t => !m[t]), [], l);
  }
});

test('404 page: noindex, with the header and a way to the shop', () => {
  const h = fs.readFileSync('404.html', 'utf8');
  assert.match(h, /name="robots" content="noindex/);
  assert.match(h, /id="nav-shell"/);
  assert.match(h, /id="nf"[\s\S]*href="\/shop"/);
});

test('every line found on the English pages has a translation', () => {
  const source = Object.keys(JSON.parse(fs.readFileSync('data/i18n/source.json', 'utf8')));
  for (const l of ['ka', 'id']) {
    const m = JSON.parse(fs.readFileSync(`data/i18n/${l}.json`, 'utf8'));
    assert.deepEqual(source.filter(k => !m[k]), [], l);
  }
});
