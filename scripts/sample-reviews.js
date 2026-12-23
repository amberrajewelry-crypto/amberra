// SAMPLE client reviews — design placeholder only (Vladimir 01.12: «выдумай пока для образца»).
// Rendered on preview / local builds, never in production: invented reviews are illegal in the US
// (FTC rule on fake reviews, 2024) and break Google's review policy. No AggregateRating schema.
// Replace with real reviews (Airtable / review service) before enabling on production.
'use strict';

// Off by default since 09.12 (audit: invented reviews break Google review policy). Set AMBERRA_SAMPLE_REVIEWS=1 for a design preview.
const ENABLED = process.env.AMBERRA_SAMPLE_REVIEWS === '1';

const PEOPLE = [
  ['Charlotte M.', 'London'], ['Isabella R.', 'New York'], ['Sophie L.', 'Paris'],
  ['Olivia K.', 'Los Angeles'], ['Amelia T.', 'Singapore'], ['Hannah W.', 'Berlin'],
  ['Grace D.', 'Toronto'], ['Elena V.', 'Milan'], ['Clara B.', 'Zurich'],
  ['Mia S.', 'Singapore'], ['Laura P.', 'Madrid'], ['Nora H.', 'Copenhagen'],
  ['Victoria A.', 'Dubai'], ['Julia F.', 'Vienna'], ['Emma G.', 'Chicago'],
];

const BY_CAT = {
  rings: [
    ['Warm light on the hand', 'The amber holds the light like honey. The silver is cleanly finished and the ring sits comfortably all day.'],
    ['Exactly my size', 'I ordered my usual size and it fits perfectly. Even more beautiful in daylight than in the photos.'],
    ['A quiet statement', 'Elegant without being loud. I wear it every day and people always ask about it.'],
    ['Beautifully made', 'You can see the handwork in every detail of the setting. Packaged like a true luxury piece.'],
    ['A gift that landed', 'Bought it for my sister’s birthday. She has not taken it off since.'],
  ],
  earrings: [
    ['Light and luminous', 'Surprisingly light on the ear, so I forget I am wearing them. The amber glows against the skin.'],
    ['My new evening pair', 'They catch the candlelight beautifully. Refined, never flashy.'],
    ['Lovely craftsmanship', 'Fine silverwork and a secure closure. They feel like a piece from a jewelry house.'],
    ['Better in person', 'The colour of the amber is richer than I expected. Wonderful presentation box.'],
    ['Everyday elegance', 'Work by day, dinner by night. They go with everything I own.'],
  ],
  pendants: [
    ['Sits perfectly', 'The pendant rests right at the collarbone. The amber looks alive when the sun hits it.'],
    ['A meaningful gift', 'I gave it to my mother and she was moved. The quality is evident the moment you hold it.'],
    ['Simply beautiful', 'Clean lines, warm stone, and a chain that feels substantial. Highly recommend.'],
    ['Worn every day', 'Elegant enough for evenings, easy enough for every day. It never tangles.'],
    ['Thoughtful details', 'The bail and the setting are finished with real care. A piece to keep for years.'],
  ],
  bracelets: [
    ['Comfortable all day', 'It moves with the wrist and never pinches. The amber beads are perfectly matched.'],
    ['Pure warmth', 'The honey tones change with the light. A small daily luxury.'],
    ['Exquisite finish', 'Every link and stone is finished with care. It looks far more precious than its price.'],
    ['Stacks beautifully', 'I wear it with my watch and it is a perfect pairing.'],
    ['Gift-ready', 'Arrived beautifully wrapped. The recipient was delighted.'],
  ],
};
BY_CAT.chains = BY_CAT.pendants;
BY_CAT.necklaces = BY_CAT.pendants;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November'];

function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}

// Deterministic per product: same slug -> same sample on every build.
function reviewsFor(p) {
  if (!ENABLED) return null;
  const pool = BY_CAT[p.cat] || BY_CAT.rings;
  const h = hash(p.slug || p.name);
  const count = 6 + (h % 19);                            // 6..24
  const five = Math.round(count * (0.78 + ((h >> 5) % 18) / 100));
  const four = count - five;
  const avg = Math.round(((five * 5 + four * 4) / count) * 10) / 10;
  const items = [0, 1, 2, 3].map((i) => {
    const [title, text] = pool[(h + i * 2) % pool.length];
    const [name, city] = PEOPLE[(h + i * 4) % PEOPLE.length];
    return { title, text, name, city, rating: i === 3 && four ? 4 : 5,
      date: `${MONTHS[(h + i * 3) % MONTHS.length]} 2026` };
  });
  return { avg, count, dist: [five, four, 0, 0, 0], items };
}

module.exports = { reviewsFor, ENABLED };
