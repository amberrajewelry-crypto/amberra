// "You May Also Like": the next pieces of the same category after this one, in a circle,
// so every piece gets links from its neighbours (before, all pages linked to the same first four).
// Colour variants of one model are not shown side by side when there is another model to show;
// `linked` (piece → links so far) makes each model appear in the colour that has the fewest links.
const RELATED_COUNT = 4;

function pickRelated(p, products, isSoldOut, linked = new Map(), count = RELATED_COUNT) {
  const shown = new Set([p, ...(p._variants || []), ...(p._set || [])]);
  const start = products.indexOf(p) + 1;
  const circle = products.slice(start).concat(products.slice(0, start))
    .filter(q => !shown.has(q) && !isSoldOut(q));
  const same = circle.filter(q => q.cat === p.cat);
  const picks = [];
  const models = new Set();
  for (const q of same) {
    if (picks.length === count) break;
    if (models.has(q)) continue;
    const colours = [q, ...same.filter(v => (q._variants || []).includes(v))];
    const best = colours.reduce((a, b) => ((linked.get(b) || 0) < (linked.get(a) || 0) ? b : a));
    picks.push(best);
    for (const v of colours) models.add(v);
  }
  const rest = same.concat(circle.filter(q => q.cat !== p.cat)).filter(q => !picks.includes(q));
  const result = picks.concat(rest.slice(0, count - picks.length));
  for (const q of result) linked.set(q, (linked.get(q) || 0) + 1);
  return result;
}

module.exports = { pickRelated };
