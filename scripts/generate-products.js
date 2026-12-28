// scripts/generate-products.js
// Runs at Vercel build time — generates static product pages from Airtable

const fs   = require('fs');
const SHARED = require('./generate-categories.js'); // one header/footer for the whole site
const path = require('path');
const nimg = require('./img-norm');
const { reviewsFor } = require('./sample-reviews');
const { attachExtras, variantLabel, isSoldOut } = require('./catalog-extra');
const { srcset } = nimg;
const HERO_SIZES = '(max-width:900px) 92vw, 720px';
const absImg = (i) => nimg(absImg0(i));
// Gallery strip: <name>-t160.webp (scripts/thumbs.py) instead of the full photo when it exists
const thumbOf = (g) => {
  const t = String(g).replace(/\.(?:webp|jpe?g|png)(\?.*)?$/i, '-t160.webp');
  return t !== g && t.startsWith('/') && fs.existsSync(path.join(__dirname, '..', t)) ? t : g;
};

const BASE_ID  = 'apprPtQw98iLfe0rF';
const TABLE_ID = 'tblg9KjmXRv9u0dzv';
// Own one-line description per piece (Airtable repeats one text for a whole design family).
const TAGLINES = require('../data/taglines.json');
const { pickRelated } = require('./related.js');
const PAT      = process.env.AIRTABLE_PAT;
const SITE     = 'https://www.amberrajewelry.com';
const WA_URL   = 'https://wa.me/6287853867120';
const TODAY    = new Date().toISOString().slice(0, 10);
const LANGS    = ['en','id','ka'];

// ── helpers ──────────────────────────────────────────────────────────────────

const { toSlug, assignSlugs } = require('./slug');
// One asset version for every page: the tag scripts/cache-bust.mjs writes to data/asset-version.json.
const ASSET_V = require('../data/asset-version.json').v;

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const TYPE_NOUN = { rings: 'Ring', earrings: 'Earrings', pendants: 'Pendant', bracelets: 'Bracelet', chains: 'Chain' };
// Local webp product images (NUM.webp) — used to upgrade Airtable's /img/NUM.jpg URLs.
const _WEBP_NUMS = new Set((() => { try { return fs.readdirSync(path.join(__dirname, '..', 'images', 'products')).map(f => (f.match(/(\d+)\.webp/) || [])[1]).filter(Boolean); } catch { return []; } })());
function absImg0(img) {
  if (!img) return '';
  let u = String(img);
  // Normalize bare/canonical host → www (matches canonical, kills host-mismatch for OG/schema).
  u = u.replace(/^https?:\/\/(www\.)?amberra-jewelry\.com\//i, 'https://www.amberrajewelry.com/');
  // Upgrade /img/{NUM}.{jpg,png} → /images/products/{NUM}.webp only when a local webp exists.
  const m = u.match(/\/img\/(\d+)\.(?:jpe?g|png)/i);
  if (m && _WEBP_NUMS.has(m[1])) u = u.replace(/\/img\/(\d+)\.(?:jpe?g|png)/i, `/images/products/${m[1]}.webp`);
  u = /^https?:/.test(u) ? u : `${SITE}/${u.replace(/^\//, '')}`;
  // Bust immutable CDN cache when product webp content changes (bg-removed → transparent). Bump on re-export.
  if (/\/images\/products\/\d+\.webp$/.test(u)) u += '?v=10';
  return u;
}
// Duplicate-name SKUs get their jewelry type appended so links/titles are distinct.
function displayName(prod) { const n = TYPE_NOUN[prod.cat] || ''; return (prod.dup && n) ? `${prod.name} ${n}` : prod.name; }

// For a local /images/*.{jpg,png} URL, return its .webp sibling absolute URL — but
// only if that .webp actually exists on disk. Lets the static grid ship webp (light)
// instead of the heavy original, which the client-side render already loads on top.
// Same-origin path for visible <img> (absolute URLs stay only in OG/schema): images keep loading on previews / host changes.
function relImg(u) { return String(u || '').replace(SITE, ''); }

function webpSibling(absUrl) {
  const rel = String(absUrl).replace(/^https?:\/\/[^/]+\//, '').split('?')[0];
  if (!/^images\/.+\.(jpe?g|png)$/i.test(rel)) return null;
  const webpRel = rel.replace(/\.(jpe?g|png)$/i, '.webp');
  return fs.existsSync(path.join(__dirname, '..', webpRel)) ? `${SITE}/${webpRel}?v=3` : null;
}

// Amber hue for schema `color` (GMC requires it) + product→color-hub interlink.
// Catalog shade names → hub (keep in sync with COLOR_MATCH in generate-categories.js).
const SHADE_HUB = [[/\b(milky|white)\b/, 'butterscotch'], [/\b(yellow|lemon)\b/, 'honey'], [/\bred\b/, 'cherry'], [/\bmix\b/, 'mosaic']];
// Category landing pages, see generate-categories.
const CAT_PAGES = new Set(['rings', 'earrings', 'pendants', 'bracelets', 'chains']);
const AMBER_COLORS = ['blue','butterscotch','cherry','cognac','green','honey','mosaic','raw'];
// Color hub link only when /amber/<color> exists (thin colors are 301 → /amber, see generate-categories).
function liveAmberColor(prod) { const c = amberColor(prod); return c && fs.existsSync(path.join(__dirname, '..', 'amber', `${c}.html`)) ? c : ''; }
function amberColor(prod) { const hay = `${prod.name} ${(prod.props && prod.props.Stone) || ''}`.toLowerCase(); return AMBER_COLORS.find(c => hay.includes(c)) || (SHADE_HUB.find(([re]) => re.test(hay)) || [])[1] || ''; }

// Deterministic index from a string — used to vary copy per SKU so 94 product
// pages don't share identical "About" paragraphs (avoids near-duplicate demotion).
function pick(seed, arr) { let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; return arr[h % arr.length]; }

// "About this piece": facts only, built from the catalog data (type, stone color, plating).
// No marketing claims that the source table does not state.
const ABOUT_NOUN = { rings: 'ring', earrings: 'pair of earrings', pendants: 'pendant', bracelets: 'bracelet', chains: 'chain' };
function stoneColor(p) { return (((p.props && p.props.Stone) || '').split(' · ')[1] || '').trim(); }
// All AMBERRA amber is toned, whatever the shade (Vladimir 24.12): say so on the piece itself.
const isToned = (p) => /amber/i.test((p.props && p.props.Stone) || '');
function stoneText(p, col) {
  if (!isToned(p)) return 'Baltic amber';
  if (!col) return 'genuine Baltic amber, toned to reach its color';
  if (col === 'Mix') return 'genuine Baltic amber in a mix of toned colors';
  return `genuine Baltic amber, toned ${col.toLowerCase().replace(' marble', '')}`;
}
function platingPhrase(metal) {
  const m = String(metal || '').replace(/^925 Sterling Silver,?\s*/i, '');
  if (!m) return '';
  return m.replace(/-Plated/g, '').replace(/Fine Silver \(999\)/, 'fine silver (999)')
    .replace(/Fine Silver/, 'fine silver').replace(/Rose Gold/, 'rose gold').replace(/Black Rhodium/, 'black rhodium')
    .replace(/Rhodium/, 'rhodium').replace(/(\d+K) Gold/, '$1 gold').replace(/^Gold/, 'gold') + ' plating';
}
// Per-piece story (data/descriptions.json, keyed by Airtable record id). Written from the
// product photo and card data only; the short `desc` stays on cards and in meta tags.
let STORIES = {};
try { STORIES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'descriptions.json'), 'utf8')); } catch (e) { STORIES = {}; }
const storyOf = (p) => STORIES[p.rec] || '';

function aboutBlock(p) {
  const noun = ABOUT_NOUN[p.cat] || 'piece';
  const col = stoneColor(p);
  const metal = (p.props && p.props.Metal) || '';
  const hasAmber = /amber/i.test(p.material || '');
  const plating = platingPhrase(metal);
  const s1 = hasAmber
    ? `${p.name} is a ${noun} set with ${stoneText(p, col)}.`
    : `${p.name} is a ${noun} without stones.`;
  const s2 = /925/.test(metal) ? ` The metal is 925 sterling silver${plating ? ' with ' + plating : ''}.` : '';
  // Confirmed by Vladimir 09.12: pieces are made by AMBERRA's own craftsmen.
  const s4 = ' Handcrafted by AMBERRA artisans.';
  const s3 = hasAmber ? ' Amber is a natural material, so the tone and pattern of each stone differ slightly from the photo.' : '';
  const story = storyOf(p);
  return `<div class="pp-about"><h2 class="pp-about-h">About this piece</h2>${story ? `<p>${esc(story)}</p>` : ''}<p>${esc(s1 + s2 + s3 + s4)}</p>`
    + `</div>` + infoBlock({ isSilver: /silver|925/i.test(metal), hasAmber });
}

// Policy copy taken verbatim from faq.html (care, returns) and services.html (certificate).
// ponytail: duplicated text — if those pages change, update here.
const AMBER_CARE = 'Amber is soft and organic. Keep it away from perfumes, cosmetics, household chemicals, and prolonged direct sunlight. Clean with a soft, slightly damp cloth — never ultrasonic or steam cleaners. Store pieces separately in a pouch to avoid scratching.';
const SILVER_CARE = 'Keep silver away from perfumes, cosmetics, chlorine and household chemicals. Clean it with a soft, dry cloth and store it separately in a pouch to slow tarnishing and avoid scratches.';
const RETURNS_COPY = 'You can return a piece within 14 calendar days of receiving it. Pieces made to your individual order or personalized for you can be returned only if they are defective or not what you ordered.';
function infoBlock({ isSilver, hasAmber }) {
  const cert = hasAmber
    ? 'Each piece ships with a certificate verifying genuine natural Baltic amber' + (isSilver ? ', hand-set in 925 sterling silver.' : '.')
    : 'This piece is made of 925 sterling silver and has no stones.';
  return `<details class="pp-care"><summary class="pp-about-h">Care, shipping &amp; authenticity</summary><ul class="pp-info-l">`
    + `<li><strong>Care.</strong> ${hasAmber ? AMBER_CARE : SILVER_CARE}</li>`
    + `<li><strong>Authenticity.</strong> ${cert}</li>`
    + `<li><strong>Shipping.</strong> Delivery within Bali is included in the price; worldwide tracked shipping is agreed with our team. <a href="/shipping">Shipping &amp; Returns</a></li>`
    + `<li><strong>Returns.</strong> ${RETURNS_COPY}</li>`
    + `</ul></details>`;
}

