// account.js — /account: sign-in by an emailed code, orders, delivery details, wishlist.
// The owner's address opens the list of all orders with a status selector.
(function () {
  const $ = id => document.getElementById('ac-' + id);
  const LANG = ['id', 'ka'].includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
  const LOCALE = { en: 'en-GB', id: 'id-ID', ka: 'ka-GE' }[LANG];
  const PAUSE_S = 60;
  const STATUS = { received: 'Order received', paid: 'Paid', shipped: 'Shipped', cancelled: 'Cancelled' };
  const ERR = {
    invalid_email: 'Please check your email address.',
    wait: 'Too many codes requested. Please try again later.',
    bad_code: 'The code is wrong or has expired.',
    send_failed: 'The code was not sent. Please try again or write to us on WhatsApp.',
    other: 'Something went wrong. Please try again.',
  };
  let email = '';

  async function api(action, data) {
    try {
      const r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, lang: LANG, ...data }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return d;
      return { error: r.status === 429 ? 'wait' : d.error || 'other' };
    } catch { return { error: 'other' }; }
  }
  const say = (el, text, bad) => { el.textContent = text || ''; el.classList.toggle('ac-err', !!bad); };
  const fail = (el, code) => say(el, ERR[code] || ERR.other, true);
  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  // Runs a form action once: the button stays off until the answer comes.
  function onSubmit(form, fn) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const b = form.querySelector('[type=submit]');
      if (b.disabled) return;
      b.disabled = true;
      try { await fn(); } finally { b.disabled = false; }
    });
  }
  function show(part) {
    for (const p of ['load', 'in', 'home']) $(p).hidden = p !== part;
  }

  // ── Sign-in ──
  let timer;
  function pause() {
    const b = $('again');
    clearTimeout(timer);
    b.disabled = true;
    timer = setTimeout(() => { b.disabled = false; }, PAUSE_S * 1000);
  }
  function step(code) {
    $('email-form').hidden = code;
    $('code-form').hidden = !code;
    say($('in-msg'), '');
    $(code ? 'code' : 'email').focus();
  }
  async function send() {
    email = $('email').value.trim();
    if (!email || !$('email').checkValidity()) { fail($('in-msg'), 'invalid_email'); return false; }
    const d = await api('code', { email });
    if (d.error) { fail($('in-msg'), d.error); return false; }
    $('to').textContent = email;
    $('code').value = '';
    step(true);
    pause();
    return true;
  }
  onSubmit($('email-form'), send);
  $('again').onclick = async () => {
    $('again').disabled = true;
    if (await send()) say($('in-msg'), 'A new code has been sent.');
    else $('again').disabled = false;
  };
  $('other').onclick = () => step(false);
  onSubmit($('code-form'), async () => {
    const d = await api('verify', { email, code: $('code').value });
    if (d.error) { fail($('in-msg'), d.error); $('code').select(); return; }
    await load();
  });

  // ── Orders ──
  // Same rules as in the cart: rupiah on /id, lari on /ka, the promo rounded the same way (app.js promoSums).
  function money(o) {
    const v = window.priceValue;
    if (window.getCurrency() === 'USD') return window.formatMoney(o.total);
    const sum = (o.lines || []).reduce((n, l) => n + v(l.price) * (l.qty || 1), 0) || v(o.subtotal || o.total);
    if (!o.promo) return window.formatMoney(sum);
    const step = window.promoStep();
    return window.formatMoney(Math.floor(sum * (100 - o.promo.pct) / 100 / step) * step);
  }
  function orderCard(o, owner) {
    const box = el('div', null, 'ac-order'), top = el('div', null, 'ac-top');
    const num = el('strong', o.id);
    num.translate = false;
    top.append(num, el('span', new Date(o.date).toLocaleDateString(LOCALE,
      { day: 'numeric', month: 'long', year: 'numeric' })));
    box.append(top);
    for (const l of o.lines) {
      box.append(el('p', l.name + (l.size ? ' · ' + l.size : '') + (l.qty > 1 ? ' × ' + l.qty : '')));
    }
    if (o.promo && o.promo.gift) box.append(el('p', 'Candle as a gift'));
    const sum = el('p');
    sum.append(el('span', 'Total'), ' ', el('strong', owner ? '$' + o.total : money(o)));
    box.append(sum);
    if (!owner) { box.append(el('p', STATUS[o.status] || o.status)); return box; }
    const c = o.customer;
    box.append(el('p', [c.name, c.phone, c.email, c.address, c.note].filter(Boolean).join('\n')));
    const lab = el('label'), sel = el('select'), note = el('span');
    note.setAttribute('role', 'status');
    for (const s in STATUS) { const op = el('option', STATUS[s]); op.value = s; sel.append(op); }
    sel.value = o.status;
    sel.onchange = async () => {
      sel.disabled = true;
      const d = await api('status', { id: o.id, status: sel.value });
      sel.disabled = false;
      if (d.status) { o.status = d.status; say(note, d.mailed === true ? 'Saved. The buyer got an email.' : d.mailed === false ? 'Saved, but the email to the buyer was not sent.' : 'Saved'); } else { sel.value = o.status; fail(note, d.error); }
    };
    lab.append(el('span', 'Status'), sel, note);
    box.append(lab);
    return box;
  }

  // ── Page ──
  async function load() {
    const d = await api('me', { orders: true });
    if (!d.signedIn) {
      if (!d.error) accountFlag(false); // a network error is not a sign-out
      show('in');
      if (d.error) fail($('in-msg'), d.error);
      return;
    }
    accountFlag(true);
    $('who').textContent = d.email;
    $('orders-t').textContent = d.owner ? 'All Orders' : 'My Orders';
    $('orders').replaceChildren(...d.orders.map(o => orderCard(o, d.owner)));
    $('none').hidden = d.orders.length > 0;
    $('buyer').hidden = $('del').hidden = d.owner;
    $('del-box').hidden = true;
    for (const k of ['name', 'phone', 'address']) $(k).value = d.customer[k] || '';
    show('home');
    syncWish();
  }
  onSubmit($('form'), async () => {
    const d = await api('save', { name: $('name').value, phone: $('phone').value, address: $('address').value });
    if (d.saved) say($('form-msg'), 'Saved'); else fail($('form-msg'), d.error);
  });
  $('form').addEventListener('input', () => say($('form-msg'), ''));
  async function leave(action) {
    const d = await api(action);
    if (d.signedIn !== false) { fail($('home-msg'), d.error); return; }
    accountFlag(false, true);
    location.reload();
  }
  $('out').onclick = () => leave('logout');
  $('del').onclick = () => { $('del-box').hidden = false; $('del-yes').focus(); };
  $('del-no').onclick = () => { $('del-box').hidden = true; $('del').focus(); };
  $('del-yes').onclick = () => leave('delete');
  load();
})();
