// currency.js — USD base on EN pages; rupiah (IDR) on /id/ pages; auto-AUD for Australian EN visitors.
// DISPLAY ONLY: cart numeric base stays USD everywhere (amb_cart, data-price, crypto invoice).
// A price node opts in by carrying data-usd="<usdInteger>"; JS-rendered surfaces call formatPrice.
(function () {
  var cur = 'USD', rate = 1;
  // Indonesian pages (/id/…) show rupiah: USD × market rate (frankfurter 10.12.2026), then a
  // selling price ending in 9.000 (up to the next Rp 10.000, minus 1.000). Same rule as
  // scripts/build-i18n.mjs, so static and JS prices match. Rate is fixed: review monthly.
  var IDR_RATE = 18382, IDR_STEP = 10000, IDR_CHARM = 1000;
  var isId = (document.documentElement.getAttribute('lang') || '').toLowerCase() === 'id';
  if (isId) { cur = 'IDR'; }
  var CFG = {
    USD: { locale: 'en-US', code: 'USD' },
    IDR: { locale: 'id-ID', code: 'IDR' },
    // en-US (not en-AU) so AUD renders the unambiguous "A$" symbol; en-AU would show a bare "$".
    AUD: { locale: 'en-US', code: 'AUD' }
  };

  window.getCurrency = function () { return cur; };

  window.formatPrice = function (usd) {
    var c = CFG[cur] || CFG.USD;
    var v = cur === 'IDR' ? (Number(usd) > 0 ? Math.ceil(Number(usd) * IDR_RATE / IDR_STEP) * IDR_STEP - IDR_CHARM : 0) : Number(usd) * rate;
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
    if (isId) { apply(); return Promise.resolve(); }   // rupiah on /id/, never geo-switched
    return (window.__geoP = window.__geoP || fetch('/api/geo', { priority: 'low' }).then(function (r) { return r.json(); })).then(function (g) {
      if (!g || g.country !== 'AU') return;            // only AU switches to AUD, for now
      return fetch('/api/rates', { priority: 'low' }).then(function (r) { return r.json(); }).then(function (rates) {
        if (rates && rates.AUD > 0) { cur = 'AUD'; rate = rates.AUD; apply(); }
      });
    }).catch(function () { /* any failure → stay USD */ });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.initCurrency);
  } else {
    window.initCurrency();
  }
})();
