#!/usr/bin/env node
// Sets sitemap <lastmod> to the date a page's CONTENT last changed, not the build date.
// State: data/lastmod.json {url: {hash, date}} — commit it after running locally.
// Hash covers title, description and page text only: a new header, footer or script is not a content change.
// On Vercel the previous state is read from the live site: product pages exist only in that build,
// so the committed file never matched them and every deploy dated the whole catalogue "today".
// Usage: node scripts/sitemap-lastmod.mjs [--seed-rev <git-rev>]
//   --seed-rev: first run only — pages identical to <rev> keep their current sitemap date.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const SITE = 'https://www.amberrajewelry.com';
const SITEMAP = 'sitemap.xml';
const STATE = 'data/lastmod.json';
const TODAY = new Date().toISOString().slice(0, 10);

const META = /<title>[\s\S]*?<\/title>|<meta[^>]+name="description"[^>]*>/gi;
const SHELL = /<(script|style|noscript|header|nav|footer|svg)\b[\s\S]*?<\/\1>/gi;
export function contentOf(html) {
  const main = html.match(/<main\b[\s\S]*<\/main>/i);
  const body = main ? main[0] : html.replace(/^[\s\S]*?<body\b/i, '<body');
  const text = body.replace(SHELL, ' ').replace(/<(?!img|a\b)[^>]+>/gi, ' ');
  return ((html.match(META) || []).join(' ') + ' ' + text).replace(/\s+/g, ' ');
}
export const normalize = html => contentOf(html)
  .replace(/\?v=[\w.-]+/g, '')
  .replace(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?/g, '');
const VERSION = 'c1:'; // hash format; entries without it come from the old whole-page hash
const hash = s => VERSION + createHash('sha1').update(normalize(s)).digest('hex');

async function previousState() {
  const local = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
  if (!process.env.VERCEL) return local;
  try {
    const r = await fetch(`${SITE}/${STATE}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const live = await r.json();
    // Old-format live entries are all dated by the last deploy: the committed date is closer to the truth.
    for (const [loc, e] of Object.entries(live)) if (e.hash.startsWith(VERSION)) local[loc] = e;
  } catch (e) { console.warn(`⚠  sitemap lastmod: live state unavailable (${e.message}), using ${STATE}`); }
  return local;
}

export function fileFor(loc) {
  const p = loc.replace(SITE, '').replace(/^\/|\/$/g, '');
  if (!p) return 'index.html';
  return existsSync(`${p}.html`) ? `${p}.html` : `${p}/index.html`;
}

async function main() {
  const seedIdx = process.argv.indexOf('--seed-rev');
  const seedRev = seedIdx > 0 ? process.argv[seedIdx + 1] : null;
  const state = await previousState();
  let changed = 0;

  const sm = readFileSync(SITEMAP, 'utf8').replace(
    /<url>\s*<loc>([^<]+)<\/loc>\s*(?:<lastmod>([^<]*)<\/lastmod>)?/g,
    (m, loc, oldDate) => {
      const file = fileFor(loc);
      if (!existsSync(file)) return m;
      const h = hash(readFileSync(file, 'utf8'));
      let entry = state[loc];
      if (!entry && seedRev) {
        try {
          const old = execFileSync('git', ['show', `${seedRev}:${file}`], { encoding: 'utf8', maxBuffer: 64 << 20 });
          if (hash(old) === h && oldDate) entry = { hash: h, date: oldDate };
        } catch { /* file absent at seed rev → treat as new */ }
      }
      // Same page, new hash format: keep its date. Product pages did change with this release.
      if (entry && !entry.hash.startsWith(VERSION) && !loc.includes('/products/')) entry = { hash: h, date: entry.date };
      if (!entry || entry.hash !== h) { entry = { hash: h, date: TODAY }; changed++; }
      state[loc] = entry;
      return `<url>\n    <loc>${loc}</loc>\n    <lastmod>${entry.date}</lastmod>`;
    });

  writeFileSync(SITEMAP, sm);
  writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
  console.log(`✓ sitemap lastmod: ${changed} page(s) dated ${TODAY}, ${Object.keys(state).length} tracked`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
