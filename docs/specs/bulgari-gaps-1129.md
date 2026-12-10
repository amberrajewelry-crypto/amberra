# Spec: Bulgari gaps (29.11)

## Objective
Close the Bulgari feature gaps that fit a 93-piece handmade amber brand, without inventing facts.
User: buyer on phone/desktop choosing a piece or a gift.

## Scope (R1–R4)
- R1 Product page (scripts/generate-products.js → products/*.html), under Add to Cart:
  - "Send as a Gift" → WhatsApp prefilled: piece name + "gift box and handwritten note".
  - "Book a Consultation" → WhatsApp prefilled with piece name.
  - "Share" → navigator.share, fallback copy link + toast.
  - Details: "Ref. AMB-<id 3 digits>" (from products.json id), "Designed in: Bali".
- R2 /gifts page (new generator step from data/products.json): tiers Under $100 / $100–$200 / $200+,
  gift-box note, links to products. Link in footer Collections + mobile menu.
- R3 "Bestseller" badge only on the 6 curated home bestsellers (CURATED list already in generator). No "New" (no data).
- R4 Shop filters (shop.js, client-side): Amber colour (same amberColor() rule as /amber/<color>),
  Metal (Sterling Silver / Gold-plated / Rose gold), Price (<$100, $100–200, $200+). Keep Collection + Sort.
  Count updates; "Clear filters".

## Out of scope
Mega-menu, editorial lifestyle tiles (need model photos), order tracking, For Her/For Him (no data), Engagement.

## Commands
- Build: npm run build (node scripts/generate-products.js)
- Checks: node scripts/predeploy-check.mjs; node --check on changed js
- Local: python3 -m http.server 8765; Playwright 390 + 1440

## Boundaries
- Always: edit generators, not generated html; bump cache version; brand line "illuminated in Bali, crafted by our artisans".
- Never: "Illuminated in Bali", fake badges/reviews, payment or language changes, push to main.
- New UI strings: EN in markup with data-i18n keys; other 14 languages via existing i18n pipeline (verify it picks them up).

## Success criteria
- Product page: 3 new buttons work (WhatsApp URL contains piece name; share copies link), Ref + Designed in shown.
- /gifts returns 200, 3 tiers, every card links to an existing /products/ page.
- Exactly 6 cards with Bestseller badge in /shop.
- Filters: each combination updates grid + count; empty result shows message; Clear resets.
- 0 JS errors, 0 broken images, no horizontal overflow at 390 and 1440 on /, /shop, /gifts, 1 product page.
