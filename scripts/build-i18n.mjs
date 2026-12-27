#!/usr/bin/env node
// Build translated copies of the site: /ru/, /de/, /fr/, /es/ from the English
// pages + translation memory data/i18n/<lang>.json (keys from i18n-core.js).
//   node scripts/build-i18n.mjs extract   → data/i18n/source.json (all EN segments)
//   node scripts/build-i18n.mjs build     → <lang>/**.html + hreflang/switcher on EN pages
//   node scripts/build-i18n.mjs check     → coverage per language (missing keys)
// EN pages are only rewritten in place on Vercel (VERCEL=1) or with --en, so the
// repo's tracked sources stay clean locally.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseHTML } = require('linkedom');
const core = require('../i18n-core.js');

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SITE = 'https://www.amberrajewelry.com';
// EN + Indonesian (Vladimir 09.12: market is Bali) + Georgian (27.12: the seller is a Georgian entrepreneur).
// The other 12 were removed; 301s in vercel.json.
export const LANGS = ['id', 'ka'];
const NAMES = { en: 'English', ru: 'Русский', de: 'Deutsch', fr: 'Français', es: 'Español', it: 'Italiano', pt: 'Português', tr: 'Türkçe', ar: 'العربية', zh: '中文', ja: '日本語', ko: '한국어', id: 'Bahasa Indonesia', hi: 'हिन्दी', ka: 'ქართული' };
const DIRS = ['products', 'journal', 'collections', 'amber', 'shop'];
const EXCLUDE = new Set(['about.html', 'catalog.html', 'demo-fluid.html', 'scroll-scrub.html',
  'index-mobile.html', 'index-raw.html', 'index-redirect.html']);
// Pages 301-redirected in vercel.json (e.g. /shop/rings → /rings) must not get translated twins.
for (const r of JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).redirects || [])
  if (!r.source.includes(':')) EXCLUDE.add(r.source.replace(/^\//, '') + '.html');
const I18N_DIR = path.join(ROOT, 'data', 'i18n');
const META_DESC_MAX = 160;
const META_SEL = ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]',
  'meta[name="twitter:title"]', 'meta[name="twitter:description"]', 'meta[property="og:image:alt"]'];