// ── Airtable fetch ────────────────────────────────────────────────────────────

async function fetchProducts() {
  let records = [], offset = null;
  do {
    const url = `https://api.airtable.com/v0/${BASE_ID}/${TABLE_ID}?pageSize=100${offset ? '&offset=' + offset : ''}`;
    const r   = await fetch(url, { headers: { Authorization: `Bearer ${PAT}` } });
    if (!r.ok) throw new Error(`Airtable ${r.status}: ${await r.text()}`);
    const data = await r.json();
    records    = records.concat(data.records || []);
    offset     = data.offset || null;
  } while (offset);
  return records;
}

// ── HTML template ─────────────────────────────────────────────────────────────

// Client reviews block + rating line under the price (sample data on preview only, see sample-reviews.js).
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.4 1.3 6.3L12 17l-5.6 3.1 1.3-6.3-4.8-4.4 6.4-.7z"/></svg>';
const stars = (n, cls = 'pp-stars') => `<span class="${cls}" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= Math.round(n) ? 'on' : ''}">${STAR}</i>`).join('')}</span>`;
function ratingLine(r) {
  if (!r) return '';
  return `<a class="pp-rating" href="#reviews" aria-label="Rated ${r.avg} out of 5, ${r.count} reviews">${stars(r.avg)}<span class="pp-rating-n">${r.avg.toFixed(1)}</span><span class="pp-rating-c">${r.count} reviews</span></a>`;
}
function reviewsHTML(r) {
  if (!r) return '';
  const bars = r.dist.map((n, i) => `<li><span class="pp-rv-bl">${5 - i}</span><span class="pp-rv-bar"><span style="width:${Math.round((n / r.count) * 100)}%"></span></span><span class="pp-rv-bc">${n}</span></li>`).join('');
  const items = r.items.map((x) => `<article class="pp-rv">
      ${stars(x.rating)}<span class="sr-only">Rated ${x.rating} out of 5</span>
      <h3 class="pp-rv-t">${esc(x.title)}</h3>
      <p class="pp-rv-x">${esc(x.text)}</p>
      <p class="pp-rv-by">${esc(x.name)} <span>·</span> ${esc(x.city)} <span>·</span> ${esc(x.date)}</p>
    </article>`).join('');
  return `
<section class="pp-reviews" id="reviews" aria-labelledby="pp-rv-h">
  <div class="pp-rv-sum">
    <h2 class="pp-related-head" id="pp-rv-h">Client Reviews</h2>
    <div class="pp-rv-score">${r.avg.toFixed(1)}</div>
    ${stars(r.avg, 'pp-stars pp-stars-l')}
    <p class="pp-rv-n">Based on ${r.count} reviews</p>
    <ul class="pp-rv-bars" aria-label="Rating breakdown">${bars}</ul>
  </div>
  <div class="pp-rv-list">${items}</div>
