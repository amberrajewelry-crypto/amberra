import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import gen from '../scripts/generate-categories.js';
import slugs from '../scripts/slug.js';

const raw = JSON.parse(readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));
const products = Array.isArray(raw) ? raw : raw.products;
slugs.assignSlugs(products);
const article = readFileSync(new URL('../journal/how-to-tell-real-amber.html', import.meta.url), 'utf8');

test('the article block shows 3 catalog pieces with catalog names, prices and links', () => {
  const html = gen.fillArticlePicks(article, products);
  const cards = [...html.matchAll(/<a class="art-prod" href="\/products\/([^"]+)">[\s\S]*?data-usd="(\d+)"/g)];
  assert.equal(cards.length, 3);
  for (const [card, slug, usd] of cards) {
    const p = products.find(x => x.slug === slug);
    assert.ok(p, slug);
    assert.equal(Number(usd), p.price);
    assert.ok(card.includes(p.name));
  }
  assert.equal(gen.fillArticlePicks(html, products), html, 'a second build changes nothing');
});

test('every piece listed for an article exists in the catalog', () => {
  for (const s of article.match(/data-picks="([^"]+)"/)[1].split(',')) {
    assert.ok(products.some(p => p.slug === s), s);
  }
});
