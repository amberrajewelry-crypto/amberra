// The 14-day right of return must read the same everywhere (Georgian consumer law, art. 13).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const files = execFileSync('git', ['ls-files', '*.html', ':!products', ':!ka', ':!id'], { encoding: 'utf8' })
  .split('\n').filter(Boolean).concat('scripts/generate-products.js');
const OLD = [/unworn[^.<]{0,40} only/i, /final sale/i, /earrings (?:cannot|can't|can not) be returned/i,
  /store credit only/i, /non-refundable/i];

test('no page limits the 14-day return beyond the policy', () => {
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    for (const re of OLD) assert.ok(!re.test(s), `${f}: ${re}`);
  }
});

test('shipping page has the terms and the withdrawal form', () => {
  const s = fs.readFileSync('shipping.html', 'utf8');
  for (const t of ['14 calendar days', 'You do not need to give a reason', 'Withdrawal Form', 'standard delivery cost'])
    assert.ok(s.includes(t), t);
});

test('boutique and business orders are outside the 14 days, the law is named', () => {
  const s = fs.readFileSync('shipping.html', 'utf8');
  for (const x of ['bought online for personal use', 'including wholesale', 'Law of Georgia on the Protection of Consumer Rights'])
    assert.ok(s.includes(x), x);
});

test('no page mentions a hygiene seal', () => {
  for (const f of files) assert.ok(!/hygiene seal|seal is (?:intact|opened)/i.test(fs.readFileSync(f, 'utf8')), f);
});