</section>`;
}

// Size picker above Add to Cart (same tables as the shop drawer, shop.js buildSizeSelector).
// Sizes come from the inventory sheet (p.sizes, scripts/import-sizes.py): only sizes we hold are
// clickable, the rest of the scale is shown as out of stock (disabled).
// Ring: inner diameter mm (RU sheet) -> US / EU (circumference mm).
const RING_SCALE = [['16', '5.5', '50'], ['16.5', '6', '52'], ['17', '6.5', '53'], ['17.5', '7.5', '55'],
  ['18', '8', '57'], ['18.5', '8.5', '58'], ['19', '9', '60'], ['19.5', '9.5', '61']];
const BRACELET_SCALE = [['15', 'XS'], ['16', 'S'], ['17', 'M'], ['18', 'L'], ['19', 'XL']];
const CHAIN_SCALE = ['40', '45', '50', '55', '60'];
function sizeHTML(cat, props, have) {
  props = props || {};
  have = Array.isArray(have) ? have : null;
  const group = (label, opts, def, note) => `<div class="pp-size" role="group" aria-label="${label}">
      <div class="pp-size-head"><span class="pp-size-lbl">${label}</span>${note || ''}<a class="pp-size-guide" href="/shipping#size-guide">Size guide</a></div>
      <div class="pp-sz-btns">${opts.map((o, i) => o.off
    ? `<button type="button" class="pp-sz" disabled aria-disabled="true" data-size="${esc(o.v)}" title="Out of stock">${esc(o.l)}</button>`
    : `<button type="button" class="pp-sz${i === def ? ' sel' : ''}" aria-pressed="${i === def}" data-size="${esc(o.v)}" onclick="ppSz(this)"${o.t ? ` title="${esc(o.t)}"` : ''}>${esc(o.l)}</button>`).join('')}</div>
    </div>`;
  const one = (txt) => `<div class="pp-size"><div class="pp-size-head"><span class="pp-size-lbl">Size</span><span class="pp-size-one">${txt}</span></div></div>`;
  const only = have && have.length === 1 ? have[0] : null;
  if (cat === 'rings') {
    if (!have) return one('Size on request');
    if (have.includes('adjustable')) return one('Adjustable · one size');
    // No preselected size unless exactly one is in stock (a default size ships the wrong fit, audit 09.12).
    return group('Ring size (US)', RING_SCALE.map(([ru, us, eu]) => ({ v: `US ${us} · Ø ${ru} mm`, l: us,
      t: `EU ${eu} · Ø ${ru} mm`, off: !have.includes(ru) })), RING_SCALE.findIndex((r) => r[0] === only));
  }
  if (cat === 'bracelets') {
    if (String(props.Length || '').toLowerCase().includes('elastic')) return one('One size · elastic fit');
    if (!have) return one('Size on request');
    return group('Bracelet size', BRACELET_SCALE.map(([cm, l]) => ({ v: `${l} · ${cm}cm`, l: `${l} · ${cm}cm`,
      off: !have.includes(cm) })), BRACELET_SCALE.findIndex((b) => b[0] === only));
  }
  if (cat === 'chains') {
    if (!have) return one('Length on request');
    return group('Chain length', CHAIN_SCALE.map((cm) => ({ v: `${cm}cm`, l: `${cm}cm`, off: !have.includes(cm) })),
      CHAIN_SCALE.indexOf(only));
  }
  if (cat === 'pendants' || cat === 'necklaces') {
    // Chain length for a pendant is chosen at order, every length can be made.
    const m = String(props.Chain || '').match(/(\d+)/);
    const d = CHAIN_SCALE.indexOf(m ? m[1] : '45');
    return group('Chain length', CHAIN_SCALE.map((cm) => ({ v: `${cm}cm`, l: `${cm}cm` })), d < 0 ? 1 : d);
  }
  if (cat === 'earrings') return one('One size · fits all');
  return '';
}
const trustHTML = (cat) => `<ul class="pp-assure"><li>Bali delivery included</li><li>Worldwide shipping</li><li>14-day returns</li></ul>`;

// imgs comes as an array or as a Python-style list string "['/a.webp', '/b.webp']".
function imgList(raw) {
  if (Array.isArray(raw)) return raw.map(String);
  return (String(raw || '').match(/['"]([^'"]+)['"]/g) || []).map(s => s.slice(1, -1));
}
// Same-origin gallery: main image first, then extra photos that exist on disk, no duplicates.
function galleryOf(p, mainAbs) {
  const main = relImg(mainAbs);
  const seen = new Set([main, relImg(absImg0(p.img)).split('?')[0]]);
  const out = [main];
  for (const raw of imgList(p.imgs)) {
    const rel = relImg(absImg(raw));
    const file = rel.split('?')[0];
    if (seen.has(rel) || seen.has(file)) continue;
    if (file.startsWith('/') && !fs.existsSync(path.join(__dirname, '..', file))) continue;
    seen.add(rel); seen.add(file);
    out.push(rel);
  }
  return out;
}

function productHTML(p, slug) {
  const { name, cat, price, img, material, props, badge } = p;
  // Strip marketing clichés from Airtable descriptions (no "modern woman" filler).
  const desc = (p.desc || '')
    .replace(/,?\s*crafted for the modern woman\.?/gi, '.')
    .replace(/,?\s*for the modern woman\.?/gi, '.')
    // Vladimir 10.12: the only Bali wording on the site is "Illuminated in Bali".
    .replace(/\b(designed|hand-?crafted|hand-?made|made|created|crafted|born) (in|on) Bali\b/gi,
      (m) => (m[0] === m[0].toUpperCase() ? 'Illuminated' : 'illuminated') + ' in Bali')
    .replace(/\s*\.\s*\./g, '.').trim();
  const catLabel  = cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : 'Jewelry';
  const canonical = `${SITE}/products/${slug}`;
  const imgAbs    = absImg(img);
  const gallery   = galleryOf(p, imgAbs);
  const sku      = 'AMB-' + String(p.id != null ? p.id : slug).padStart(4, '0');
  const stone     = (props && props.Stone) ? props.Stone : '';
  const dispName  = displayName(p);
  // Title includes the jewelry type (Ring/Earrings/…) for category CTR, ≤60 chars.
  const typeWord  = TYPE_NOUN[cat] || '';
  // "Eternity Earrings · Gold" already names the type: no second "Earrings".
  const titleName = (!typeWord || dispName.split(' · ')[0].endsWith(typeWord)) ? dispName : `${dispName} ${typeWord}`;
  // One template, silver first (law: handmade 925 silver is the core, amber the modifier), ≤60 chars.
  const hasAmber = /amber/i.test(material || '');
  const amberWord = /amber/i.test(`${material || ''} ${stone}`) ? ' & Amber' : '';
  const TITLE_TAILS = [
    ` — Handmade Sterling Silver${amberWord} | AMBERRA`,
    ` — Sterling Silver${amberWord} | AMBERRA`,
    ` — Silver${amberWord} | AMBERRA`,
    `, Silver${amberWord} | AMBERRA`,
    ' | AMBERRA',
  ];
  let title = TITLE_TAILS.map(t => titleName + t).find(t => t.length <= 60)
    || titleName.slice(0, 57).trim() + '…';
  // Meta description target 120–160: richer tail lifts short descs into range, cap trims long.
  let metaDesc = `${dispName}: ${desc}${stone ? ' ' + stone + '.' : ''} 925 sterling silver.`;
  if (metaDesc.length < 120) metaDesc += ' Worldwide tracked shipping from Georgia.';
  if (metaDesc.length > 160) metaDesc = metaDesc.slice(0, 157).replace(/\s+\S*$/, '') + '…';

  // Only EN pages exist — advertise en + x-default, not 14 languages that 404.
  const hreflangTags = `<link rel="alternate" hreflang="en" href="${canonical}">`;

  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type':    'Product',
    name,
    sku,
    description: storyOf(p) || desc,
    image:       imgAbs ? [imgAbs, ...gallery.slice(1).map(g => SITE + g.split('?')[0])] : [],
    brand:       { '@type': 'Brand', name: 'AMBERRA' },
    material,
    mpn:         sku,
    ...(stoneColor(p) ? { color: stoneColor(p) } : {}),
    additionalProperty: Object.entries(props || {}).map(([k, v]) => ({ '@type': 'PropertyValue', name: k, value: String(v) })),
    category:    catLabel,
    url:         canonical,
    offers: {
      '@type':        'Offer',
      price:          String(price),
      priceCurrency:  'USD',
      availability:   `https://schema.org/${isSoldOut(p) ? 'OutOfStock' : 'InStock'}`,
      itemCondition:  'https://schema.org/NewCondition',
      url:            canonical,
      priceValidUntil: String(new Date().getFullYear() + 1) + '-12-31',
      // No shippingDetails: delivery in Bali is included in the price, abroad the cost is agreed per order (Vladimir 23.12).
      // 14 days without a reason for every ready-made piece (Georgian consumer law), buyer pays return shipping (shipping.html).
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'US',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 14,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility'
      },
      seller: { '@type': 'Organization', name: 'AMBERRA', url: SITE }
    }
  }, null, 2);

  const breadcrumbSchema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
      { '@type': 'ListItem', position: 2, name: catLabel, item: `${SITE}/${cat}` },
      { '@type': 'ListItem', position: 3, name, item: canonical }
    ]
  }, null, 2);

  const badgeHTML = badge
    ? `<div class="pbadge ${esc(badge)}">${badge === 'bestseller' ? 'Best Seller' : badge === 'limited' ? 'Limited Edition' : 'New'}</div>`
    : '';

  // Bulgari-style passport rows first: our own catalogue ref + where it is designed.
  const refNo = sku;
  const passport = [...(refNo ? [['Ref.', refNo]] : []), ['Designed in', 'Bali'], ['Made in', 'Georgia']];
  const propsHTML = [...passport, ...Object.entries(props || {})].map(([k, v]) =>
    `<div class="pp-prop"><span class="pp-pk">${esc(k)}</span><span class="pp-pv">${esc(k === 'Stone' && isToned(p) ? `${v} (toned)` : v)}</span></div>`
  ).join('');

  // Secondary actions under Add to Cart: gift, consultation (WhatsApp, prefilled), share.
  const waText = (msg) => `${WA_URL}?text=${encodeURIComponent(msg)}`;
  const giftMsg = `Hello AMBERRA, I would like to send the ${dispName} as a gift, with a gift box: ${canonical}`;
  const consultMsg = `Hello AMBERRA, I would like a consultation about the ${dispName}: ${canonical}`;
  const actsHTML = `<div class="pp-acts">
      <a class="pp-act" href="${esc(waText(giftMsg))}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="13" rx="1"/><path d="M3 12h18M12 8v13M12 8c-2-4-6-4-6-1.5S10 8 12 8zm0 0c2-4 6-4 6-1.5S14 8 12 8z"/></svg><span>Send as a Gift</span></a>
      <a class="pp-act" href="${esc(waText(consultMsg))}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z"/></svg><span>Book a Consultation</span></a>
      <button class="pp-act" type="button" onclick="ppShare(this)" data-url="${esc(canonical)}" data-title="${esc(dispName)} — AMBERRA"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg><span>Share</span></button>
    </div>`;

  // Buy CTA → real add-to-cart into amb_cart (same store app.js drawer uses),
  // then hand off to /shop which opens the drawer with ?added=1.
  const buyBtn = isSoldOut(p) ? `<button class="pp-cta" type="button" disabled>Out of stock</button>` : `<button class="pp-cta" type="button"
    onclick="ppAddCart(this)"
    data-id="${esc(p.id)}"
    data-slug="${esc(slug)}"
    data-max="${p.stock > 0 ? p.stock : 0}"
    data-name="${esc(name)}"
    data-img="${esc(imgAbs)}"
    data-material="${esc(material)}"
    data-price="${esc(String(price))}">Add to Cart — <span class="pp-cta-price" data-usd="${price}">$${price}</span></button>`;

  // ── Colour/metal variants of the same design (Bulgari-style swatches) ──
  const variants = Array.isArray(p._variants) ? p._variants : [];
  const swatchHTML = variants.length ? `<div class="pp-var">
      <div class="pp-var-head"><span class="pp-var-lbl">Color</span><span class="pp-var-cur">${esc(variantLabel(p))}</span></div>
      <div class="pp-var-list">${variants.map(v => {
        const vi = relImg(absImg(v.img));
        const lbl = variantLabel(v);
        const img = `<img src="${esc(thumbOf(vi))}" alt="" loading="lazy" width="56" height="56">`;
        return v === p
          ? `<span class="pp-var-sw on" aria-current="true" title="${esc(lbl)}">${img}<span class="sr-only">${esc(lbl)}</span></span>`
          : `<a class="pp-var-sw" href="/products/${esc(v.slug)}" title="${esc(lbl)}">${img}<span class="sr-only">${esc(lbl)}</span></a>`;
      }).join('')}</div>
    </div>` : '';
  // ── Stock from the inventory sheet: handmade pieces are mostly single ──
  // A choice of several sizes contradicts "one piece": pendant chains are cut to order.
  const sizeChoice = (sizeHTML(p.cat, p.props, p.sizes).match(/onclick="ppSz/g) || []).length > 1;
  const stockHTML = p.stock === 1 && !sizeChoice ? `<p class="pp-stock">Only one piece available</p>` : '';
  // ── "Complete the Set": the other piece types of the same design ──
  const setItems = Array.isArray(p._set) ? p._set : [];
  const fam = p._family;
  const setHTML = setItems.length ? `
<section class="pp-related pp-set">
  <h2 class="pp-related-head">Complete the Set</h2>
  <div class="pp-related-grid">
    ${setItems.map(r => `<a class="pp-rel-card" href="/products/${esc(r.slug)}">
      <div class="pp-rel-img"><img src="${esc(relImg(absImg(r.img)))}"${srcset(relImg(absImg(r.img)))} alt="${esc(displayName(r))} — AMBERRA ${/amber/i.test(r.material || '') ? 'amber' : 'silver'} jewelry" loading="lazy" width="300" height="400"></div>
      <div class="pp-rel-name">${esc(displayName(r))}</div>
      <div class="pp-rel-price" data-usd="${r.price}">$${r.price}</div>
    </a>`).join('')}
  </div>
  ${fam ? `<p class="pp-set-more"><a href="/collections/${esc(fam.slug)}">Discover the ${esc(fam.name)} Collection</a></p>` : ''}
</section>` : '';

  const rv = reviewsFor({ ...p, slug });
  // ── "You May Also Like" — interlink product pages (same category first) ──
  const related = Array.isArray(p._related) ? p._related : [];
  const relatedHTML = related.length ? `
<section class="pp-related">
  <h2 class="pp-related-head">You May Also Like</h2>
  <div class="pp-related-grid">
    ${related.map(r => `<a class="pp-rel-card" href="/products/${esc(r.slug)}">
      <div class="pp-rel-img"><img src="${esc(relImg(absImg(r.img)))}"${srcset(relImg(absImg(r.img)))} alt="${esc(displayName(r))} — AMBERRA ${/amber/i.test(r.material || '') ? 'amber' : 'silver'} jewelry" loading="lazy" width="300" height="400"></div>
      <div class="pp-rel-name">${esc(displayName(r))}</div>
      <div class="pp-rel-price" data-usd="${r.price}">$${r.price}</div>
    </a>`).join('')}
  </div>
</section>` : '';

  return `<!DOCTYPE html>
<html lang="en" translate="no">
<head>
<meta charset="UTF-8">
<script>/* GTM (+gtag): loads only after cookie consent (ck_choice=accepted) */(function(w,d){w.dataLayer=w.dataLayer||[];w.dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});var done=0;function add(s){var j=d.createElement('script');j.async=true;j.src=s;d.head.appendChild(j)}function go(){if(done)return;done=1;add('https://www.googletagmanager.com/gtm.js?id=GTM-PJ5682RJ');add('https://www.googletagmanager.com/gtag/js?id=G-EDNK88SKWD')}w.ambTrack=go;var ok=0;try{ok=localStorage.getItem('ck_choice')==='accepted'}catch(e){}if(!ok)return;function later(){setTimeout(function(){'requestIdleCallback' in w?requestIdleCallback(go,{timeout:2000}):go()},15000)}if(d.readyState==='complete')later();else w.addEventListener('load',later);['pointerdown','keydown','scroll','touchstart'].forEach(function(e){w.addEventListener(e,go,{once:true,passive:true})});})(window,document);</script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-EDNK88SKWD');</script>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<script>window.sentryOnLoad=function(){Sentry.init({environment:'production',release:'amberra@1.0.0',tracesSampleRate:0.2});};</script>
<script src="https://js-de.sentry-cdn.com/4685202527800b7a5362a10c52b9ba1b.min.js" crossorigin="anonymous" async></script>
<title>${esc(title)}</title>
<meta name="description" content="${esc(metaDesc)}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<meta name="author" content="AMBERRA">
<link rel="icon" href="/images/favicon.svg" type="image/svg+xml">
<link rel="canonical" href="${canonical}">
${hreflangTags}
<link rel="alternate" hreflang="x-default" href="${canonical}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="AMBERRA">
<meta property="og:title" content="${esc(dispName)} — AMBERRA">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(imgAbs)}">
<meta property="og:url" content="${canonical}">
<meta property="product:price:amount" content="${price}">
<meta property="product:price:currency" content="USD">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(dispName)} — AMBERRA">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(imgAbs)}">
<script type="application/ld+json">
${schema}
</script>
<script type="application/ld+json">
${breadcrumbSchema}
</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400&family=Cormorant+SC:wght@300;400;500&family=Montserrat:wght@300;400;500&display=swap" rel="preload" as="style" onload="this.onload=null;this.rel='stylesheet'">
<noscript><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400&family=Cormorant+SC:wght@300;400;500&family=Montserrat:wght@300;400;500&display=swap" rel="stylesheet"></noscript>
<script>try{localStorage.getItem('ck_choice')||document.documentElement.classList.add('ck-pre')}catch(e){}</script>
<link rel="stylesheet" href="/style.css?v=${ASSET_V}">
<style>
.pp-nav{position:sticky;top:0;background:var(--white);border-bottom:1px solid var(--mist);z-index:100}
.pp-nav-bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:16px 32px 12px;gap:20px}
.pp-nav-util{display:flex;gap:28px;align-items:center}
.pp-nav-util a{font:400 14px/1 var(--sans);letter-spacing:.14em;text-transform:uppercase;color:var(--black);text-decoration:none;white-space:nowrap;transition:color .2s}
.pp-nav-util a:hover{color:var(--amber-ink)}
.pp-nav-logo{justify-self:center;text-align:center;text-decoration:none;display:flex;flex-direction:column;align-items:center;gap:5px}
.pp-nav-logo .lm{font:600 40px/1 var(--serif);letter-spacing:.18em;color:var(--black)}
.pp-nav-logo .ls{font:400 12px/1 var(--sans);letter-spacing:.44em;text-transform:uppercase;margin-right:-.44em;color:var(--black)}
.pp-nav-search{display:flex;align-items:center;gap:8px;color:var(--black)}
.pp-nav-search input{border:none;background:none;outline:none;font:400 14px/1 var(--sans);letter-spacing:.14em;text-transform:uppercase;color:var(--black);width:110px;padding:4px 0}
.pp-nav-search input::placeholder{color:var(--black)}
.pp-nav-search:focus-within{border-bottom:1px solid var(--black)}
.pp-cart{position:relative}
.pp-cart-n{position:absolute;top:-6px;right:-8px;min-width:16px;height:16px;border-radius:8px;background:var(--black);color:#fff;font:500 10px/16px var(--sans);text-align:center;padding:0 4px}
.pp-cart-n:empty{display:none}
.pp-nav-r{display:flex;gap:18px;align-items:center;justify-self:end}
.pp-nav-r a{color:var(--black);display:flex;align-items:center}
.pp-nav-menu{display:flex;gap:28px;justify-content:center;align-items:center;padding:0 32px 14px;flex-wrap:wrap}
.pp-nav-menu a{font:500 14px/1 var(--sans);letter-spacing:.14em;text-transform:uppercase;color:var(--black);text-decoration:none;white-space:nowrap;transition:color .2s}
.pp-nav-menu a:hover,.pp-nav-menu a.on{color:var(--amber-ink)}
.pp-nav-div{width:1px;height:15px;background:var(--mist);margin:0 4px}
@media(max-width:760px){
  .pp-nav-bar{grid-template-columns:1fr auto 1fr;padding:14px 16px 10px}
  .pp-nav-util{display:none}
  .pp-nav-logo{justify-self:center;grid-column:2} /* util column is hidden on mobile: keep logo centered, cart right */
  .pp-nav-logo .lm{font-size:26px;letter-spacing:.12em}
  .pp-nav-menu{gap:20px;overflow-x:auto;flex-wrap:nowrap;justify-content:flex-start;padding:0 16px 12px;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 82%,transparent);mask-image:linear-gradient(90deg,#000 82%,transparent)} /* fade = scrollable, not cut */
  .pp-nav-menu::-webkit-scrollbar{display:none}
}
.pp-wrap{max-width:1360px;margin:0 auto;padding:24px 40px 56px;display:grid;grid-template-columns:1.45fr 1fr;gap:64px;align-items:start}
.pp-img-wrap{position:relative;background:#fff;overflow:hidden;aspect-ratio:1/1;max-height:calc(100vh - 160px)}
.pp-img-wrap img{width:100%;height:100%;object-fit:contain;padding:12%;transition:transform .7s cubic-bezier(.25,.1,.25,1)}
.pp-gallery{min-width:0}
.pp-thumbs{display:flex;gap:8px;margin-top:10px;overflow-x:auto;scrollbar-width:thin;padding-bottom:4px}
.pp-thumb{flex:0 0 72px;width:72px;height:72px;padding:0;border:1px solid var(--mist);background:#fff;cursor:pointer;transition:border-color .2s}
.pp-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.pp-thumb.on,.pp-thumb:hover{border-color:var(--black)}
@media(max-width:760px){.pp-thumb{flex-basis:64px;width:64px;height:64px}}
.pp-img-wrap:hover img{transform:scale(1.03)}
.pp-img-wrap{cursor:zoom-in;-webkit-tap-highlight-color:transparent}
.pp-img-wrap.z{cursor:zoom-out;touch-action:none}
.pp-img-wrap.z img{transform:scale(2.5);transition:transform .35s ease}
.pp-img-wrap:focus-visible{outline:2px solid var(--black);outline-offset:2px}
.pp-info{position:sticky;top:150px}
.pp-breadcrumb{font:400 12px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase;color:var(--black);margin-bottom:14px}
.pp-breadcrumb a{color:var(--black);text-decoration:none}
.pp-breadcrumb a:hover{color:var(--amber-ink)}
.pp-cat{font:400 12px/1 var(--sans);letter-spacing:.2em;text-transform:uppercase;color:var(--amber-ink);margin-bottom:8px}
.pp-name{font:400 34px/1.1 var(--serif);color:var(--black);margin:0 0 10px}
.pp-price{font:400 25px/1 var(--serif);color:var(--black);margin:0 0 12px}
.pp-buy{margin:0 0 6px}
.pp-divider{border:none;border-top:1px solid var(--mist);margin:14px 0}
.pp-desc{font:400 16px/1.6 var(--sans);color:var(--black);margin:0 0 14px}
.pp-material{font:400 15px/1.5 var(--sans);color:var(--black);font-style:italic;margin:0 0 14px}
.pp-care{margin:0 0 20px;border-top:1px solid var(--silk);border-bottom:1px solid var(--silk)}.pp-care summary{cursor:pointer;list-style:none;padding:12px 0;margin:0;display:flex;justify-content:space-between;align-items:center}.pp-care summary::-webkit-details-marker{display:none}.pp-care summary::after{content:'+';font:300 18px/1 var(--sans);color:var(--black)}.pp-care[open] summary::after{content:'\\2212'}.pp-care .pp-info-l{padding-bottom:10px}.pp-info-l{list-style:none;padding:0;margin:0}.pp-info-l li{font:400 14px/1.6 var(--sans);color:var(--charcoal);margin:0 0 8px}.pp-info-l a{color:#8A6B12}
.pp-about{margin:0 0 16px}
.pp-about-h{font:400 12px/1 var(--sans);letter-spacing:.16em;text-transform:uppercase;color:var(--black);margin:0 0 8px}
.pp-about p{font:400 15px/1.6 var(--sans);color:var(--black);margin:0 0 8px}
.pp-about-care{font-size:13.5px !important;color:var(--black) !important;font-style:italic}
.pp-props{display:flex;flex-direction:column;gap:0;margin-bottom:16px}
.pp-prop{display:flex;justify-content:space-between;align-items:baseline;gap:18px;padding:7px 0;border-bottom:1px solid var(--silk)}
.pp-prop .pp-pk{flex:0 0 auto}
.pp-prop .pp-pv{flex:1 1 auto;text-align:right;line-height:1.45}
.pp-pk{font:400 12px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase;color:var(--black)}
.pp-pv{font:400 14.5px/1 var(--sans);color:var(--black)}
.pp-badge-wrap{margin-bottom:10px}
@media(max-width:768px){body.pp-fab-off .chat-btn{opacity:0!important;pointer-events:none!important}}
.pp-size{margin:4px 0 18px}.pp-size-need .pp-size-lbl{color:#A3271F}.pp-size-need .pp-size-head::after{content:'Please choose a size';order:2;font:400 12px/1 var(--sans);color:#A3271F}.pp-size-need .pp-size-guide{order:3}.pp-size-head{display:flex;align-items:baseline;gap:12px;margin-bottom:10px}.pp-size-lbl{font:500 12px/1 var(--sans);letter-spacing:.16em;text-transform:uppercase;color:var(--black)}.pp-size-one{font:400 13px/1.4 var(--sans);color:var(--charcoal)}.pp-size-guide{margin-left:auto;font:400 11px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase;color:var(--charcoal);text-decoration:underline;text-underline-offset:3px}.pp-sz-btns{display:flex;flex-wrap:wrap;gap:8px}@media(max-width:600px){.pp-sz-btns{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px}.pp-sz-btns .pp-sz{min-width:0;padding:0}}.pp-sz{min-width:48px;min-height:44px;padding:0 12px;border:1px solid var(--stone);background:#fff;color:var(--black);font:400 13px/1 var(--sans);cursor:pointer;transition:border-color .2s var(--ease-standard),background .2s var(--ease-standard),color .2s var(--ease-standard)}.pp-sz:hover{border-color:var(--black)}.pp-sz.sel{background:var(--black);border-color:var(--black);color:#fff}.pp-sz:disabled{color:var(--stone);border-color:var(--mist);background:#fff;text-decoration:line-through;cursor:not-allowed}.pp-sz:disabled:hover{border-color:var(--mist)}.pp-assure-a{display:block;text-decoration:none;color:inherit}.pp-assure{list-style:none;margin:12px 0 4px;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 18px;font:400 12px/1.5 var(--sans);letter-spacing:.04em;color:var(--charcoal)}.pp-assure li{position:relative}.pp-assure li+li::before{content:'·';position:absolute;left:-11px}
.pp-cta{display:block;width:100%;padding:15px;background:var(--charcoal);color:var(--white);font:400 12.5px/1 var(--sans);letter-spacing:.18em;text-transform:uppercase;text-align:center;border:none;cursor:pointer;transition:background .2s}
.pp-cta:hover{background:var(--amber)}
.pp-cta:disabled,.pp-cta:disabled:hover{background:var(--mist);color:var(--charcoal);cursor:not-allowed}
.pp-cta-ghost{display:block;width:100%;padding:13px;background:transparent;color:var(--black);font:400 12.5px/1 var(--sans);letter-spacing:.15em;text-transform:uppercase;text-align:center;text-decoration:none;border:1px solid var(--mist);margin-top:8px;transition:border-color .2s,color .2s}
.pp-cta-ghost:hover{border-color:var(--black);color:var(--black)}
.pp-footer{text-align:center;padding:40px 32px 48px;margin-top:32px;background:linear-gradient(180deg,#33250f 0%,#56401a 50%,#7a5c22 100%);border-top:1px solid rgba(232,208,128,.35)}
.pp-footer p{font:400 15px/1.7 var(--sans);color:rgba(255,255,255,.9);max-width:480px;margin:0 auto 16px}
.pp-footer a{color:#F2E3A8;text-decoration:none}
.pp-rating{display:inline-flex;align-items:center;gap:8px;margin:-2px 0 14px;text-decoration:none;color:var(--charcoal)}.pp-rating:hover .pp-rating-c{border-bottom-color:currentColor}.pp-stars{display:inline-flex;gap:2px;line-height:0}.pp-rating .pp-stars{margin-top:-2px}.pp-stars i{display:block;width:12px;height:12px}.pp-stars svg{width:100%;height:100%;fill:var(--mist)}.pp-stars i.on svg{fill:#B8941E}.pp-rating-n{font:500 12px/1 var(--sans);letter-spacing:.06em;color:var(--black)}.pp-rating-c{font:400 12px/1 var(--sans);letter-spacing:.16em;text-transform:uppercase;border-bottom:1px solid transparent;padding-bottom:2px;transition:border-color .2s var(--ease-standard,ease)}.pp-reviews{max-width:1180px;margin:0 auto;padding:56px 32px 64px;display:grid;grid-template-columns:300px 1fr;gap:64px;border-top:1px solid var(--mist);scroll-margin-top:130px}.pp-rv-sum .pp-related-head{text-align:left;margin-bottom:28px}.pp-rv-score{font:300 64px/1 var(--serif);color:var(--black);margin-bottom:10px}.pp-stars-l i{width:16px;height:16px}.pp-rv-n{font:400 12px/1.4 var(--sans);letter-spacing:.16em;text-transform:uppercase;color:var(--charcoal);margin:12px 0 26px}.pp-rv-bars{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:9px}.pp-rv-bars li{display:grid;grid-template-columns:14px 1fr 24px;align-items:center;gap:12px;font:400 11px/1 var(--sans);color:var(--charcoal)}.pp-rv-bar{height:2px;background:var(--mist);position:relative;overflow:hidden}.pp-rv-bar span{position:absolute;inset:0 auto 0 0;background:var(--black)}.pp-rv-bc{text-align:right}.pp-rv-list{display:flex;flex-direction:column}.pp-rv{padding:0 0 30px;margin:0 0 30px;border-bottom:1px solid var(--mist)}.pp-rv:last-child{border-bottom:0;margin-bottom:0;padding-bottom:0}.pp-rv-t{font:italic 400 23px/1.25 var(--serif);color:var(--black);margin:14px 0 10px}.pp-rv-x{font:400 19px/1.6 var(--serif);color:var(--charcoal);margin:0 0 14px;max-width:62ch;text-wrap:pretty}.pp-rv-t{text-wrap:balance}.pp-rv-by{font:400 12px/1.4 var(--sans);letter-spacing:.16em;text-transform:uppercase;color:var(--charcoal);margin:0}.pp-rv-by span{margin:0 6px;color:var(--stone)}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}@media(max-width:760px){.pp-reviews{grid-template-columns:1fr;gap:36px;padding:44px 20px 48px}.pp-rv-sum{text-align:center}.pp-rv-sum .pp-related-head{text-align:center}.pp-rv-bars{max-width:320px;margin:0 auto}.pp-rv-t{font-size:21px}.pp-rv-x{font-size:18px}}
.pp-related{max-width:1180px;margin:0 auto;padding:0 32px 48px}
.pp-set{padding-top:48px}.pp-set-more{text-align:center;margin:28px 0 0}.pp-set-more a{font:400 12px/1 var(--sans);letter-spacing:.16em;text-transform:uppercase;color:var(--black);text-decoration:none;border-bottom:1px solid currentColor;padding-bottom:4px;display:inline-flex;align-items:center;min-height:44px}.pp-set-more a:hover{color:var(--amber-ink)}
.pp-var{margin:0 0 16px}.pp-var-head{display:flex;align-items:baseline;gap:10px;margin-bottom:10px}.pp-var-lbl{font:500 12px/1 var(--sans);letter-spacing:.16em;text-transform:uppercase;color:var(--black)}.pp-var-cur{font:400 13px/1 var(--sans);color:var(--charcoal)}.pp-var-list{display:flex;flex-wrap:wrap;gap:8px}.pp-var-sw{display:block;width:56px;height:56px;border:1px solid var(--mist);background:#fff;transition:border-color .2s}.pp-var-sw img{width:100%;height:100%;object-fit:contain;display:block}.pp-var-sw:hover,.pp-var-sw.on{border-color:var(--black)}
.pp-stock{font:400 13px/1.4 var(--sans);letter-spacing:.04em;color:var(--charcoal);margin:-6px 0 12px}
.pp-related-head{font:400 14px/1 var(--sans);letter-spacing:.2em;text-transform:uppercase;color:var(--black);text-align:center;margin:0 0 24px}
.pp-related-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:24px}
/* audit 10.12: 1–3 set pieces sit centred, not flush left */
.pp-set .pp-related-grid{display:flex;flex-wrap:wrap;justify-content:center}.pp-set .pp-rel-card{flex:0 1 calc((100% - 72px) / 4);min-width:0}
/* desktop: the photo stays in view while the info column scrolls (no white void under it) */
@media(min-width:761px){.pp-gallery{position:sticky;top:calc(var(--nav-h,110px) + 16px)}}
.pp-rel-card{text-decoration:none;display:block}
.pp-rel-img{position:relative;background:#fff;overflow:hidden;aspect-ratio:1/1;margin-bottom:12px}
.pp-rel-img img{width:100%;height:100%;object-fit:contain;padding:10px;transition:transform .7s cubic-bezier(.25,.1,.25,1)}
.pp-rel-card:hover .pp-rel-img img{transform:scale(1.03)}
.pp-rel-name{font:400 16px/1.3 var(--serif);color:var(--black);margin:0 0 4px}
.pp-rel-price{font:400 13.5px/1 var(--sans);color:var(--black)}
.pp-trust{display:grid;grid-template-columns:repeat(2,1fr);gap:1px;margin-top:14px;background:var(--mist);border:1px solid var(--mist)}
.pp-trust-item{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:10px 14px;background:var(--cream);text-decoration:none;transition:background .2s}
.pp-trust-item:hover{background:var(--white)}
.pp-trust-ic{width:20px;height:20px;color:var(--amber);stroke-width:1.4;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
.pp-trust-t{font:500 12.5px/1.3 var(--sans);letter-spacing:.03em;color:var(--black)}
.pp-trust-s{font:400 12.5px/1.4 var(--sans);color:var(--black)}
.pp-trust-item:hover .pp-trust-t{color:var(--amber-ink)}
.pp-acts{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}
.pp-act{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:64px;padding:10px 6px;border:1px solid var(--mist);background:transparent;color:var(--black);font:500 11px/1.25 var(--sans);letter-spacing:.12em;text-transform:uppercase;text-align:center;text-decoration:none;cursor:pointer;transition:border-color .3s,color .3s}
.pp-act:hover{border-color:var(--amber-ink);color:var(--amber-ink)}
.pp-act svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.pp-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:var(--black);color:#fff;font:500 12px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase;padding:12px 18px;z-index:2000;opacity:0;transition:opacity .3s;pointer-events:none}
.pp-toast.on{opacity:1}
@media(max-width:760px){.pp-wrap{grid-template-columns:1fr;gap:16px;padding:12px 20px 60px}.pp-cat{display:none}.pp-info{position:static}.pp-img-wrap{max-height:none;aspect-ratio:1/1}.pp-name{font-size:28px}.pp-related-grid{grid-template-columns:repeat(2,1fr)}.pp-set .pp-rel-card{flex-basis:calc((100% - 24px) / 2)}}
@media(max-width:768px){.pp-nav-menu a,.pp-nav-r a,.pp-breadcrumb a,.pp-footer a{display:inline-flex;align-items:center;min-height:44px}}
</style>
</head>
<body class="page-light page-product">
${SHARED.mobNavHTML()}
${SHARED.navHTML(p.cat)}

<main class="pp-wrap">
  <div class="pp-gallery">
  <div class="pp-img-wrap">
    <img id="pp-main" src="${esc(relImg(imgAbs))}"${srcset(relImg(imgAbs), HERO_SIZES)} fetchpriority="high" alt="${esc(dispName)} — AMBERRA handcrafted ${hasAmber ? 'amber' : 'silver'} jewelry" loading="eager" width="800" height="800">
  </div>
  ${gallery.length > 1 ? `<div class="pp-thumbs">${gallery.map((g, i) => `<button type="button" class="pp-thumb${i === 0 ? ' on' : ''}" data-src="${esc(g)}" aria-label="${esc(dispName)} — photo ${i + 1} of ${gallery.length}"><img src="${esc(thumbOf(g))}"${srcset(g, '120px')} alt="" loading="lazy" width="120" height="120"></button>`).join('')}</div>` : ''}
  </div>

  <div class="pp-info">
    <div class="pp-breadcrumb">
      <a href="/">Home</a> &rsaquo; <a href="/${esc(cat)}">${esc(catLabel)}</a> &rsaquo; ${esc(name)}
    </div>
    <div class="pp-cat">${esc(catLabel)}</div>
    ${badgeHTML ? `<div class="pp-badge-wrap">${badgeHTML}</div>` : ''}
    <h1 class="pp-name">${esc(dispName)}</h1>
    <div class="pp-price" data-usd="${price}">$${price}</div>
    ${ratingLine(rv)}
    <p class="pp-material">${esc(material)}</p>
    ${swatchHTML}
    ${sizeHTML(cat, props, p.sizes)}
    ${stockHTML}
    <div class="pp-buy">${buyBtn}</div>
    <a class="pp-assure-a" href="/shipping">${trustHTML(cat)}</a>
    ${actsHTML}
    <hr class="pp-divider">
    <p class="pp-desc">${esc(desc)}</p>
    ${aboutBlock(p)}
    ${cat === 'rings' && /amber/i.test(material || '') ? `<p class="pp-colorhub"><a href="/rings" style="color:#8A6D0F;text-decoration:none;border-bottom:1px solid currentColor">See all amber rings →</a></p>` : ''}
    ${liveAmberColor(p) ? `<p class="pp-colorhub"><a href="/amber/${liveAmberColor(p)}" style="color:#8A6D0F;text-decoration:none;border-bottom:1px solid currentColor">Explore all ${liveAmberColor(p)} amber →</a></p>` : /amber/i.test(material || '') && cat !== 'rings' ? `<p class="pp-colorhub"><a href="/amber" style="color:#8A6D0F;text-decoration:none;border-bottom:1px solid currentColor">Explore all amber jewelry →</a></p>` : ''}
    ${propsHTML ? `<div class="pp-props">${propsHTML}</div>` : ''}
    <a class="pp-cta-ghost" href="${CAT_PAGES.has(cat) ? `/${cat}` : '/shop'}">View All ${esc(catLabel)}</a>
    <div class="pp-trust">
      <a class="pp-trust-item" href="/faq">
        <svg class="pp-trust-ic" viewBox="0 0 24 24"><circle cx="12" cy="9" r="5.5"/><path d="M9 9l2 2 4-4"/><path d="M8.5 14L7 21l5-2.4L17 21l-1.5-7"/></svg>
        <span class="pp-trust-t">${hasAmber ? 'Certificate of Authenticity' : '925 Sterling Silver'}</span>
        <span class="pp-trust-s">${hasAmber ? 'Natural Baltic amber' : 'Chain without stones'}</span>
      </a>
      <a class="pp-trust-item" href="/our-story">
        <svg class="pp-trust-ic" viewBox="0 0 24 24"><path d="M12 21s-6.5-5.5-6.5-10.5A6.5 6.5 0 0 1 18.5 10.5C18.5 15.5 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/></svg>
        <span class="pp-trust-t">Handcrafted</span>
        <span class="pp-trust-s">Made by hand by our artisans</span>
      </a>
      <a class="pp-trust-item" href="/faq">
        <svg class="pp-trust-ic" viewBox="0 0 24 24"><path d="M6 3h12l3 6-9 12L3 9z"/><path d="M3 9h18M9 3l-3 6 6 12 6-12-3-6"/></svg>
        <span class="pp-trust-t">Nickel-free 925 Silver</span>
        <span class="pp-trust-s">Hypoallergenic metals</span>
      </a>
      <a class="pp-trust-item" href="/shipping">
        <svg class="pp-trust-ic" viewBox="0 0 24 24"><path d="M4 10a8 8 0 1 1 1 5"/><path d="M1 7l3 3 3-3"/></svg>
        <span class="pp-trust-t">14-Day Returns</span>
        <span class="pp-trust-s">Bali delivery included in the price</span>
      </a>
    </div>
  </div>
</main>
${setHTML}
${reviewsHTML(rv)}
${relatedHTML}
${SHARED.footerHTML()}
${SHARED.sharedModals()}

<script defer src="/currency.js?v=${ASSET_V}"></script>
<script defer src="/app.js?v=${ASSET_V}"></script>
<script>
document.querySelectorAll('.pp-thumb').forEach(function(b){b.addEventListener('click',function(){var m=document.getElementById('pp-main');if(!m)return;m.removeAttribute('srcset');m.src=b.dataset.src;document.querySelectorAll('.pp-thumb.on').forEach(function(x){x.classList.remove('on')});b.classList.add('on')})});
// Click the photo: it zooms 2.5x in its own frame at that point (Bulgari-style, no overlay);
// the zoomed spot follows the mouse or a finger; click again, Esc or leaving the photo zooms out.
(function(){var w=document.querySelector('.pp-img-wrap'),m=document.getElementById('pp-main');if(!w||!m)return;
var lbl={id:'Perbesar foto',ka:'ფოტოს გადიდება'}[(document.documentElement.lang||'').toLowerCase()]||'Zoom photo';
w.setAttribute('role','button');w.tabIndex=0;w.setAttribute('aria-label',lbl);w.setAttribute('aria-pressed','false');
function at(x,y){var r=w.getBoundingClientRect();m.style.transformOrigin=Math.max(0,Math.min(100,(x-r.left)/r.width*100))+'% '+Math.max(0,Math.min(100,(y-r.top)/r.height*100))+'%';}
function set(on){w.classList.toggle('z',on);w.setAttribute('aria-pressed',on?'true':'false');if(!on)m.style.transformOrigin='';}
var touched=0;
w.addEventListener('click',function(e){if(Date.now()-touched<700)return;var on=!w.classList.contains('z');if(on)at(e.clientX,e.clientY);set(on);});
w.addEventListener('mousemove',function(e){if(w.classList.contains('z'))at(e.clientX,e.clientY);});
w.addEventListener('mouseleave',function(){set(false);});
var sx=0,sy=0,moved=false;
w.addEventListener('touchstart',function(e){if(e.touches.length!==1)return;sx=e.touches[0].clientX;sy=e.touches[0].clientY;moved=false;},{passive:true});
w.addEventListener('touchmove',function(e){if(!w.classList.contains('z')||e.touches.length!==1)return;e.preventDefault();moved=true;at(e.touches[0].clientX,e.touches[0].clientY);},{passive:false});
w.addEventListener('touchend',function(e){if(e.changedTouches.length!==1)return;var t=e.changedTouches[0];if(moved||Math.abs(t.clientX-sx)>10||Math.abs(t.clientY-sy)>10)return;touched=Date.now();var on=!w.classList.contains('z');if(on)at(t.clientX,t.clientY);set(on);});
w.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();set(!w.classList.contains('z'));}else if(e.key==='Escape')set(false);});
document.querySelectorAll('.pp-thumb').forEach(function(b){b.addEventListener('click',function(){set(false);});});})();
</script>
<script>
function ppShare(btn){
  var url=btn.dataset.url||location.href, title=btn.dataset.title||document.title;
  if(navigator.share){navigator.share({title:title,url:url}).catch(function(){});return;}
  var done=function(){var t=document.createElement('div');t.className='pp-toast';t.textContent='Link copied';document.body.appendChild(t);requestAnimationFrame(function(){t.classList.add('on')});setTimeout(function(){t.remove()},2200)};
  if(navigator.clipboard){navigator.clipboard.writeText(url).then(done,function(){prompt('Copy link',url)});}else{prompt('Copy link',url);}
}
</script>
<script>
// Add to cart from a product landing page into the same amb_cart store the
// index/shop drawer reads, then hand off to /shop which opens the drawer.
function ppSz(b){var g=b.closest('.pp-size');if(g)g.classList.remove('pp-size-need');b.parentNode.querySelectorAll('.pp-sz').forEach(function(x){x.classList.remove('sel');x.setAttribute('aria-pressed','false')});b.classList.add('sel');b.setAttribute('aria-pressed','true')}
function ppAddCart(btn){
  try{
    var id=Number(btn.dataset.id);   // numeric catalog id: api/_order.js prices the cart by it
    var max=Number(btn.dataset.max)||0;
    var name=btn.dataset.name||'';
    var img=btn.dataset.img||'';
    var material=btn.dataset.material||'';
    var price=Number(btn.dataset.price)||0;
    var sz=document.querySelector('.pp-sz.sel');var size=sz?sz.dataset.size:'';
    var grp=document.querySelector('.pp-sz-btns');
    if(grp&&!sz){var g=grp.closest('.pp-size');g.classList.add('pp-size-need');g.scrollIntoView({block:'center',behavior:'smooth'});return;}
    var cart=JSON.parse(localStorage.getItem('amb_cart')||'[]');
    // carts saved before 23.12 hold the slug as id
    cart.forEach(function(x){if(x.id===btn.dataset.slug)x.id=id;});
    var have=cart.reduce(function(a,x){return a+(x.id===id?(x.qty||1):0)},0);
    var ex=cart.find(function(x){return x.id===id&&(x.size||'')===size;});
    if(max&&have>=max){ex=null;}
    else if(ex){ex.qty=(ex.qty||1)+1;}
    else{cart.push({id:id,name:name,img:img,material:material,price:price,size:size,qty:1,max:max});}
    localStorage.setItem('amb_cart',JSON.stringify(cart));
    if(!max||have<max)gaNext('add_to_cart',[gaItem(btn.dataset)]);
  }catch(e){}
  // ?added=1 makes app.js openCart() on load, so the buyer sees their item.
  // stay in the page language: /id/products/… → /id/shop, /ka/… → /ka/shop, EN → /shop
  location.href=((location.pathname.match(/^\\/(id|ka)(?=\\/)/)||[''])[0])+'/shop?added=1';
}
</script>

<script>
try{var n=(JSON.parse(localStorage.getItem('amb_cart')||'[]')).reduce(function(a,x){return a+(x.qty||1)},0);if(n){var c=document.querySelector('.pp-cart');if(c){var b=document.createElement('span');b.className='pp-cart-n';b.textContent=n;c.appendChild(b)}}}catch(e){}
</script>
<script>
// Phones: the floating chat button steps aside while the price, Add to Cart and delivery/returns lines are under it.
(function(){var on=new Set(),io=window.IntersectionObserver&&new IntersectionObserver(function(es){es.forEach(function(e){on[e.isIntersecting?'add':'delete'](e.target)});document.body.classList.toggle('pp-fab-off',on.size>0)},{rootMargin:'-75% 0px 0px 0px'});if(io)document.querySelectorAll('.pp-buy,.pp-assure').forEach(function(e){io.observe(e)})})();
</script>
</body>
</html>`;
}

// ── sitemap update ────────────────────────────────────────────────────────────

function buildSitemap(slugs) {
  const existing = fs.readFileSync(path.join(__dirname, '../sitemap.xml'), 'utf8');

  // Remove existing product URLs if any (idempotent)
  const stripped = existing.replace(/<url>\s*<loc>[^<]*\/products\/[^<]*<\/loc>[\s\S]*?<\/url>/g, '');

  const productEntries = slugs.map(slug => `  <url>
    <loc>${SITE}/products/${slug}</loc>
    <lastmod>${TODAY}</lastmod>
  </url>`).join('\n');

  return stripped.replace('</urlset>', `${productEntries}\n</urlset>`);
}

// ── data sources ──────────────────────────────────────────────────────────────
// Must stay byte-for-byte aligned with generate-categories.js so product page
// filenames match the /products/<slug> links emitted on category/hub pages.

// Data-hygiene applied at the single Airtable→snapshot write point, so a future
// SYNC_AIRTABLE=1 can never re-introduce the bugs cleaned up on 2026-08-27:
// double-encoded &amp;, inconsistent metal wording, generic "Amber", duplicate names.
// Both generators read the resulting clean snapshot, so slugs stay consistent.
const CAT_NOUN = { rings: 'Ring', earrings: 'Earrings', pendants: 'Pendant', bracelets: 'Bracelet', chains: 'Chain' };
function normMaterial(m) {
  return String(m || '')
    .replace(/&amp;/g, '&')
    .replace(/·\s*925 Silver\b/g, '· 925 Sterling Silver')
    .replace(/·\s*Sterling Silver\b/g, '· 925 Sterling Silver')
    .replace(/·\s*Silver\b/g, '· 925 Sterling Silver')
    .replace(/\bOxidized Silver\b/g, 'Oxidized 925 Sterling Silver')
    .replace(/925 925/g, '925')
    .replace(/^Natural Amber\b/, 'Natural Baltic Amber');
}
function normMetal(m) {
  return String(m || '').replace(/&amp;/g, '&').replace(/\b925 Silver\b/g, '925 Sterling Silver');
}
// Duplicate display names (a themed "family" sold as ring + earrings + bracelet…)
// get disambiguated by their category noun, then by amber color as a fallback.
function uniquifyNames(products) {
  const groups = {};
  products.forEach(p => { const k = (p.name || '').toLowerCase().trim(); (groups[k] = groups[k] || []).push(p); });
  Object.values(groups).forEach(g => {
    if (g.length < 2) return;
    const seen = new Set();
    g.forEach(p => {
      let nn = `${p.name} ${CAT_NOUN[p.cat] || ''}`.trim();
      if (seen.has(nn.toLowerCase())) {
        const col = ((p.props && p.props.Stone) || '').replace(/Natural |Baltic |Amber|·.*/g, '').trim();
        nn = `${p.name} ${CAT_NOUN[p.cat] || ''} ${col}`.trim();
      }
      seen.add(nn.toLowerCase());
      p.name = nn;
    });
  });
  return products;
}

function normalizeAirtable(records) {
  const mapped = records.map(rec => {
    const f = rec.fields;
    const props = {};
    if (f.Stone)      props.Stone      = f.Stone;
    if (f.Metal)      props.Metal      = normMetal(f.Metal);
    if (f.Collection) props.Collection = f.Collection;
    if (f.Closure)    props.Closure    = f.Closure;
    if (f.Chain)      props.Chain      = f.Chain;
    return {
      rec:      rec.id,   // Airtable record id — survives renames
      name:     f.Name || '',
      cat:      (f.Category || '').toLowerCase(),
      price:    f.Price || 0,
      badge:    f.Badge || null,
      img:      String(f.Image || '').replace(SITE, ''),   // own-site URLs stored as site paths
      material: normMaterial(f.Material || ''),
      desc:     TAGLINES[rec.id] || f.Description || '',
      props,
    };
  });
  return uniquifyNames(mapped);
}

// Airtable is the source of names/prices/texts, but the snapshot also holds fields Airtable has
// no columns for: stable numeric id (cart + api/order), photo gallery (imgs) and extra
// spec rows (Colors, Plating, Width…). Carry them over by Airtable record id (name+category for
// snapshots written before 09.12) so a sync — or a rename — never drops them or changes the id.
// The gallery is kept only while Airtable still points at the same photo number.
const AIRTABLE_PROPS = new Set(['Stone', 'Metal', 'Collection', 'Closure', 'Chain']);
const photoNum = (u) => (String(u || '').match(/(\d{5,})/) || [])[1] || '';
function keepSnapshotExtras(records) {
  let old = [];
  try { old = loadLocalProducts(); } catch (e) { return records; }
  const byKey = new Map(old.map((p) => [`${p.name}|${p.cat}`, p]));
  const byRec = new Map(old.filter((p) => p.rec).map((p) => [p.rec, p]));
  let nextId = Math.max(0, ...old.map((p) => Number(p.id) || 0)) + 1;
  return records.map((p) => {
    const o = byRec.get(p.rec) || byKey.get(`${p.name}|${p.cat}`);
    const out = { id: o && o.id ? o.id : nextId++, ...p };
    if (o) {
      const extra = Object.fromEntries(Object.entries(o.props || {}).filter(([k]) => !AIRTABLE_PROPS.has(k)));
      out.props = { ...p.props, ...extra };
      // Same photo number → keep the snapshot's already-normalized local path (/images/products/N.webp).
      if (photoNum(o.img) && photoNum(o.img) === photoNum(p.img)) out.img = o.img;
      if (Array.isArray(o.imgs) && o.imgs.length && photoNum(o.imgs[0]) === photoNum(p.img)) out.imgs = o.imgs;
    }
    return out;
  });
}

function loadLocalProducts() {
  // /tmp for local dev; data/products.json is the committed source used on Vercel build
  const p = fs.existsSync('/tmp/products.json') ? '/tmp/products.json'
          : path.join(__dirname, '..', 'data', 'products.json');
  if (!fs.existsSync(p)) throw new Error('No products.json (checked /tmp and data/)');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

async function loadProducts() {
  // Hit Airtable ONLY on an explicit catalog sync (SYNC_AIRTABLE=1), never on every
  // deploy. Vercel rebuilds on each push; fetching every time burned the monthly
  // Airtable API quota (429 PUBLIC_API_BILLING_LIMIT_EXCEEDED). Normal builds use the
  // committed data/products.json snapshot (0 API calls). Refresh catalog:
  //   SYNC_AIRTABLE=1 npm run build   → updates data/products.json → commit to publish.
  if (PAT && process.env.SYNC_AIRTABLE) {
    try {
      console.log('📦 Fetching products from Airtable (SYNC_AIRTABLE)…');
      const records = keepSnapshotExtras(normalizeAirtable(await fetchProducts()));
      console.log(`✓  ${records.length} products fetched from Airtable`);
      const snap = path.join(__dirname, '..', 'data', 'products.json');
      fs.writeFileSync(snap, JSON.stringify(records, null, 2), 'utf8');
      console.log('✓  snapshot written → data/products.json (commit to publish)');
      return records;
    } catch (err) {
      console.warn(`⚠  Airtable sync failed (${err.message}) — using committed snapshot`);
    }
  }
  const local = loadLocalProducts();
  console.log(`✓  ${local.length} products from committed snapshot (set SYNC_AIRTABLE=1 to refresh from Airtable)`);
  return local;
}

// Identical duplicate-name suffix rule to generate-categories.js::assignSlugs.


// ── /shop static grid (crawlable) ───────────────────────────────────────────
// Googlebot sees a real product list with /products/<slug> links; shop.js
// re-renders #prod-grid for users on load. Injected idempotently via markers.

// First cards of the static grid are above the fold on every viewport: no lazy-load, first is LCP.
const STATIC_EAGER_CARDS = 4;
function staticShopCard(p, i) {
  const name = displayName(p);
  const badge = isSoldOut(p) ? '<div class="pbadge sold-out">Out of stock</div>' : p.badge
    ? `<div class="pbadge ${esc(p.badge)}">${p.badge === 'bestseller' ? 'Best Seller' : p.badge === 'limited' ? 'Limited' : 'New'}</div>`
    : '';
  return `<a class="pc" data-cat="${esc(p.cat)}" href="/products/${esc(p.slug)}" style="text-decoration:none;color:inherit">
      <div class="pc-inner">
        <div class="pc-img" style="position:relative">${badge}${(() => {
          const absO = absImg(p.img), w = webpSibling(absO);
          const orig = relImg(absO), webp = w && relImg(w);
          const load = Number.isInteger(i) && i < STATIC_EAGER_CARDS
            ? `loading="eager"${i === 0 ? ' fetchpriority="high"' : ''}` : 'loading="lazy"';
          const a = `alt="${esc(name)} — AMBERRA ${/amber/i.test(p.material || "") ? "amber" : "silver"} jewelry" ${load} width="400" height="400"`;
          return webp
            ? `<img src="${esc(webp)}" onerror="this.onerror=null;this.src='${esc(orig)}'" ${a}>`
            : `<img src="${esc(orig)}"${srcset(orig)} ${a}>`;
        })()}</div>
        <div class="pc-label">
          <span class="pcat">${esc((p.cat || '').toUpperCase())}</span>
          <h3 class="pname">${esc(name)}</h3>
          <p class="pmaterial" title="${esc(p.material || '')}">${esc(String(p.material || '').split(' · ').slice(0, 2).join(' · '))}</p>
          <div class="pfoot"><span class="pprice" data-usd="${p.price}">$${p.price}</span></div>
        </div>
      </div>
    </a>`;
}

// ── index.html bestsellers (curated top 8, crawlable) ──────────────────────
function injectBestsellers(relFile, products) {
  const p = path.join(__dirname, '..', relFile);
  if (!fs.existsSync(p)) return;
  const html = fs.readFileSync(p, 'utf8');
  const si = html.indexOf('<!-- BS_START');
  const ei = html.indexOf('<!-- BS_END -->');
  if (si === -1 || ei === -1) return;
  const startClose = html.indexOf('-->', si) + 3;
  // In stock and with a dark-block cutout on disk: a sold-out piece must not be featured.
  const cutout = (x) => relImg(absImg(x.img)).split('?')[0].replace(/-u(-m)?\.webp$/, '-ubs.webp');
  const withSlug = products.filter(x => x.slug && !isSoldOut(x) && /-ubs\.webp$/.test(cutout(x))
    && fs.existsSync(path.join(__dirname, '..', cutout(x))));
  // Curated: only pieces that cut out cleanly on the dark block (no white inside the silhouette).
  const CURATED = [
    ['earrings', 'Sunset Earrings'], ['pendants', 'Fruit of the Sun Pendant'],
    ['rings', 'Solar Sphere Ring · Red'], ['earrings', 'Circle of the Sun Earrings'],
    ['rings', 'All-Seeing Eye Ring · Cognac'], ['rings', 'Sunset Ring'],
  ];
  const pick = (cat, name) => withSlug.find(x => x.cat === cat && x.name === name);
  const list = CURATED.map(([c, n]) => pick(c, n)).filter(Boolean);
  const have = new Set(list);
  for (const x of withSlug) { if (list.length >= 6) break; if (!have.has(x)) list.push(x); } // fallback pad
  // dark block: transparent cutouts (-bs) so no white tile sits on the gradient (law 09.12)
  const cards = list.map(p => staticShopCard(p)).join('\n      ') // below the fold: all lazy
    .replace(/-u-m(300|600)?\.webp/g, '-ubs$1.webp');
  const out = html.slice(0, startClose) + '\n      ' + cards + '\n    ' + html.slice(ei);
  fs.writeFileSync(p, out, 'utf8');
  console.log(`✓  ${relFile} bestsellers injected (${list.length} cards)`);
  return list;
}

// ── ItemList JSON-LD (index/shop) from the live catalog ─────────────────────
// Was hand-written and drifted (8 removed pieces at old prices, audit 11.12).
// Rewrites the first ld+json block whose ItemList holds Products; ids/names kept.
const LD_ITEMS = 8;
function ldProduct(p) {
  const url = `${SITE}/products/${p.slug}`;
  const desc = String(p.desc || '').replace(/\b(designed|hand-?crafted|hand-?made|made|created|crafted|born) (in|on) Bali\b/gi,
    (m) => (m[0] === m[0].toUpperCase() ? 'Illuminated' : 'illuminated') + ' in Bali');
  return {
    '@type': 'Product', name: displayName(p), url, image: absImg(p.img).split('?')[0],
    ...(desc ? { description: desc } : {}),
    sku: 'AMB-' + String(p.id != null ? p.id : p.slug).padStart(4, '0'),
    brand: { '@type': 'Brand', name: 'AMBERRA' }, material: p.material || '925 Sterling Silver',
    offers: { '@type': 'Offer', url, priceCurrency: 'USD', price: String(p.price),
      availability: `https://schema.org/${isSoldOut(p) ? 'OutOfStock' : 'InStock'}`, itemCondition: 'https://schema.org/NewCondition' },
  };
}
function injectItemListLd(relFile, list) {
  const p = path.join(__dirname, '..', relFile);
  if (!fs.existsSync(p)) return;
  const html = fs.readFileSync(p, 'utf8');
  const re = /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g;
  let done = false;
  const out = html.replace(re, (all, a, body, z) => {
    if (done) return all;
    let obj; try { obj = JSON.parse(body); } catch { return all; }
    const nodes = obj['@graph'] || [obj];
    const node = nodes.find(n => n['@type'] === 'ItemList' && (n.itemListElement || [])
      .some(e => e.item && e.item['@type'] === 'Product'));
    if (!node) return all;
    node.itemListElement = list.map((x, i) => ({ '@type': 'ListItem', position: i + 1, item: ldProduct(x) }));
    node.numberOfItems = list.length;
    done = true;
    return `${a}\n${JSON.stringify(obj, null, 2)}\n${z}`;
  });
  if (!done) return;
  fs.writeFileSync(p, out, 'utf8');
  console.log(`✓  ${relFile} ItemList JSON-LD synced (${list.length} products)`);
}

function injectStaticGrid(relFile, products) {
  const p = path.join(__dirname, '..', relFile);
  if (!fs.existsSync(p)) return;
  const html = fs.readFileSync(p, 'utf8');
  const si = html.indexOf('<!-- STATIC_GRID_START');
  const ei = html.indexOf('<!-- STATIC_GRID_END -->');
  if (si === -1 || ei === -1) return;
  const startClose = html.indexOf('-->', si) + 3;
  const list  = products.filter(x => x.slug);
  const cards = list.map(staticShopCard).join('\n    ');
  const out   = html.slice(0, startClose) + '\n    ' + cards + '\n    ' + html.slice(ei);
  fs.writeFileSync(p, out, 'utf8');
  console.log(`✓  ${relFile} static grid injected (${list.length} cards)`);
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  let products;
  try {
    products = await loadProducts();
  } catch (err) {
    console.error('❌ No product source available:', err.message);
    process.exit(0); // non-fatal — deploy continues without product pages
  }

  assignSlugs(products);


  // Mark products whose name is shared by another SKU — their pages get a
  // stone-qualified title/H1 so they don't cannibalise each other.
  const nameCounts = {};
  for (const p of products) {
    if (!p.name) continue;
    const k = p.name.toLowerCase();
    nameCounts[k] = (nameCounts[k] || 0) + 1;
  }
  for (const p of products) {
    if (p.name && nameCounts[p.name.toLowerCase()] > 1) p.dup = true;
  }

  // Inventory sheet: family (set block + swatches) and stock.
  attachExtras(products);

  // Related products for "You May Also Like": see scripts/related.js.
  // Pieces already shown as swatches or in "Complete the Set" are skipped.
  const withSlug = products.filter(p => p.slug);
  const linked = new Map();
  for (const p of withSlug) {
    p._related = pickRelated(p, withSlug, isSoldOut, linked);
  }

  const outDir = path.join(__dirname, '../products');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);

  const slugs   = [];
  const written = new Set();

  for (const p of products) {
    if (!p.slug) continue;
    const html = productHTML(p, p.slug);
    fs.writeFileSync(path.join(outDir, `${p.slug}.html`), html, 'utf8');
    slugs.push(p.slug);
    written.add(`${p.slug}.html`);
  }

  console.log(`✓  ${slugs.length} product pages written to /products/`);

  // Inject crawlable static grid into /shop and /catalog
  injectStaticGrid('shop.html', products);
  injectStaticGrid('catalog.html', products);
  const featured = injectBestsellers('index.html', products) || [];
  const ldList = featured.concat(products.filter(x => x.slug && !featured.includes(x))).slice(0, LD_ITEMS);
  injectItemListLd('index.html', ldList);
  injectItemListLd('shop.html', products.filter(x => x.slug).slice(0, LD_ITEMS));

  // Orphan cleanup — remove stale product pages no longer backed by a product.
  let removed = 0;
  for (const file of fs.readdirSync(outDir)) {
    if (file.endsWith('.html') && !written.has(file)) {
      fs.unlinkSync(path.join(outDir, file));
      removed++;
    }
  }
  if (removed) console.log(`✓  ${removed} orphan product page(s) removed`);

  // Update sitemap
  const updatedSitemap = buildSitemap(slugs);
  fs.writeFileSync(path.join(__dirname, '../sitemap.xml'), updatedSitemap, 'utf8');
  console.log(`✓  sitemap.xml updated (${slugs.length} product URLs added)`);
}

main().catch(err => {
  console.error('❌ Build script error:', err);
  process.exit(0); // non-fatal
});
