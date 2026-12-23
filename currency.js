// currency.js — USD base on EN pages; rupiah (IDR) on /id/ pages.
// DISPLAY ONLY: cart numeric base stays USD everywhere (amb_cart, data-price, crypto invoice).
// A price node opts in by carrying data-usd="<usdInteger>"; JS-rendered surfaces call formatPrice.
(function () {
  var cur = 'USD';
  // Indonesian pages (/id/…) show rupiah: USD × market rate (frankfurter 10.12.2026), rounded
  // up to the next Rp 50.000 (prices end in 50.000 / 100.000, never 10.000–40.000). Same rule as
  // scripts/build-i18n.mjs, so static and JS prices match. Rate is fixed: review monthly.
  var IDR_RATE = 18382, IDR_STEP = 50000;
  var isId = (document.documentElement.getAttribute('lang') || '').toLowerCase() === 'id';
  if (isId) { cur = 'IDR'; }
  var CFG = {
    USD: { locale: 'en-US', code: 'USD' },
    IDR: { locale: 'id-ID', code: 'IDR' }
  };

  window.getCurrency = function () { return cur; };

  window.formatPrice = function (usd) {
    var c = CFG[cur] || CFG.USD;
    var v = cur === 'IDR' ? (Number(usd) > 0 ? Math.ceil(Number(usd) * IDR_RATE / IDR_STEP) * IDR_STEP : 0) : Number(usd);
    return new Intl.NumberFormat(c.locale, {
      style: 'currency', currency: c.code, maximumFractionDigits: 0
    }).format(v);
  };

  // Numeric amount in the page currency, and a formatter for sums already in it (cart promo).
  window.priceValue = function (usd) {
    return cur === 'IDR' ? Math.ceil(Number(usd) * IDR_RATE / IDR_STEP) * IDR_STEP : Number(usd);
  };
  window.formatMoney = function (v) {
    var c = CFG[cur] || CFG.USD;
    return new Intl.NumberFormat(c.locale, {
      style: 'currency', currency: c.code, maximumFractionDigits: 0
    }).format(v);
  };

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
    if (isId) apply();   // rupiah on /id/; EN prices are already USD in the HTML
    return Promise.resolve();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.initCurrency);
  } else {
    window.initCurrency();
  }
})();
