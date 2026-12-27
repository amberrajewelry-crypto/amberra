// currency.js — USD on EN pages, rupiah (IDR) on /id/, lari (GEL) on /ka/.
// DISPLAY ONLY: cart numeric base stays USD everywhere (amb_cart, data-price, order total).
// A price node opts in by carrying data-usd="<usdInteger>"; JS-rendered surfaces call formatPrice.
(function () {
  // Same rates and rounding as CURRENCY in scripts/build-i18n.mjs, so static and JS prices match.
  // step: price tags are rounded up to it; promoStep: a promo total is rounded down to it.
  // Rates are fixed, review monthly: IDR frankfurter 10.12.2026; GEL National Bank of Georgia 26.12.2026.
  var intl = function (locale, code) {
    return function (v) {
      return new Intl.NumberFormat(locale, { style: 'currency', currency: code, maximumFractionDigits: 0 }).format(v);
    };
  };
  var CFG = {
    en: { code: 'USD', rate: 1, step: 0, promoStep: 1, fmt: intl('en-US', 'USD') },
    id: { code: 'IDR', rate: 18382, step: 50000, promoStep: 10000, fmt: intl('id-ID', 'IDR') },
    ka: { code: 'GEL', rate: 2.5863, step: 5, promoStep: 1,
      fmt: function (v) { return String(v).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + '\u00a0₾'; } }
  };
  var c = CFG[(document.documentElement.getAttribute('lang') || '').toLowerCase()] || CFG.en;

  window.getCurrency = function () { return c.code; };
  window.promoStep = function () { return c.promoStep; };
  // Numeric amount in the page currency, and a formatter for sums already in it (cart promo).
  window.priceValue = function (usd) {
    if (!c.step) return Number(usd);
    return Number(usd) > 0 ? Math.ceil(Number(usd) * c.rate / c.step) * c.step : 0;
  };
  window.formatMoney = function (v) { return c.fmt(v); };
  window.formatPrice = function (usd) { return c.fmt(window.priceValue(usd)); };

  // Reformat every static price node that declares its USD value, then re-render any
  // JS-driven surfaces present. Idempotent: always derives from data-usd, never from text.
  function apply() {
    var nodes = document.querySelectorAll('[data-usd]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = window.formatPrice(nodes[i].getAttribute('data-usd'));
    }
    try { if (typeof renderProducts === 'function') renderProducts(); } catch (e) {}
    try { if (typeof renderCart === 'function') renderCart(); } catch (e) {}
    document.dispatchEvent(new Event('currencychange'));
  }

  window.initCurrency = function () {
    if (c !== CFG.en) apply();   // EN prices are already USD in the HTML
    return Promise.resolve();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.initCurrency);
  } else {
    window.initCurrency();
  }
})();
