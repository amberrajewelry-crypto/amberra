#!/usr/bin/env node
// Last build step (vercel.json buildCommand): makes every page paint from the first response.
// 1. Google Fonts <link>s -> inline @font-face from /fonts/fonts.css (self-hosted woff2, no 3rd-party
//    connection before first paint).
// 2. Beasties: CSS rules used by the page's own markup are inlined, style.css / amberra.css load async
//    (media swap). Elements built later by JS get their rules when the full sheet arrives.
// Idempotent: pages already processed (data-perf marker) are skipped.
// Usage: node scripts/perf-html.mjs [file.html ...]   (no args = whole site)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import Beasties from 'beasties';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'graphify-out', 'vendor', 'docs', 'screenshots',
  'scripts', 'data', 'i18n', 'models', 'audio', 'images', 'fonts', '.vercel', 'api']);
const SKIP_FILES = new Set(['demo-fluid.html', 'scroll-scrub.html', 'index-raw.html',
  'index-mobile.html', 'index-redirect.html']);
const MARKER = 'data-perf="1"';
const FONT_CSS = readFileSync(path.join(ROOT, 'fonts/fonts.css'), 'utf8').trim();
// Core Latin files used above the fold on every page: preloaded = fetched with the HTML head at
// High priority (fonts found via CSS are VeryHigh and count as render-blocking for Lighthouse)
const PRELOAD_FACES = [["Cormorant Garamond", "normal"], ["Cormorant Garamond", "italic"],
  ["Montserrat", "normal"]];
const FONT_PRELOADS = PRELOAD_FACES.map(([fam, style]) => {
  const face = FONT_CSS.match(/@font-face\{[^}]*\}/g).find((f) => f.includes(`font-family:'${fam}'`)
    && f.includes(`font-style:${style}`) && /-core\.woff2/.test(f));
  if (!face) throw new Error(`perf-html: no core face for ${fam} ${style}`);
  const url = face.match(/url\(([^)]+)\)/)[1];
  return `<link rel="preload" href="${url}" as="font" type="font/woff2" crossorigin>`;
}).join('\n');
const GF_LINK_RE =/<link\b[^>]*href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"[^>]*>\s*/g;
const GF_NOSCRIPT_RE = /<noscript>\s*<link\b[^>]*fonts\.googleapis\.com[^>]*>\s*<\/noscript>\s*/g;
const GF_PRECONNECT_RE =
  /<link\b[^>]*rel="(?:preconnect|dns-prefetch)"[^>]*href="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>\s*/g;

const sheetCache = new Map();
class CachedBeasties extends Beasties {
  readFile(filename) {
    if (!sheetCache.has(filename)) sheetCache.set(filename, super.readFile(filename));
    return sheetCache.get(filename);
  }
}
const beasties = new CachedBeasties({
  path: ROOT,
  publicPath: '/',
  preload: 'media',        // <link media="print" onload="this.media='all'"> + noscript
  noscriptFallback: true,
  pruneSource: false,      // full sheet stays intact for JS-built UI
  inlineFonts: false,
  preloadFonts: false,
  compress: true,
  mergeStylesheets: true,
  reduceInlineStyles: false,
  // state classes set by JS (html.ck-pre in <head>, body.ck-open, RTL/lang) never match the static
  // markup but shape the first screen: keep them inline, otherwise the async sheet shifts layout
  // + product cards that shop.js re-renders from the API (.pc, .pc-slides, .pc-wish …)
  allowRules: [/\b(?:html|body)\.[\w-]/, /\.pc(?![\w])/, /\.pc-[\w-]/, /\.reveal\b/, /\[dir[=\]]/, /\[lang[|~^]?=/, /:lang\(/],
  logLevel: 'error',
});

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name) && !name.startsWith('.')) walk(p, out);
    } else if (name.endsWith('.html') && !SKIP_FILES.has(name) && !/^google[0-9a-f]+\.html$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

function swapFonts(html) {
  if (!GF_LINK_RE.test(html)) return html;
  GF_LINK_RE.lastIndex = 0;
  let placed = false;
  html = html.replace(GF_NOSCRIPT_RE, '').replace(GF_PRECONNECT_RE, '');
  return html.replace(GF_LINK_RE, () => {
    if (placed) return '';
    placed = true;
    return `${FONT_PRELOADS}\n<style id="ff">${FONT_CSS}</style>\n`;
  });
}

async function processFile(file) {
  const src = readFileSync(file, 'utf8');
  if (src.includes(MARKER) || !/<head[\s>]/i.test(src)) return 'skip';
  let html = swapFonts(src);
  if (/<link\b[^>]*rel="stylesheet"[^>]*href="(?:\/|\.\.\/)*(?:style|amberra)\.css/.test(html)) {
    html = await beasties.process(html);
  }
  html = html.replace(/<html\b/i, `<html ${MARKER}`);
  writeFileSync(file, html);
  return 'ok';
}

const files = process.argv.length > 2 ? process.argv.slice(2).map((f) => path.resolve(f)) : walk(ROOT, []);
const t0 = Date.now();
let ok = 0;
let failed = 0;
for (const f of files) {
  try {
    if ((await processFile(f)) === 'ok') ok += 1;
  } catch (e) {
    failed += 1;
    console.error(`perf-html: ${path.relative(ROOT, f)}: ${e.message}`);
  }
}
console.log(`perf-html: ${ok} pages optimized, ${failed} failed, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (failed) process.exit(1);
