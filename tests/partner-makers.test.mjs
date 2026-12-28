// AMBERRA buys finished pieces from partner artisans: no text may claim own production or a place of making.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const files = execFileSync('git', ['ls-files', '*.html', ':!shop', ':!index-mobile.html'], { encoding: 'utf8' })
  .split('\n').filter(Boolean).concat('lang.js', 'llms.txt', 'scripts/generate-products.js');
const BAD = [/(?<!partner )\bour (?:own )?(?:artisans?|silversmiths?|makers)\b/i, /\bown (?:production|craftsmen)\b/i,
  /AMBERRA(?:['’]s)? (?:artisans?(?! Jewelry)|silversmiths?|makers|workshop|studio)\b/i,
  /\b(?:made|handmade|crafted|handcrafted|produced) in (?:Georgia|Tbilisi)\b/i,
  /\b(?:Bali|our|single|independent) studio\b/i, /\bWe handcraft\b/i, /partner partner/i,
  /'Made in', ?'Georgia'/, /Made in<\/[a-z]+>\s*<[^>]+>Georgia/];

test('no page claims own production or an unconfirmed place of making', () => {
  assert.ok(files.length > 150);
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    for (const re of BAD) {
      const m = s.match(re);
      assert.ok(!m, `${f}: ${m && s.slice(Math.max(0, m.index - 60), m.index + 60)}`);
    }
  }
});
