// node --test tests/i18n-runtime.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('runtime translation is not switched off by <html translate="no"> of product pages', () => {
  const src = readFileSync(new URL('../i18n.js', import.meta.url), 'utf8');
  assert.match(src, /\[translate="no"\]:not\(html\)/);
});
