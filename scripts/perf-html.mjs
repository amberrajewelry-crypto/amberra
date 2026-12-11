#!/usr/bin/env node
// Last build step (vercel.json buildCommand): makes every page paint from the first response.
// 1. Google Fonts <link>s -> inline @font-face from /fonts/fonts.css (self-hosted woff2, no 3rd-party
//    connection before first paint).
// 2. Beasties: CSS rules used by the page's own markup are inlined, style.css / amberra.css load async
//    (media swap). Elements built later by JS get their rules when the full sheet arrives.
// Idempotent: pages already processed (data-perf marker) only get their critical CSS rebuilt.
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

// 3. Page-to-page motion + reveal: cards below the first screen fade up once when scrolled to
//    (never above the fold: LCP untouched; class removed after, own hover styles return).
//    Runs on load: page scripts re-render the category grids after DOMContentLoaded.
// Page-to-page motion (inline: the opt-in must be parsed before the new page's first paint,
//    the async full sheet is too late). Cross-document View Transitions: soft fade, header held in
//    place, product photo morphs card -> #pp-main. Speculation rules: same-origin pages prefetched
//    on hover (prefetch only, no prerender: analytics must not fire for pages never opened).
//    Browsers without support ignore both. Reduced motion: no transition.
const VT_CSS = `@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}
#nav-shell{view-transition-name:site-header}#pp-main{view-transition-name:pimg}
::view-transition-old(root){animation:vt-out .28s cubic-bezier(.4,0,1,1) both}
::view-transition-new(root){animation:vt-in .45s cubic-bezier(0,0,.2,1) .08s both}
::view-transition-group(pimg){animation-duration:.55s;animation-timing-function:cubic-bezier(.25,.1,.25,1)}
::view-transition-group(site-header){animation-duration:.35s}
@keyframes vt-out{to{opacity:0}}@keyframes vt-in{from{opacity:0}}
.rv{opacity:0;transform:translateY(14px)}.rv.rv-in{opacity:1;transform:none;transition:opacity .6s cubic-bezier(0,0,.2,1),transform .6s cubic-bezier(0,0,.2,1)}}`.replace(/\n/g, '');
// Clicked card photo gets the shared name; #pp-main gives it up so names stay unique on the page.
// Category cards are <div onclick="location.href=...">: rules can't see them, so hovering one adds
// a one-URL prefetch rule.
const VT_JS = `(function(){var P='a[href*="/products/"],[onclick*="location.href=\\'/products/"]',seen={};
function card(t){var el=t.closest&&t.closest(P);if(!el||el.target)return null;return el.closest('.pc,.pp-rel-card,.coll-card,.d-rel-card')||el}
document.addEventListener('click',function(e){var c=card(e.target);if(!c)return;var i=c.querySelector('img');if(!i)return;var m=document.getElementById('pp-main');if(m&&m!==i)m.style.viewTransitionName='none';i.style.viewTransitionName='pimg'},true);
document.addEventListener('pointerover',function(e){var el=e.target.closest&&e.target.closest('[onclick*="location.href=\\'/products/"]');if(!el)return;var u=(el.getAttribute('onclick').match(/location\\.href='([^']+)'/)||[])[1];if(!u||seen[u]||!HTMLScriptElement.supports||!HTMLScriptElement.supports('speculationrules'))return;seen[u]=1;var s=document.createElement('script');s.type='speculationrules';s.textContent=JSON.stringify({prefetch:[{urls:[u]}]});document.head.appendChild(s)},{passive:true});
addEventListener('pageshow',function(){document.querySelectorAll('img[style*="view-transition-name"]').forEach(function(i){i.style.viewTransitionName=''})})})();
(function(){if(!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
function init(){var vh=innerHeight,els=[].slice.call(document.querySelectorAll('.pc,.coll-card,.jg-card,.cc,.jc,.pp-rel-card')).filter(function(e){var r=e.getBoundingClientRect();return r.height>0&&r.top>vh});if(!els.length)return;
var io=new IntersectionObserver(function(en){var k=0;en.forEach(function(x){if(!x.isIntersecting)return;var e=x.target,d=Math.min(k++,6)*60;io.unobserve(e);e.style.transitionDelay=d+'ms';e.classList.add('rv-in');setTimeout(function(){e.classList.remove('rv','rv-in');e.style.transitionDelay=''},700+d)})},{rootMargin:'0px 0px -6% 0px'});
els.forEach(function(e){e.classList.add('rv');io.observe(e)})}
if(document.readyState==='complete')init();else addEventListener('load',init)})();
(function(){var S='h1,h2,.hero-title,.s-title,.ab-title',MINPX=17;function fit(){document.querySelectorAll(S).forEach(function(e){if(e.querySelector('br')||e.offsetWidth<40)return;if(e.dataset.fs0===undefined)e.dataset.fs0=e.style.fontSize;e.style.fontSize=e.dataset.fs0;e.style.whiteSpace='';var cs=getComputedStyle(e),fs=parseFloat(cs.fontSize),lh=parseFloat(cs.lineHeight)||fs*1.2;if(e.offsetHeight<lh*1.5)return;var w=Math.min(e.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight),innerWidth-40);e.style.whiteSpace='nowrap';var r=w/(e.scrollWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight));if(r>=1)return;if(fs*r*.97<MINPX){e.style.whiteSpace='';return}e.style.fontSize=(fs*r*.97).toFixed(1)+'px';if(e.scrollWidth>e.clientWidth+1){e.style.whiteSpace='';e.style.fontSize=e.dataset.fs0}})}var t;addEventListener('resize',function(){clearTimeout(t);t=setTimeout(fit,150)});addEventListener('DOMContentLoaded',function(){fit();document.fonts&&document.fonts.ready.then(fit)});addEventListener('load',fit)})();
addEventListener('DOMContentLoaded',function(){var f=document.querySelector('footer');if(!f||!('IntersectionObserver' in window))return;new IntersectionObserver(function(e){document.body.classList.toggle('fab-foot',e[0].isIntersecting)},{rootMargin:'0px 0px -60px 0px'}).observe(f)});`.replace(/\n/g, '');
const SPEC_RULES = JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: '/*' },
  { not: { href_matches: ['/api/*', '/*\\?*', '/cart', '/checkout', '/*.pdf'] } },
  { not: { selector_matches: '[target],[download],[rel~=nofollow]' } }] }, eagerness: 'moderate' }] });
