// Orders leave from Bali (owner's decision, 29.12.2026): no page may name another dispatch country.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BAD = [/from Georgia/i, /dari Georgia/i, /საქართველოდან/];
const files = execFileSync('git', ['ls-files', '*.html', '*.js', '*.json', '*.txt'], { encoding: 'utf8' })
  .split('\n').filter(f => f && !f.startsWith('tests/'));

test('no dispatch from Georgia in any language', () => {
  const hits = files.filter(f => BAD.some(re => re.test(readFileSync(f, 'utf8'))));
  assert.deepEqual(hits, []);
});

test('shipping page says orders are shipped from Bali', () => {
  assert.match(readFileSync('shipping.html', 'utf8'), /orders are shipped from Bali/);
});
