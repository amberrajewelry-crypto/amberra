// The fixed header must close before the page content, or the page cannot scroll.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const REDIRECTED = ['about.html', 'catalog.html'];
const pages = fs.readdirSync('.').filter(f => f.endsWith('.html') && !REDIRECTED.includes(f));

test('header closes before the page content on every root page', () => {
  const bad = pages.filter(f => {
    const h = fs.readFileSync(f, 'utf8');
    const id = h.indexOf('id="nav-shell"');
    const main = h.search(/<main\b/);
    if (id < 0 || main < id) return false;
    let depth = 0;
    for (const [t] of h.slice(h.lastIndexOf('<div', id), main).matchAll(/<div\b|<\/div>/g)) {
      depth += t === '</div>' ? -1 : 1;
      if (depth === 0) return false;
    }
    return true;
  });
  assert.deepEqual(bad, []);
});
