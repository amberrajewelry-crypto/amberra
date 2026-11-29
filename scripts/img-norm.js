// Map a product image URL to its normalized version (transparent bg, centered, 80% fill, 1000px)
// when one exists. New "-n" filenames bypass the 1-year immutable cache on /images/*.
const NORM = new Set(require('../data/img-norm.json'));
// Replaced photos (Airtable still points at the old file): old .webp path -> new source.
const ALIAS = require('../data/img-alias.json');
const RE = /^(.*?\/)?(images\/[^?#"]+?)\.(?:webp|jpe?g|png)(?:\?[^#"]*)?$/i;
module.exports = function nimg(u) {
  let m = String(u || '').match(RE);
  if (m && ALIAS[m[2] + '.webp']) m = [m[0], m[1], ALIAS[m[2] + '.webp'].replace(/\.webp$/, '')];
  if (!m || !NORM.has(m[2] + '.webp')) return u;
  return (m[1] && m[1] !== '' ? m[1] : '/') + m[2] + '-m.webp';
};

// Responsive copies written by scripts/photo-norm.py: <name>-m300.webp, <name>-m600.webp.
// Card grids render 110–260 CSS px; the product hero up to 720 px.
const VARIANT_WIDTHS = [300, 600];
const FULL_WIDTH = 1000;
const CARD_SIZES = '(max-width:600px) 34vw, 260px';
// ' srcset="…" sizes="…"' for a normalized -m.webp URL, '' for anything else.
module.exports.srcset = function srcset(u, sizes = CARD_SIZES) {
  const s = String(u || '');
  if (!/-m\.webp(?:$|\?)/.test(s)) return '';
  const set = VARIANT_WIDTHS.map(w => `${s.replace(/-m\.webp/, `-m${w}.webp`)} ${w}w`)
    .concat(`${s} ${FULL_WIDTH}w`).join(', ');
  return ` srcset="${set}" sizes="${sizes}"`;
};
module.exports.CARD_SIZES = CARD_SIZES;