const PAGE_MOTION = `<style id="vt">${VT_CSS}</style>\n<script type="speculationrules">${SPEC_RULES}</script>\n`
  + `<script id="vt-js">${VT_JS}</script>\n`;

function addPageTransitions(html) {
  if (html.includes('id="vt"')) return html;
  return html.replace(/<\/head>/i, `${PAGE_MOTION}</head>`);
}

// Already-processed page: drop its inlined critical CSS and restore the plain sheet link, so the
// critical block is rebuilt from the current style.css (a stale block made the cookie bar jump, CLS).
const CRIT_RE = /<style>(?:(?!<\/style>)[\s\S])*<\/style><link rel="stylesheet" href="([^"]+)" media="print" onload="this\.media='all'"><noscript><link rel="stylesheet" href="\1"><\/noscript>/;
async function refreshCritical(file, src) {
  if (!CRIT_RE.test(src)) return 'skip';
  const html = await beasties.process(src.replace(CRIT_RE, '<link rel="stylesheet" href="$1">'));
  if (html === src) return 'skip';
  writeFileSync(file, html);
  return 'ok';
}

async function processFile(file) {
  const src = readFileSync(file, 'utf8');
  if (!/<head[\s>]/i.test(src)) return 'skip';
  if (src.includes(MARKER)) return refreshCritical(file, src);
  let html = swapFonts(src);
  if (/<link\b[^>]*rel="stylesheet"[^>]*href="(?:\/|\.\.\/)*(?:style|amberra)\.css/.test(html)) {
    html = await beasties.process(html);
  }
  html = addPageTransitions(html);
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
