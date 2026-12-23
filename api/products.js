import fallbackProducts from '../data/products.json';
import NORM_LIST from '../data/img-norm.json';
import ALIAS from '../data/img-alias.json';
import EXTRA from '../data/catalog-extra.json';

// In-stock sizes from the inventory sheet (scripts/import-sizes.py): the size picker enables
// only these, every other size is shown as out of stock.
function attachSizes(products) {
  for (const p of products) {
    const x = EXTRA[p.rec];
    if (x && Array.isArray(x.sizes)) p.sizes = x.sizes;
    if (x && x.stock === 0) p.soldOut = true;
    if (x && x.stock > 0) p.stock = x.stock; // cart quantity limit
  }
  return products;
}

// ponytail: mirror of generate-products.js assignSlugs/toSlug — keep in sync so
// live cards link to the same /products/<slug> pages as the static HTML.
function toSlug(name) {
  return name.toLowerCase()
    .replace(/[àáâãäå]/g, 'a').replace(/[èéêë]/g, 'e')
    .replace(/[ìíîï]/g, 'i').replace(/[òóôõö]/g, 'o')
    .replace(/[ùúûü]/g, 'u').replace(/ñ/g, 'n')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
// Airtable still holds dead-host URLs (amberra-jewelry.com/img/NUM.jpg); every one has a local
// /images/products/NUM.webp (same mapping as scripts/generate-products.js absImg).
// ponytail: assumes the webp exists; add an existence list if new Airtable images skip the export.
const OLD_IMG = /^https?:\/\/(?:www\.)?amberra-?jewelry\.com\/img\/(\d+)\.(?:jpe?g|png)$/i;
// Airtable also holds relative local paths ("images/earrings/IMG_9622.JPG"): the jpg/png originals
// are not deployed (404) and relative URLs break on nested pages; every one has a .webp sibling.
const LOCAL_IMG = /^\/?(images\/.+)\.(?:jpe?g|png)$/i;
export function normImg(u) {
  const s = String(u || '');
  const m = s.match(OLD_IMG);
  if (m) return `/images/products/${m[1]}.webp?v=10`;
  const l = s.match(LOCAL_IMG);
  return l ? `/${l[1]}.webp` : u;
}

// Normalized photos (transparent bg, centered, same fill) live at "<name>-m.webp" — see scripts/img-norm.js
const NORM = new Set(NORM_LIST);
const NORM_RE = /^(.*?\/)?(images\/[^?#"]+?)\.(?:webp|jpe?g|png)(?:\?[^#"]*)?$/i;
function nimg(u) {
  let m = String(u || '').match(NORM_RE);
  if (m && ALIAS[m[2] + '.webp']) m = [m[0], m[1], ALIAS[m[2] + '.webp'].replace(/\.webp$/, '')];
  if (!m || !NORM.has(m[2] + '.webp')) return u;
  return (m[1] || '/') + m[2] + '-m.webp';
}

function normImgs(products) {
  for (const p of products) {
    p.img = nimg(normImg(p.img));
    if (Array.isArray(p.imgs)) p.imgs = p.imgs.map((u) => nimg(normImg(u)));
  }
  return products;
}

export function assignSlugs(products) {
  const seen = [];
  for (const p of products) {
    if (!p.name) continue;
    let slug = toSlug(p.name);
    if (seen.includes(slug)) slug = slug + '-' + seen.length;
    seen.push(slug);
    p.slug = slug;
  }
  return products;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=60');

  // Catalog = the committed snapshot data/products.json — the same data the product pages are
  // built from, so card links, ids (cart, api/create-payment) and texts always match the pages.
  // Live Airtable reads gave different slugs/ids (26 cards → 404, audit 09.12) and burned the API
  // quota. Airtable changes go live via: SYNC_AIRTABLE=1 build → commit data/products.json → deploy.
  res.status(200).json(attachSizes(assignSlugs(normImgs(structuredClone(fallbackProducts)))));
}