function pages() {
  const out = fs.readdirSync(ROOT).filter(f => f.endsWith('.html') && !EXCLUDE.has(f) && !/^google[0-9a-f]+\.html$/.test(f));
  for (const d of DIRS) {
    const dir = path.join(ROOT, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.html') && !EXCLUDE.has(`${d}/${f}`)) out.push(`${d}/${f}`);
  }
  return out.sort();
}
// file → clean URL path ('index.html' → '/', 'shop/rings.html' → '/shop/rings')
const urlPath = f => (f === 'index.html' ? '/' : '/' + f.replace(/\.html$/, '').replace(/\/index$/, ''));

function load(file) {
  return parseHTML(fs.readFileSync(path.join(ROOT, file), 'utf8')).document;
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = s => esc(s).replace(/"/g, '&quot;');

// Visit every translatable unit of a document.
function visit(doc, { seg, text, attr }) {
  const title = doc.querySelector('title');
  if (title && core.translatable(title.textContent)) attr(title, '#text', core.norm(title.textContent).trim());
  for (const sel of META_SEL) for (const m of doc.querySelectorAll(sel)) {
    const v = m.getAttribute('content');
    if (v && core.translatable(v)) attr(m, 'content', core.norm(v).trim());
  }
  const body = doc.body;
  if (!body) return;
  for (const el of body.querySelectorAll('[title],[alt],[placeholder],[aria-label]')) {
    for (const a of core.ATTRS) {
      const v = el.getAttribute(a);
      if (v && core.translatable(v)) attr(el, a, core.norm(v).trim());
    }
  }
  core.walk(body, seg, text);
}

// --live: also read the English pages as Vercel built them (Airtable products can be
// newer than the repo copies) and the live product feed.
async function extractLive(add) {
  const LIVE_CONCURRENCY = 2;
  const sm = await (await fetch(`${SITE}/sitemap.xml`)).text();
  const langRe = new RegExp(`^${SITE}/(${LANGS.join('|')})(/|$)`);
  const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(u => !langRe.test(u));
  let i = 0, n = 0;
  const worker = async () => {
    while (i < urls.length) {
      const u = urls[i++];
      try {
        const html = await (await fetch(u, { headers: { 'user-agent': 'amberra-i18n-sync bot' } })).text();
        const { document } = parseHTML(html);
        const label = 'live:' + (u.slice(SITE.length) || '/');
        visit(document, { seg: (el, s) => add(s.key, label), text: t => add(core.norm(core.textOf(t)).trim(), label), attr: (el, a, v) => add(v, label) });
        n++;
      } catch { /* skip unreachable page */ }
    }
  };
  await Promise.all(Array.from({ length: LIVE_CONCURRENCY }, worker));
  try {
    const feed = await (await fetch(`${SITE}/api/products`)).json();
    const list = Array.isArray(feed) ? feed : feed.products || feed.records || [];
    const TEXT_FIELDS = /^(material|desc|description|stone|metal|closure|chain|collection|care|details|story)$/i;
    for (const p of list) for (const [k, v] of Object.entries(p.fields || p)) {
      if (TEXT_FIELDS.test(k) && typeof v === 'string' && core.translatable(v)) add(core.norm(v).trim(), 'runtime');
    }
  } catch { /* feed unavailable */ }
  console.log(`  live: ${n}/${urls.length} EN pages + product feed`);
}

async function extract() {
  const src = {};
  const add = (k, file) => { if (!k) return; (src[k] ||= []).includes(file) || src[k].push(file); };
  for (const f of pages()) {
    visit(load(f), {
      seg: (el, s) => add(s.key, f),
      text: n => add(core.norm(core.textOf(n)).trim(), f),
      attr: (el, a, v) => add(v, f),
    });
  }
  // dynamic content rendered by JS (drawer, cards, quick view) comes from these
  const prods = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products.json'), 'utf8'));
  const list = Array.isArray(prods) ? prods : prods.products || [];
  for (const p of list) for (const k of ['material', 'desc', 'description', 'stone', 'metal', 'closure', 'chain', 'collection']) {
    const v = p[k];
    if (typeof v === 'string' && core.translatable(v)) add(core.norm(v).trim(), 'data/products.json');
  }
  const extra = path.join(I18N_DIR, 'runtime-strings.json'); // collected from rendered pages
  if (fs.existsSync(extra)) for (const k of JSON.parse(fs.readFileSync(extra, 'utf8'))) add(k, 'runtime');
  if (process.argv.includes('--live')) await extractLive(add);
  fs.mkdirSync(I18N_DIR, { recursive: true });
  fs.writeFileSync(path.join(I18N_DIR, 'source.json'), JSON.stringify(src, null, 1));
  const words = Object.keys(src).reduce((n, k) => n + k.split(/\s+/).length, 0);
  console.log(`✓ ${Object.keys(src).length} segments, ~${words} words from ${pages().length} pages`);
}

function dict(lang) {
  const f = path.join(I18N_DIR, `${lang}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}

// Rebuild a segment element from a translated placeholder string, reusing the
// original inline nodes (same algorithm as the browser runtime i18n.js).
function applySeg(el, s, v) {
  const tree = core.parse(v);
  if (!tree) return false;
  const doc = el.ownerDocument, used = new Set();
  const build = nodes => {
    const out = [];
    for (const n of nodes) {
      if (n.t !== undefined) { out.push(doc.createTextNode(n.t)); continue; }
      const p = s.parts[n.i];
      if (!p || used.has(n.i)) return null;
      used.add(n.i);
      if (!n.atom) {
        const inner = build(n.kids);
        if (!inner) return null;
        while (p.firstChild) p.removeChild(p.firstChild);
        inner.forEach(x => p.appendChild(x));
      }
      out.push(p);
    }
    return out;
  };
  const nodes = build(tree.kids);
  if (!nodes) return false;
  if (s.lead) nodes.unshift(doc.createTextNode(' '));
  if (s.trail) nodes.push(doc.createTextNode(' '));
  while (el.firstChild) el.removeChild(el.firstChild);
  nodes.forEach(x => el.appendChild(x));
  return true;
}

const PAGE_SET = new Set();
const DYN = new Set(); // keys inside [data-i18n]: app.js rewrites them after load
const VER = (process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now())).slice(0, 8);
function localizeHref(href, lang) {
  if (!href) return href;
  let h = href, abs = false;
  if (h.startsWith(SITE)) { h = h.slice(SITE.length) || '/'; abs = true; }
  if (!h.startsWith('/') || h.startsWith('//')) return href;
  const m = h.match(/^([^?#]*)(.*)$/);
  const p = m[1].replace(/\.html$/, '').replace(/\/$/, '') || '/';
  if (!PAGE_SET.has(p)) return href;
  const out = `/${lang}${p === '/' ? '' : p}${m[2]}`;
  return abs ? SITE + out : out;
}

function hreflangBlock(p) {
  const u = l => `${SITE}${l === 'en' ? '' : '/' + l}${p === '/' ? (l === 'en' ? '/' : '') : p}`;
  return ['en', ...LANGS].map(l => `<link rel="alternate" hreflang="${l}" href="${u(l)}">`).join('')
    + `<link rel="alternate" hreflang="x-default" href="${u('en')}">`;
}

function switcher(p, cur) {
  const u = l => `${l === 'en' ? '' : '/' + l}${p === '/' ? (l === 'en' ? '/' : '') : p}`;
  const a = ['en', ...LANGS].map(l => l === cur
    ? `<span aria-current="true" title="${NAMES[l]}">${l.toUpperCase()}</span>`
    : `<a href="${u(l)}" hreflang="${l}" lang="${l}" title="${NAMES[l]}" aria-label="${l.toUpperCase()} — ${NAMES[l]}" onclick="document.cookie='amb_lang=${l};path=/;max-age=31536000;samesite=lax'">${l.toUpperCase()}</a>`).join('');
  // phone header: one button with the current language, the list opens under it
  return `<nav class="amb-langs" translate="no"><button type="button" class="al-btn" aria-expanded="false" aria-label="${cur.toUpperCase()} — ${NAMES[cur]}" onclick="var b=this,n=b.parentNode,o=n.classList.toggle('open');b.setAttribute('aria-expanded',o);if(o)setTimeout(function(){document.addEventListener('click',function(e){if(!n.contains(e.target)){n.classList.remove('open');b.setAttribute('aria-expanded',false)}},{once:true})})">${cur.toUpperCase()}</button><div class="al-list">${a}</div></nav>`;
}
const SWITCH_CSS = '<style>.al-btn{display:none}.al-list{display:contents}.amb-langs{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 18px;padding:18px 16px 26px;font-family:var(--serif,"Cormorant Garamond",serif);font-size:13px;line-height:1.6}.amb-langs a,.amb-langs span{color:inherit;text-decoration:none;opacity:.75}.amb-langs a:hover{opacity:1}.amb-langs span{opacity:1}'
  // header variant: sits last in .nav-lb-r (mobile CSS hides children 1-3), inherits the icon colour (white on dark, black on .page-light)
  + '#nav-shell .amb-langs{transition:none!important;height:46px;align-self:center;padding:0 0 0 6px;gap:0 10px;flex-wrap:nowrap;font-family:var(--sans);font-size:12px;font-weight:600;letter-spacing:.14em;color:#fff}'
  + '#nav-shell .amb-langs a{display:inline-flex;align-items:center;justify-content:center;min-height:46px;min-width:32px;opacity:.6}#nav-shell .amb-langs span{display:inline-flex;align-items:center;min-height:46px}'
  + 'body.page-light #nav-shell .amb-langs{color:#000}@media(max-width:768px){#nav-shell .nav-lb-r{gap:0}#nav-shell .nav-lb-r>.nav-ico-btn:first-child{display:flex!important}#nav-shell .amb-langs{padding:0;position:relative;content-visibility:visible;contain-intrinsic-size:none}#nav-shell .al-btn{display:flex;align-items:center;justify-content:center;min-width:36px;min-height:46px;padding:0;background:none;border:0;color:inherit;font:inherit;letter-spacing:.08em;cursor:pointer}#nav-shell .al-list{display:none;position:absolute;top:100%;right:0;min-width:64px;flex-direction:column;background:#1A130B;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.25)}body.page-light #nav-shell .al-list{background:#fff;color:#000}#nav-shell .open .al-list{display:flex}#nav-shell .al-list span{display:none}#nav-shell .al-list a{opacity:1}}@media(max-width:380px){#nav-shell .nav-lb-r>.nav-ico-btn{min-width:40px}}</style>';

// Georgian letters and the lari sign are missing in Cormorant and Montserrat: Noto Serif/Sans under the same
// family names. Capitals (mtavruli) are not used in Georgian headings, wide tracking and slanted letters read badly.
const kaFace = (families, file, range) => families.map(f =>
  `@font-face{font-family:'${f}';font-style:normal;font-weight:300 700;font-display:swap;src:url(/fonts/${file}) format('woff2');unicode-range:${range}}`).join('');
const KA_SERIF = ['Cormorant Garamond', 'Cormorant SC'], KA_SANS = ['Montserrat'];
const KA_RANGE = 'U+0589,U+10D0-10FF,U+2E31', LARI = 'U+20BE';
const LANG_CSS = { ka: '<style>'
  + kaFace(KA_SERIF, 'notoserifgeorgian-ka1.woff2', KA_RANGE) + kaFace(KA_SANS, 'notosansgeorgian-ka1.woff2', KA_RANGE)
  + kaFace(KA_SERIF, 'notoserif-lari1.woff2', LARI) + kaFace(KA_SANS, 'notosans-lari1.woff2', LARI)
  + 'html[lang=ka] body,html[lang=ka] body *{text-transform:none!important;font-style:normal!important;font-variant-caps:normal!important}'
  + 'html[lang=ka] body *:not(.amb-langs):not(.amb-langs *):not(.nav-logo):not(.nav-logo *){letter-spacing:.01em!important}'
  + 'html[lang=ka] :is(h1,h2,h3){line-height:1.3;overflow-wrap:break-word}</style>' };

function decorate(doc, p, lang) {
  const head = doc.head;
  for (const l of doc.querySelectorAll('link[rel="alternate"][hreflang]')) l.remove();
  doc.documentElement.setAttribute('lang', lang);
  if (lang === 'ar') doc.documentElement.setAttribute('dir', 'rtl');
  // invisible SEO: og:locale (+ alternates) and JSON-LD inLanguage follow the page language
  const LOC = { en: 'en_US', ru: 'ru_RU', de: 'de_DE', fr: 'fr_FR', es: 'es_ES', it: 'it_IT', pt: 'pt_BR', tr: 'tr_TR',
    ar: 'ar_AE', zh: 'zh_CN', ja: 'ja_JP', ko: 'ko_KR', id: 'id_ID', hi: 'hi_IN', ka: 'ka_GE' };
  for (const m of doc.querySelectorAll('meta[property="og:locale"],meta[property="og:locale:alternate"]')) m.remove();
  head.insertAdjacentHTML('beforeend', `<meta property="og:locale" content="${LOC[lang]}">`
    + ['en', ...LANGS].filter(l => l !== lang).map(l => `<meta property="og:locale:alternate" content="${LOC[l]}">`).join(''));
  if (lang !== 'en') for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    s.textContent = s.textContent.replace(/("inLanguage"\s*:\s*)"en(?:-[A-Z]{2})?"/g, `$1"${lang}"`);
  }
  // app.js always runs in English; translation comes only from data/i18n (one source, no flicker)
  const pin = `<script>try{localStorage.setItem('amb_lang','en')}catch(e){}</script>`;
  head.insertAdjacentHTML('afterbegin', pin);
  head.insertAdjacentHTML('beforeend', hreflangBlock(p) + SWITCH_CSS + (LANG_CSS[lang] || ''));
  const bar = doc.querySelector('#nav-shell .nav-lb-r');
  if (bar) bar.insertAdjacentHTML('beforeend', switcher(p, lang));
  else (doc.querySelector('footer') || doc.body).insertAdjacentHTML('beforeend', switcher(p, lang));
}

// Rupiah on /id/ (Vladimir 09.12), lari on /ka/ (27.12), dollars on EN. Same rules as currency.js.
// step: price tags are rounded up to it; copyStep: amounts in copy (thresholds, "under $100",
// journal ranges) are plain figures rounded to it. Rates are fixed, review monthly:
// IDR frankfurter 10.12.2026; GEL National Bank of Georgia 26.12.2026.
const CURRENCY = {
  id: { code: 'IDR', rate: 18382, step: 50000, copyStep: 100000,
    fmt: v => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v) },
  ka: { code: 'GEL', rate: 2.5863, step: 5, copyStep: 10,
    fmt: v => `${String(v).replace(/\B(?=(\d{3})+$)/g, '\u00a0')}\u00a0₾` },
};
const toLocal = (usd, c) => (Number(usd) > 0 ? Math.ceil(Number(usd) * c.rate / c.step) * c.step : 0);
const copyLocal = (usd, c) => Math.round(Number(usd) * c.rate / c.copyStep) * c.copyStep;
// Dollar amounts inside translated copy ("di atas $1.000", "Hadiah di Bawah $100", "$39–$215").
// Thousands separators may be "," (EN) or "." (ID); "AUD $…" is a different currency — kept.
const DOLLAR = /(AUD\s?)?(?:US)?\$\s?(\d{1,3}(?:[.,]\d{3})+|\d+)(?![\d.,]*\d)/g;
// "$69–89": the bare second number of a range is dollars too.
const NUM = '(\\d{1,3}(?:[.,]\\d{3})+|\\d+)';
const RANGE = new RegExp('(AUD\\s?)?(?:US)?\\$\\s?' + NUM + '(\\s?[–-]\\s?)' + NUM + '(?![\\d.,]*\\d)', 'g');
const usdNum = n => Number(n.replace(/[.,]/g, ''));
const swap = (s, c) => s
  .replace(RANGE, (m, aud, a, dash, b) => (aud ? m : c.fmt(copyLocal(usdNum(a), c)) + dash + c.fmt(copyLocal(usdNum(b), c))))
  .replace(DOLLAR, (m, aud, num) => (aud ? m : c.fmt(copyLocal(usdNum(num), c))));
function localizePrices(doc, lang) {
  const c = CURRENCY[lang];
  if (!c) return;
  for (const el of doc.querySelectorAll('[data-usd]')) {
    const usd = Number(el.getAttribute('data-usd'));
    if (Number.isFinite(usd) && usd > 0) el.textContent = c.fmt(toLocal(usd, c));
  }
  const walker = doc.createTreeWalker(doc.documentElement, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const par = n.parentNode && n.parentNode.nodeName;
    if (par === 'SCRIPT' || par === 'STYLE') continue;
    if (n.nodeValue.includes('$')) n.nodeValue = swap(n.nodeValue, c);
  }
  for (const el of doc.querySelectorAll('meta[content*="$"],[title*="$"],[alt*="$"],[aria-label*="$"],[placeholder*="$"]')) {
    for (const a of ['content', 'title', 'alt', 'aria-label', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v && v.includes('$')) el.setAttribute(a, swap(v, c));
    }
  }
  const amt = doc.querySelector('meta[property="product:price:amount"]');
  const cur = doc.querySelector('meta[property="product:price:currency"]');
  if (amt && cur && cur.getAttribute('content') === 'USD') {
    amt.setAttribute('content', String(toLocal(amt.getAttribute('content'), c)));
    cur.setAttribute('content', c.code);
  }
  const conv = v => {
    if (Array.isArray(v)) return v.map(conv);
    if (typeof v === 'string') return v.includes('$') ? swap(v, c) : v;   // FAQ answers etc.
    if (!v || typeof v !== 'object') return v;
    const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, conv(x)]));
    if (o.priceCurrency === 'USD' && o.price != null && o.price !== '') { o.price = String(toLocal(o.price, c)); o.priceCurrency = c.code; }
    if (o['@type'] === 'MonetaryAmount' && o.currency === 'USD') { o.value = String(copyLocal(o.value, c)); o.currency = c.code; }
    return o;
  };
  for (const sc of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { sc.textContent = JSON.stringify(conv(JSON.parse(sc.textContent))); } catch (e) { /* leave as is */ }
  }
}

function build() {
  const files = pages();
  for (const f of files) PAGE_SET.add(urlPath(f));
  const onVercel = process.env.VERCEL === '1' || process.argv.includes('--en');
  const report = [];
  for (const lang of LANGS) {
    const d = dict(lang);
    let hit = 0, miss = 0;
    for (const f of files) {
      const doc = load(f), p = urlPath(f);
      const segs = [], texts = [], attrs = [];
      visit(doc, { seg: (el, s) => segs.push([el, s]), text: n => texts.push(n), attr: (el, a, v) => attrs.push([el, a, v]) });
      for (const [el, a, v] of attrs) {
        const t = core.lookup(d, v);
        if (!t) { miss++; continue; }
        hit++;
        if (a === '#text') el.textContent = t; else el.setAttribute(a, t);
      }
      for (const [el, s] of segs) {
        if (el.closest && el.closest('[data-i18n],[data-i18n-ph]')) DYN.add(s.key);
        const t = core.lookup(d, s.key);
        if (t && applySeg(el, s, t)) hit++; else miss++;
      }
      for (const n of texts) {
        const raw = core.textOf(n), k = core.norm(raw).trim(), t = core.lookup(d, k);
        if (!t) { miss++; continue; }
        hit++;
        n.nodeValue = (/^\s/.test(raw) ? ' ' : '') + t + (/\s$/.test(raw) ? ' ' : '');
      }
      // JSON-LD: translate string values that exist in the memory (descriptions, FAQ, breadcrumbs)
      for (const sc of doc.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const tr = v => (typeof v === 'string' ? (core.lookup(d, core.norm(v).trim()) || v)
            : Array.isArray(v) ? v.map(tr) : v && typeof v === 'object'
              ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, (k === 'url' || k === '@id' || k === 'item') && typeof x === 'string' && !/#(organization|website|logo)$/.test(x) ? localizeHref(x, lang) : /^(@context|@type|@id|url|image|logo|sku|gtin|mpn|priceCurrency|price|email|telephone|sameAs|contentUrl)$/.test(k) ? x : tr(x)])) : v);
          sc.textContent = JSON.stringify(tr(JSON.parse(sc.textContent)));
        } catch (e) { if (process.env.I18N_DEBUG) console.error("ld+json", f, e.message); }
      }
      for (const a of doc.querySelectorAll('a[href]')) a.setAttribute('href', localizeHref(a.getAttribute('href'), lang));
      const canon = `${SITE}/${lang}${p === '/' ? '' : p}`;
      const c = doc.querySelector('link[rel="canonical"]');
      if (c) c.setAttribute('href', canon);
      const og = doc.querySelector('meta[property="og:url"]');
      if (og) og.setAttribute('content', canon);
      for (const el of doc.querySelectorAll('[data-i18n],[data-i18n-ph]')) { el.removeAttribute('data-i18n'); el.removeAttribute('data-i18n-ph'); }
      doc.documentElement.setAttribute('data-i18n-lang', lang);
      localizePrices(doc, lang);
      // Translations run longer than EN: keep the search snippet within 160 chars (cut on a word).
      for (const md of doc.querySelectorAll('meta[name="description"]')) {
        const t = md.getAttribute('content') || '';
        if (t.length > META_DESC_MAX) md.setAttribute('content', t.slice(0, META_DESC_MAX - 3).replace(/[\s,;:·—-]+\S*$/, '') + '…');
      }
      decorate(doc, p, lang);
      const body = doc.body;
      doc.documentElement.setAttribute('data-i18nv', VER);
      body.insertAdjacentHTML('beforeend', `<script src="/i18n-core.js?v=${VER}" defer></script><script src="/i18n.js?v=${VER}" defer></script>`);
      const out = path.join(ROOT, lang, f);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, doc.toString());
    }
    report.push(`${lang}: ${hit}/${hit + miss} units (${(100 * hit / Math.max(hit + miss, 1)).toFixed(1)}%)`);
    if (miss) console.warn(`⚠  i18n ${lang}: ${miss} untranslated units — run scripts/i18n-sync.sh`);
    // slim runtime dictionary: only what JS renders after load
    const src = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'source.json'), 'utf8'));
    const rt = {};
    for (const [k, where] of Object.entries(src)) {
      if (where.includes('data/products.json') || where.includes('runtime') || where.length >= 20 || DYN.has(k) || (k.length <= 60 && !/<\d/.test(k))) {
        const t = core.lookup(d, k);
        if (t) rt[k] = t;
      }
    }
    // strings only app.js renders (order form etc.), even before source.json is refreshed
    for (const k of JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'runtime-strings.json'), 'utf8'))) {
      const t = core.lookup(d, k);
      if (t) rt[k] = t;
    }
    // inline parts of translated segments ('<0>Home</0> <1>Shop</1>' → Home, Shop):
    // app.js rewrites single [data-i18n] links with its own partial tables, so the
    // runtime layer must know each part on its own.
    const leaf = s => (/<\/?\d+\/?>/.test(s) ? null : s.trim());
    for (const [k, v] of Object.entries(d)) {
      if (!/<\d+>/.test(k) || !core.lookup(d, k)) continue;
      const a = core.parse(k), b = core.parse(v);
      if (!a || !b) continue;
      const map = new Map();
      const grab = (n, into) => n.kids.forEach(c => { if (c.i !== undefined && !c.atom) { into.set(c.i, c.kids.map(x => (x.t !== undefined ? x.t : '<n>')).join('')); grab(c, into); } });
      const ma = new Map(), mb = new Map();
      grab(a, ma); grab(b, mb);
      for (const [i, en] of ma) {
        const e = leaf(en), t = leaf(mb.get(i) || '');
        if (e && t && !e.includes('<n>') && !t.includes('<n>') && core.translatable(e) && !(e in rt)) map.set(e, t);
      }
      for (const [e, t] of map) rt[e] = t;
    }
    fs.mkdirSync(path.join(ROOT, 'i18n'), { recursive: true });
    if (CURRENCY[lang]) for (const k of Object.keys(rt)) if (rt[k].includes('$')) rt[k] = swap(rt[k], CURRENCY[lang]);
    fs.writeFileSync(path.join(ROOT, 'i18n', `${lang}.json`), JSON.stringify(rt));
  }
  const routes = fs.readFileSync(path.join(ROOT, 'middleware.js'), 'utf8');
  const missingRoutes = [...PAGE_SET].filter(p => !/^\/(products|journal|collections|amber|shop)\//.test(p) && !routes.includes(`'${p}'`));
  if (missingRoutes.length) console.warn('⚠  middleware.js ROOT_PAGES lacks: ' + missingRoutes.join(' '));
  const sm = path.join(ROOT, 'sitemap.xml');
  if (onVercel && fs.existsSync(sm)) {
    // noindex pages (cookies, privacy, terms, photo-credits) must not be listed in the sitemap.
    const noindex = new Set(files.filter(f => /<meta[^>]+name="robots"[^>]+noindex/i
      .test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).map(urlPath));
    const xml = fs.readFileSync(sm, 'utf8');
    // A translated page changes together with its English original, so it carries the same date.
    const dates = new Map([...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)</g)].map(m => [m[1].replace(SITE, '') || '/', m[2]]));
    const urls = [...PAGE_SET].filter(p => !noindex.has(p)).flatMap(p => LANGS.map(l =>
      `<url><loc>${SITE}/${l}${p === '/' ? '' : p}</loc>${dates.has(p) ? `<lastmod>${dates.get(p)}</lastmod>` : ''}</url>`)).join('\n');
    fs.writeFileSync(sm, xml.replace('</urlset>', urls + '\n</urlset>'));
  }
  if (onVercel) for (const f of files) {
    const doc = load(f);
    decorate(doc, urlPath(f), 'en');
    fs.writeFileSync(path.join(ROOT, f), doc.toString());
  }
  console.log(`✓ i18n: ${files.length} pages × ${LANGS.length} langs${onVercel ? ' + EN hreflang' : ''}\n  ` + report.join('\n  '));
}

function check() {
  const src = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'source.json'), 'utf8'));
  let bad = 0;
  for (const lang of LANGS) {
    const d = dict(lang);
    const missing = Object.keys(src).filter(k => !core.lookup(d, k));
    if (missing.length) bad++;
    console.log(`${lang}: ${Object.keys(src).length - missing.length}/${Object.keys(src).length}` + (missing.length ? `  missing e.g. ${JSON.stringify(missing.slice(0, 3))}` : ' ✓'));
  }
  process.exitCode = bad ? 1 : 0;
}

const cmd = process.argv[2] || 'build';
if (cmd !== 'lint' && cmd !== 'numdiff') await ({ extract, build, check })[cmd]();

// node scripts/build-i18n.mjs lint [lang...] — automatic proofreading of the memory
export function lint(langs) {
  const SCRIPT = { ru: /\p{Script=Cyrillic}/u, zh: /\p{Script=Han}/u, ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
    ko: /\p{Script=Hangul}/u, ar: /\p{Script=Arabic}/u, hi: /\p{Script=Devanagari}/u, ka: /\p{Script=Georgian}/u };
  const src = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'source.json'), 'utf8'));
  const nums = s => (s.replace(/<\/?\d+\/?>/g, ' ').match(/\d+(?:[.,]\d+)?/g) || []).map(x => x.replace(',', '.')).sort().join(' ');
  const plain = s => s.replace(/<\/?\d+\/?>/g, ' ').replace(/\s+/g, ' ').trim();
  const out = [];
  for (const lang of langs) {
    const f = path.join(I18N_DIR, `${lang}.json`);
    if (!fs.existsSync(f)) continue;
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    const issues = { script: [], numbers: [], same: [], brand: [], handle: [] };
    for (const k of Object.keys(src)) {
      const v = d[k];
      if (typeof v !== 'string') continue;
      const pk = plain(k), pv = plain(v), words = (pk.match(/\p{L}{3,}/gu) || []).length;
      if (SCRIPT[lang] && words >= 2 && !SCRIPT[lang].test(pv)) issues.script.push(k);
      if (nums(k) !== nums(v)) issues.numbers.push(k);
      if (!SCRIPT[lang] && words >= 5 && pk === pv) issues.same.push(k);
      if ((k.match(/AMBERRA/g) || []).length > (v.match(/AMBERRA/gi) || []).length) issues.brand.push(k);
      for (const h of k.match(/@[\w.]+|[\w.+-]+@[\w-]+\.\w+|https?:\/\/\S+/g) || []) if (!v.includes(h)) { issues.handle.push(k); break; }
    }
    out.push({ lang, ...Object.fromEntries(Object.entries(issues).map(([n, a]) => [n, a.length])) });
    fs.writeFileSync(path.join(ROOT, '.i18n-lint-' + lang + '.json'), JSON.stringify(issues, null, 1));
  }
  console.table(out);
}
if (process.argv[2] === 'lint') lint(process.argv.slice(3).length ? process.argv.slice(3) : LANGS);
if (process.argv[2] === 'numdiff') {
  const lang = process.argv[3];
  const d = JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${lang}.json`), 'utf8'));
  const iss = JSON.parse(fs.readFileSync(path.join(ROOT, `.i18n-lint-${lang}.json`), 'utf8'));
  const n = s => (s.replace(/<\/?\d+\/?>/g, ' ').match(/\d+(?:[.,]\d+)?/g) || []).map(x => x.replace(',', '.'));
  for (const k of iss.numbers) {
    const a = n(k), b = n(d[k]);
    const miss = a.filter(x => !b.includes(x)), extra = b.filter(x => !a.includes(x));
    if (process.argv[4] && !miss.includes(process.argv[4])) continue;
    console.log(`${JSON.stringify(miss)} → ${JSON.stringify(extra)} | ${k.slice(0, 70)}` + (process.argv[4] ? `\n   EN: ${k}\n   ${lang}: ${d[k]}` : ""));
  }
}
