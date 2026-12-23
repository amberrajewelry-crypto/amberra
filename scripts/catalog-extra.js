// scripts/catalog-extra.js — data from the inventory sheet (data/catalog-extra.json,
// written by import-catalog-extra.py): design family, stock count, sheet article.
// Shared by generate-products.js (colour swatches, set block, stock line) and
// generate-collections.js (one landing per family sold as more than one piece type).
const fs = require('fs');
const path = require('path');
const { toSlug } = require('./slug');

const FILE = path.join(__dirname, '..', 'data', 'catalog-extra.json');
let EXTRA = {};
try { EXTRA = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { EXTRA = {}; }

const CAT_ORDER = ['pendants', 'earrings', 'rings', 'bracelets', 'chains'];
const catRank = (c) => { const i = CAT_ORDER.indexOf(c); return i === -1 ? 99 : i; };

// Variant label = the part after " · " in the display name ("Magic Crab Ring · Green" → "Green").
function variantLabel(p) { const m = String(p.name || '').split(' · '); return m.length > 1 ? m[m.length - 1].trim() : ''; }

// Attach family/stock to each product; returns the family index.
//   families: Map<familyName, { name, slug, items[], cats:Set }>
function attachExtras(products) {
  const families = new Map();
  for (const p of products) {
    const x = EXTRA[p.rec];
    if (!x) continue;
    p.family = x.family;
    p.stock = Number.isInteger(x.stock) ? x.stock : null;
    p.sizes = Array.isArray(x.sizes) ? x.sizes : null;   // in-stock sizes (import-sizes.py)
    if (!p.slug) continue;
    let f = families.get(x.family);
    if (!f) { f = { name: x.family, slug: toSlug(x.family), items: [], cats: new Set() }; families.set(x.family, f); }
    f.items.push(p);
    f.cats.add(p.cat);
  }
  for (const f of families.values()) f.items.sort((a, b) => catRank(a.cat) - catRank(b.cat));
  for (const p of products) {
    const f = p.family && families.get(p.family);
    if (!f) continue;
    // Same design + same piece type, other colour/metal → swatches (only when every one has a label).
    const vars = f.items.filter(q => q.cat === p.cat);
    p._variants = vars.length > 1 && vars.every(variantLabel) ? vars : [];
    // Other piece types of the same design → "Complete the Set"; one card per type
    // (the colour twin closest in name/colour first, else the first of that type).
    const mine = variantLabel(p);
    const others = [];
    for (const c of [...f.cats].sort((a, b) => catRank(a) - catRank(b))) {
      if (c === p.cat) continue;
      const ofCat = f.items.filter(q => q.cat === c);
      others.push(ofCat.find(q => mine && variantLabel(q) === mine) || ofCat[0]);
    }
    p._set = others;
    p._family = f.cats.size > 1 ? f : null; // only multi-type families get a landing page
  }
  return families;
}

// Sold out = the inventory count is exactly 0 (unknown stock stays purchasable).
function isSoldOut(p) { const x = EXTRA[p.rec]; return !!x && x.stock === 0; }

module.exports = { attachExtras, variantLabel, isSoldOut, EXTRA };
