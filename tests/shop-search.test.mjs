// Catalog search in three languages and the colour filter (shop.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../shop.js', import.meta.url), 'utf8');
const from = src.indexOf('const STONE_COLORS='), to = src.indexOf('function metalOf(');
const products = JSON.parse(fs.readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));
const { colorOf, searchProducts } = vm.runInNewContext(
  src.slice(from, src.indexOf('const PRICE_BANDS=')) + src.slice(src.indexOf('function colorOf('), to) + ';({colorOf,searchProducts})');
const find = q => searchProducts(products, q);
const inCat = c => products.filter(p => p.cat === c).length;

test('category words find only that category, in every language', () => {
  for (const [cat, words] of Object.entries({
    rings: ['ring', 'rings', 'Ring', 'cincin', 'ბეჭედი', 'ბეჭდები'],
    earrings: ['earring', 'earrings', 'anting', 'საყურე', 'საყურეები'],
    bracelets: ['bracelet', 'gelang', 'სამაჯური', 'სამაჯურები'],
  })) for (const w of words) {
    const r = find(w);
    assert.equal(r.length, inCat(cat), w);
    assert.ok(r.every(p => p.cat === cat), w);
  }
  for (const w of ['pendant', 'liontin', 'კულონი', 'necklace', 'kalung', 'ყელსაბამი', 'rantai', 'ძეწკვი']) assert.ok(find(w).length, w);
});

test('colour words match the stone colour', () => {
  for (const [c, words] of Object.entries({
    Green: ['green', 'hijau', 'მწვანე'], Blue: ['blue', 'biru', 'ლურჯი'], Milky: ['milky', 'putih susu', 'რძისფერი'],
    Red: ['red', 'merah', 'წითელი'], White: ['white', 'putih', 'თეთრი'],
  })) for (const w of words) {
    const r = find(w);
    assert.equal(r.length, products.filter(p => colorOf(p) === c).length, w);
    assert.ok(r.length && r.every(p => colorOf(p) === c), w);
  }
});

test('several words narrow the result', () => {
  for (const q of ['blue ring', 'cincin biru', 'ლურჯი ბეჭედი']) {
    const r = find(q);
    assert.ok(r.length, q);
    assert.ok(r.every(p => p.cat === 'rings' && colorOf(p) === 'Blue'), q);
  }
});

test('names, metals, typing in progress, nonsense', () => {
  assert.ok(find('night sky').every(p => /night sky/i.test(p.name)) && find('night sky').length);
  for (const q of ['rose gold', 'emas', 'ოქრო', 'perak', 'ვერცხლი', 'ქარვა', 'cinc', 'gre', 'საყუ']) assert.ok(find(q).length, q);
  assert.equal(find('zzzz').length, 0);
  assert.equal(find('  ').length, products.length);
});

test('every stone with a colour gets that colour in the filter', () => {
  for (const p of products) if (/·/.test(p.props?.Stone || '')) assert.ok(colorOf(p), p.name);
  assert.equal(colorOf({ name: 'Sacred Ring', cat: 'rings', props: {} }), ''); // "red" inside "Sacred"
});
