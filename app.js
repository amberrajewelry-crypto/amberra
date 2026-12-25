// ═══════════════════════════════════════════════════════════════════════════
// AMBERRA — Shared App JS (app.js)
// Used on every page: nav, translations, cart, wishlist, modals, chat, cookie
// ═══════════════════════════════════════════════════════════════════════════

// FAB auto-hide removed 29.11: chat + sound stay visible on mobile (FAB LUX in style.css).

// WebP delivery: rewrite local /images/*.jpg|png → .webp, fall back to original on 404.
// Remote (Cloudinary) and non-image paths are left untouched.
function wsrc(p){if(typeof p!=='string')return p;var w=/^\/?images\/.*\.(jpe?g|png)$/i.test(p)?p.replace(/\.(jpe?g|png)$/i,'.webp'):p;return /\/images\/products\/\d+\.webp$/.test(w)?w+'?v=10':w;}
// Responsive copies of normalized photos (<name>-m300/-m600.webp, scripts/photo-norm.py) → ' srcset sizes'.
function mss(p,s){if(typeof p!=='string'||!/-m\.webp(\?|$)/.test(p))return '';return ' srcset="'+p.replace(/-m\.webp/,'-m300.webp')+' 300w, '+p.replace(/-m\.webp/,'-m600.webp')+' 600w, '+p+' 1000w" sizes="'+(s||'(max-width:600px) 34vw, 260px')+'"';}
function wimg(el,src){if(!el)return;el.onerror=function(){this.onerror=null;this.src=src;};el.src=wsrc(src);}

// ── ACCOUNT ── the page is /account (account.html, account.js, api/account.js).
function openAcc(){location.href=(document.documentElement.lang==='id'?'/id':'')+'/account';}
async function accountApi(action,data){
  const r=await fetch('/api/account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data})});
  if(!r.ok)throw new Error('account '+r.status);
  return r.json();
}
// amb_acc = this browser is signed in (a hint only: the session itself is an HttpOnly cookie).
function accountFlag(on,clearWish){
  if(on){localStorage.setItem('amb_acc','1');return;}
  localStorage.removeItem('amb_acc');localStorage.removeItem('amb_wish_base');
  if(clearWish)setWish([]);
}

// ── FLY TO CART ANIMATION ──────────────────────────────────────────────────
function flyToCart(imgSrc,startEl){
  const cartBtn=document.getElementById('cart-badge');
  if(!cartBtn)return;
  const from=startEl.getBoundingClientRect();
  const to=cartBtn.getBoundingClientRect();
  const img=document.createElement('img');
  img.className='fly-img';
  img.src=imgSrc;
  img.style.left=from.left+'px';
  img.style.top=from.top+'px';
  document.body.appendChild(img);
  const dx=to.left-from.left;
  const dy=to.top-from.top;
  img.animate([
    {transform:'translate(0,0) scale(1)',opacity:1},
    {transform:`translate(${dx}px,${dy}px) scale(.15)`,opacity:0}
  ],{duration:700,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'})
  .onfinish=()=>img.remove();
}

// ── WISHLIST ───────────────────────────────────────────────────────────────
function readWish(){return JSON.parse(localStorage.getItem('amb_wish')||'[]');}
// Load from URL param ?wish=1,2,3 (shared link): added to the visitor's own wishlist, never replaces it.
(function(){const p=new URLSearchParams(location.search).get('wish');if(p){const ids=p.split(',').map(Number).filter(Boolean);if(ids.length){localStorage.setItem('amb_wish',JSON.stringify([...new Set([...readWish(),...ids])]));history.replaceState(null,'',location.pathname)}}})();
// ?added=1 — buyer clicked Add to Cart on a product landing page; open the drawer.
(function(){if(new URLSearchParams(location.search).get('added')){const clean=()=>{history.replaceState(null,'',location.pathname);};document.addEventListener('DOMContentLoaded',function(){try{openCart();}catch(e){}clean();});clean();}})();
let wishlist=readWish();
function isWished(id){return wishlist.includes(id)}
function setWish(list){
  wishlist=list;
  localStorage.setItem('amb_wish',JSON.stringify(wishlist));
  updateWishBadge();
  updateMobBadges();
  document.querySelectorAll('.pc-wish[data-id]').forEach(b=>b.classList.toggle('on',isWished(Number(b.dataset.id))));
}
function toggleWish(id,e){
  e&&e.stopPropagation();
  const was=isWished(id),list=readWish().filter(x=>x!==id); // re-read: another tab may have changed it
  setWish(was?list:[...list,id]);
  queueWish();
}
// Signed-in wishlist: sends only the changes since the last sync (amb_wish_base), gets the merged list.
const WISH_SYNC_MS=1000;
let wishTimer,wishBusy=false;
function queueWish(){
  if(!localStorage.getItem('amb_acc'))return;
  clearTimeout(wishTimer);wishTimer=setTimeout(syncWish,WISH_SYNC_MS);
}
async function syncWish(){
  if(!localStorage.getItem('amb_acc'))return;
  if(wishBusy){queueWish();return;}
  wishBusy=true;
  try{
    const base=JSON.parse(localStorage.getItem('amb_wish_base')||'[]'),sent=readWish();
    const d=await accountApi('wish',{add:sent.filter(x=>!base.includes(x)),remove:base.filter(x=>!sent.includes(x))});
    if(d.signedIn===false){accountFlag(false);return;}
    if(!Array.isArray(d.wishlist)||!localStorage.getItem('amb_acc'))return;
    const now=readWish(); // clicks made while waiting are kept and go with the next sync
    localStorage.setItem('amb_wish_base',JSON.stringify(d.wishlist));
    setWish([...d.wishlist.filter(x=>now.includes(x)||!sent.includes(x)),...now.filter(x=>!sent.includes(x)&&!d.wishlist.includes(x))]);
    const panel=document.getElementById('wish-panel');
    if(panel&&panel.classList.contains('open'))renderWishlist();
  }catch(e){} // offline: the next change or visit syncs again
  finally{wishBusy=false;}
}
document.addEventListener('DOMContentLoaded',()=>{ // once per tab; /account syncs by itself
  if(sessionStorage.getItem('amb_synced')||/\/account$/.test(location.pathname))return;
  sessionStorage.setItem('amb_synced','1');syncWish();
});
function updateWishBadge(){
  const b=document.getElementById('wish-badge');
  if(!b)return;
  b.textContent=wishlist.length;
  b.classList.toggle('show',wishlist.length>0);
}
let showingWishlist=false;
function toggleWishView(){openWishPanel();}
// Pages without shop.js have no catalog: the wishlist panel loads it on first open.
let wishCatalog=[];
function catalog(){return typeof products!=='undefined'&&products.length?products:wishCatalog;}
async function loadWishCatalog(){
  if(!wishlist.length||catalog().length)return;
  try{const r=await fetch('/api/products');if(r.ok)wishCatalog=await r.json();}catch(e){}
}
function openWished(id){
  closeWishPanel();
  if(typeof openDrawer==='function'){openDrawer(id);return;}
  const p=catalog().find(x=>x.id===id);
  if(p&&p.slug)location.href='/products/'+p.slug;
}
function renderWishlist(){
  const body=document.getElementById('wish-body');
  if(!body)return;
  const list=catalog().filter(p=>wishlist.includes(p.id));
  if(!list.length){
    body.innerHTML='<div class="cart-empty">YOUR WISHLIST IS EMPTY</div>';
    return;
  }
  const shareUrl=location.origin+'/shop?wish='+wishlist.join(',');
  body.innerHTML=`<button class="wish-share-btn" onclick="navigator.clipboard.writeText('${shareUrl}').then(()=>{this.textContent='Link copied ✦';setTimeout(()=>this.textContent='Share Wishlist',2000)})">Share Wishlist</button>`+list.map(p=>`
    <div class="wish-item" onclick="openWished(${p.id})">
      <img src="${wsrc(p.img)}"${mss(wsrc(p.img),'80px')} onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${p.img}'" alt="${p.name}">
      <div class="wish-item-info">
        <div class="wish-item-name">${p.name}</div>
        <div class="wish-item-mat">${p.material||p.cat}</div>
        <div class="wish-item-bot">
          <span class="wish-item-price">${window.formatPrice?window.formatPrice(p.price):'$'+p.price}</span>
          <button class="wish-item-rm" onclick="event.stopPropagation();toggleWish(${p.id},event);renderWishlist()" title="Remove">
            <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" fill="var(--amber)" stroke="var(--amber)"/></svg>
          </button>
        </div>
        ${p.soldOut?'<button class="wish-add-cart" disabled>Out of stock</button>':`<button class="wish-add-cart" onclick="event.stopPropagation();addToCart(${p.id})">Add to Cart</button>`}
      </div>
    </div>`).join('');
}
function openWishPanel(){
  loadWishCatalog().then(renderWishlist);
  document.getElementById('wish-drop').classList.add('open');
  document.getElementById('wish-panel').classList.add('open');
  document.getElementById('nav-shell').classList.add('nav-hidden');
  const sb=window.innerWidth-document.documentElement.clientWidth;
  document.body.style.paddingRight=sb+'px';
  document.body.style.overflow='hidden';
}
function closeWishPanel(){
  document.getElementById('wish-drop').classList.remove('open');
  document.getElementById('wish-panel').classList.remove('open');
  document.getElementById('nav-shell').classList.remove('nav-hidden');
  document.body.style.overflow='';
  document.body.style.paddingRight='';
}

// ── ANALYTICS EVENTS ───────────────────────────────────────────────────────
// Google Analytics: view_item, add_to_cart, generate_lead (order sent), whatsapp_click.
// Only the piece, its price and quantity are sent, never the buyer's details. gtag() just queues
// the event: nothing leaves the browser until the visitor accepts cookies (loader in <head>).
function gaItem(p,qty){return {item_id:String(p.id),item_name:p.name,price:Number(p.price)||0,quantity:qty||1};}
function gaEvent(name,items){
  if(typeof gtag!=='function')return;
  gtag('event',name,items?{currency:'USD',value:Math.round(items.reduce((s,x)=>s+x.price*x.quantity,0)*100)/100,items}:{});
}
// The page is about to change: keep the event for the next page, else it is lost with this one.
function gaNext(name,items){
  try{if(localStorage.getItem('ck_choice')==='accepted')sessionStorage.setItem('amb_ga',JSON.stringify([name,items]));}catch(e){}
}
(function(){
  try{
    const e=JSON.parse(sessionStorage.getItem('amb_ga')||'null');
    sessionStorage.removeItem('amb_ga');
    if(e)gaEvent(e[0],e[1]);
  }catch(err){}
  // Product page: the buy button carries the piece.
  const b=document.querySelector('.pp-cta[data-id]');
  if(b)gaEvent('view_item',[gaItem(b.dataset)]);
  document.addEventListener('click',e=>{
    if(e.target.closest&&e.target.closest('a[href*="wa.me/"],a[href*="api.whatsapp.com"]'))gaEvent('whatsapp_click');
  },true); // capture: some cards stop the click from bubbling
})();

// ── CART ───────────────────────────────────────────────────────────────────
// /thank-you?order=… — order placed or paid: empty the cart of that order, show its number.
(function(){
  if(!/\/thank-you$/.test(location.pathname))return;
  const o=new URLSearchParams(location.search).get('order')||'';
  if(!/^AMBERRA-[\w-]{5,40}$/.test(o))return;
  if(localStorage.getItem('amb_order')===o){localStorage.removeItem('amb_cart');localStorage.removeItem('amb_order');}
  document.addEventListener('DOMContentLoaded',()=>{
    const n=document.getElementById('ty-num');if(n){n.textContent=o;n.parentElement.hidden=false;}
  });
})();
let cart=JSON.parse(localStorage.getItem('amb_cart')||'[]');
// Carts saved before the domain move hold dead-host images (amberra-jewelry.com/img/NUM.jpg) —
// same mapping as api/products.js normImg.
cart.forEach(x=>{const m=String(x.img||'').match(/amberra-?jewelry\.com\/img\/(\d+)\.(?:jpe?g|png)$/i);if(m)x.img='/images/products/'+m[1]+'.webp';});
let drawerProductId=null;
const CART_MAX_QTY=20;
// How many of this piece may be in the cart: stock from the catalog, shared by all sizes.
function cartMax(x){return x.max>0?x.max:CART_MAX_QTY;}
function cartCount(id){return cart.reduce((s,x)=>s+(x.id===id?(x.qty||1):0),0);}
function cartUsd(){return Math.round(cart.reduce((s,x)=>s+Number(x.price)*(x.qty||1),0)*100)/100;}
function isInCart(id){return cart.some(x=>x.id===id)}
function addToCart(id, size){
  const p=catalog().find(x=>x.id===id);
  if(!p||p.soldOut)return;
  const sz=size||'';
  cart.forEach(x=>{if(p.slug&&x.id===p.slug)x.id=p.id;}); // carts saved with a slug id before 23.12
  const max=p.stock>0?p.stock:0;
  if(cartCount(id)>=cartMax({max}))return;
  const existing=cart.find(x=>x.id===id && (x.size||'')===sz);
  if(existing){existing.qty=(existing.qty||1)+1;}
  else{cart.push({id:p.id,name:p.name,img:p.img,material:p.material,price:p.price,size:sz,qty:1,max});}
  localStorage.setItem('amb_cart',JSON.stringify(cart));
  updateCartBadge();
  updateMobBadges();
  gaEvent('add_to_cart',[gaItem(p)]);
}
function addToCartFromDrawer(){
  if(!drawerProductId)return;
  const size=(typeof getSelectedSize==='function')?getSelectedSize():'';
  // Size picker present but nothing chosen → ask for a size instead of adding a blank one.
  const need=document.querySelector('#d-size .sz-btns');
  if(need&&!size){need.closest('.d-size').classList.add('d-size-need');return;}
  addToCart(drawerProductId, size);
  const btn=document.getElementById('d-cart');
  if(btn){
    const item=cart.find(x=>x.id===drawerProductId);
    const qty=item?item.qty:1;
    btn.textContent=qty>1?`In Cart (${qty})`:'Added ✓';
    btn.classList.add('in-cart');
    btn.disabled=false;
  }
  const dimg=document.getElementById('d-img');
  if(dimg)flyToCart(dimg.src,dimg);
}
function changeQty(idx,delta){
  const item=cart[idx];
  if(!item||(delta>0&&cartCount(item.id)>=cartMax(item)))return;
  item.qty=(item.qty||1)+delta;
  if(item.qty<1){cart.splice(idx,1);}
  localStorage.setItem('amb_cart',JSON.stringify(cart));
  updateCartBadge();
  updateMobBadges();
  renderCart();
}
function removeFromCart(idx){
  cart.splice(idx,1);
  localStorage.setItem('amb_cart',JSON.stringify(cart));
  updateCartBadge();
  updateMobBadges();
  renderCart();
}
function updateCartBadge(){
  const b=document.getElementById('cart-badge');
  if(!b)return;
  const total=cart.reduce((s,x)=>s+(x.qty||1),0);
  b.textContent=total;
  b.classList.toggle('show',total>0);
}
function openCart(){
  renderCart();
  document.getElementById('cart-drop').classList.add('open');
  document.getElementById('cart-panel').classList.add('open');
  document.getElementById('nav-shell').classList.add('nav-hidden');
  const sb=window.innerWidth-document.documentElement.clientWidth;
  document.body.style.paddingRight=sb+'px';
  document.body.style.overflow='hidden';
}
function closeCart(){
  document.getElementById('cart-drop').classList.remove('open');
  document.getElementById('cart-panel').classList.remove('open');
  document.getElementById('nav-shell').classList.remove('nav-hidden');
  document.body.style.overflow='';
  document.body.style.paddingRight='';
}
function renderCart(){
  const body=document.getElementById('cart-body');
  const foot=document.getElementById('cart-foot');
  if(!cart.length){
    body.innerHTML='<div class="cart-empty">YOUR CART IS EMPTY</div>';
    foot.style.display='none';
    return;
  }
  body.innerHTML=cart.map((p,i)=>`
    <div class="cart-item">
      <img src="${wsrc(p.img)}"${mss(wsrc(p.img),'80px')} onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${p.img}'" alt="${p.name}">
      <div class="cart-item-info">
        <div class="cart-item-name">${p.name}</div>
        <div class="cart-item-mat">${p.material}${p.size?(' · Size '+p.size):''}</div>
        <div class="cart-item-bot">
          <span class="cart-item-price">${window.formatPrice?window.formatPrice(p.price*(p.qty||1)):'$'+(p.price*(p.qty||1))}</span>
          <div class="cart-qty">
            <button class="cart-qty-btn" onclick="changeQty(${i},-1)">−</button>
            <span class="cart-qty-num">${p.qty||1}</span>
            <button class="cart-qty-btn" onclick="changeQty(${i},1)"${cartCount(p.id)>=cartMax(p)?' disabled':''}>+</button>
            <button class="cart-item-rm" onclick="removeFromCart(${i})">✕</button>
          </div>
        </div>
      </div>
    </div>`).join('');
  document.getElementById('cart-total').textContent=promoSums().shown;
  renderPromo(foot);
  foot.style.display='block';
}
// ── PROMO ── same values as data/promo.json (checked by tests/promo.test.mjs); the server recounts.
const PROMO={code:'SUNWISH',ends:'2027-01-11T00:00:00+08:00',one:15,many:20,gift:true};
const PROMO_BAR_DELAY_MS=2500,PROMO_BAR_DONE_MS=6000;
const PROMO_DELAY_MS=9000,PROMO_RETRY_MS=2000,PROMO_REPEAT_MS=7*864e5,PROMO_IDR_STEP=10000;
function promoLive(){return Date.now()<Date.parse(PROMO.ends);}
function promoOn(){return promoLive()&&localStorage.getItem('amb_promo')===PROMO.code;}
let promoOpen=false;
// usd = what the server charges; shown/sub/off = the same sums in the page currency.
function promoSums(){
  const sub=cartUsd(),n=cart.reduce((s,x)=>s+(x.qty||1),0);
  const val=window.priceValue||Number,fmt=window.formatMoney||(v=>'$'+v);
  if(!n||!promoOn())return {n,pct:0,usd:sub,shown:fmt(val(sub))};
  const pct=n>1?PROMO.many:PROMO.one;
  const cut=(v,step)=>Math.floor(Math.round(v*(100-pct))/100/step)*step;
  const v=val(sub),t=cut(v,val(1)>1?PROMO_IDR_STEP:1);
  return {n,pct,usd:cut(sub,1),shown:fmt(t),sub:fmt(v),off:'−'+fmt(v-t),zero:fmt(0)};
}
function promoRows(s){
  return `<div class="pr-row"><span>Subtotal</span><span>${s.sub}</span></div>
    <div class="pr-row pr-off"><span>${s.n>1?'20% discount':'15% discount'}</span><span>${s.off}</span></div>`+
    (PROMO.gift?`<div class="pr-row pr-off"><span>Candle as a gift</span><span>${s.zero}</span></div><p class="pr-note">One candle per order, delivery in Bali, while stocks last.</p>`:'');
}
function renderPromo(foot){
  let el=document.getElementById('cart-promo');
  if(!promoLive()){if(el)el.remove();return;}
  if(!el){
    el=document.createElement('div');el.id='cart-promo';
    foot.insertBefore(el,foot.querySelector('.cart-total-row'));
  }
  const s=promoSums();
  if(s.pct){
    el.innerHTML=`<div class="pr-row pr-code"><span><span>Promo code</span> <b translate="no">${PROMO.code}</b></span><button type="button" class="pr-link" onclick="setPromo('')">Remove</button></div>`+promoRows(s)+
      (s.n===1?'<p class="pr-hint">Add one more piece and get 20% off everything</p>':'');
    return;
  }
  el.innerHTML=`<button type="button" class="pr-toggle" aria-expanded="${promoOpen}" aria-controls="pr-form"><span>Promo code</span><span aria-hidden="true">${promoOpen?'−':'+'}</span></button>
    <form id="pr-form" class="pr-form"${promoOpen?'':' hidden'}><input id="pr-input" aria-label="Promo code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20"><button type="submit">Apply</button></form>
    <p class="pr-err" role="alert" hidden>This code is not valid</p>`;
  el.querySelector('.pr-toggle').onclick=()=>{promoOpen=!promoOpen;renderPromo(foot);if(promoOpen)document.getElementById('pr-input').focus();};
  el.querySelector('form').onsubmit=e=>{e.preventDefault();if(!setPromo(document.getElementById('pr-input').value||'-'))el.querySelector('.pr-err').hidden=false;};
}
function setPromo(code){
  const ok=promoLive()&&code.trim().toUpperCase()===PROMO.code;
  if(code&&!ok)return false;
  if(ok)localStorage.setItem('amb_promo',PROMO.code);else localStorage.removeItem('amb_promo');
  promoOpen=false;
  if(document.getElementById('cart-foot'))renderCart();
  return ok;
}
function promoEsc(e){if(e.key==='Escape')closePromo();}
function closePromo(){
  const el=document.getElementById('promo-pop');
  if(el)el.remove();
  document.removeEventListener('keydown',promoEsc);
}
function showPromo(){
  localStorage.setItem('amb_promo_seen',Date.now());
  document.body.insertAdjacentHTML('beforeend',`<div id="promo-pop" role="dialog" aria-labelledby="pp-title">
    <div class="pp-card">
      <img class="pp-img" src="/images/promo/new-year-candle.webp" width="800" height="1000" alt="AMBERRA candle with orange, cinnamon and star anise">
      <div class="pp-txt">
        <h2 id="pp-title">New Year’s Gift</h2>
        <div class="pp-nums"><div><b>−15%</b><span>one piece</span></div><div><b>−20%</b><span>two or more pieces</span></div></div>
        <p class="pp-gift">and a candle as a gift</p>
        <button type="button" class="pp-btn" id="pp-use">Use code SUNWISH</button>
        <p class="pp-terms">Until January 10. Discounts do not combine. One candle per order, delivery in Bali, while stocks last.</p>
      </div>
      <button type="button" class="pp-x" aria-label="Close" onclick="closePromo()">✕</button>
    </div></div>`);
  const pop=document.getElementById('promo-pop'),use=document.getElementById('pp-use');
  pop.addEventListener('mousedown',e=>{if(e.target===pop)closePromo();});
  document.addEventListener('keydown',promoEsc);
  use.onclick=()=>{
    setPromo(PROMO.code);
    if(cart.length){closePromo();openCart();return;}
    pop.querySelector('.pp-gift').textContent='The code is applied. You will see the discount in your cart.';
    use.textContent='Choose a Piece';
    use.onclick=()=>{location.href=(document.documentElement.lang==='id'?'/id':'')+'/shop';};
  };
}
// Product pages: a thin bar at the bottom, so the offer never covers "Add to cart".
function showPromoBar(){
  document.body.insertAdjacentHTML('beforeend',`<div id="promo-bar" role="region" aria-label="New Year’s Gift">
    <p class="pb-title">New Year’s Gift</p>
    <div class="pb-text">
      <p class="pb-offer"><span><b>−15%</b><span>one piece</span></span><span><b>−20%</b><span>two or more pieces</span></span><span class="pb-gift">and a candle as a gift</span></p>
      <p class="pb-terms">Until January 10. Discounts do not combine. One candle per order, delivery in Bali, while stocks last.</p>
    </div>
    <button type="button" class="pb-btn">Use code SUNWISH</button>
    <button type="button" class="pb-x" aria-label="Close">✕</button></div>`);
  const bar=document.getElementById('promo-bar');
  bar.querySelector('.pb-x').onclick=()=>{localStorage.setItem('amb_promo_seen',Date.now());bar.remove();};
  bar.querySelector('.pb-btn').onclick=e=>{
    setPromo(PROMO.code);e.target.remove();bar.querySelector('.pb-terms').remove();
    const msg=bar.querySelector('.pb-offer');
    msg.setAttribute('role','status');
    msg.textContent='The code is applied. You will see the discount in your cart.';
    setTimeout(()=>bar.remove(),PROMO_BAR_DONE_MS);
  };
}
(function initPromo(){
  if(!promoLive())return;
  const product=/\/products\//.test(location.pathname);
  const u=new URL(location.href);
  if((u.searchParams.get('code')||'').toUpperCase()===PROMO.code){ // link from Instagram or a QR card
    setPromo(PROMO.code);u.searchParams.delete('code');history.replaceState(history.state,'',u);
  }
  if(/\/(account|thank-you|wholesale|privacy|terms|cookie)/.test(location.pathname))return;
  if(promoOn()||Date.now()-Number(localStorage.getItem('amb_promo_seen')||0)<PROMO_REPEAT_MS)return;
  // Wait for a free screen: cookie bar answered, no cart, form or menu open.
  const busy=()=>{
    const ck=document.getElementById('cookie-overlay');
    return document.hidden||(ck&&ck.getClientRects().length)||document.body.style.overflow==='hidden'
      ||document.querySelector('.open:is(#cart-panel,#wish-panel,#co-modal,#req-modal,#mob-nav-drawer,#quiz-modal,#size-guide,.chat-pop)');
  };
  setTimeout(function wait(){
    if(promoOn())return;
    if(busy()){setTimeout(wait,PROMO_RETRY_MS);return;}
    if(product)showPromoBar();else showPromo();
  },product?PROMO_BAR_DELAY_MS:PROMO_DELAY_MS);
})();
// ── CHECKOUT ───────────────────────────────────────────────────────────────
// Order request: email to the shop (/api/order). Prices and stock are checked on the server.
const CO_TIMEOUT_MS=20000;
const CO_ERR={
  invalid_cart:'Something is wrong with your cart. Please remove the piece and add it again.',
  invalid_customer:'Please check your name, email, WhatsApp number and address.',
  sold_out:'This piece has just been sold. Please remove it from your cart:',
  not_enough:'We do not have that many of this piece. Please reduce the quantity:',
  price_changed:'The price has been updated. Please check the new total and confirm again.',
  promo_invalid:'This promo code is no longer valid. Please check the new total and confirm again.',
  busy:'Too many attempts. Please try again in 10 minutes.',
  timeout:'The request timed out. Please try again.',
  other:'The order was not sent. Please try again or write to us on WhatsApp.'
};
function checkoutCart(){openCheckout();}
function buildCheckout(){
  const f=(id,label,type,ac)=>`<div class="fg"><label for="co-${id}">${label}</label><input type="${type}" id="co-${id}" autocomplete="${ac}" required></div>`;
  document.body.insertAdjacentHTML('beforeend',`<div id="co-modal" role="dialog" aria-modal="true" aria-labelledby="co-title">
    <form class="co-box" id="co-form" novalidate>
      <button class="req-close" type="button" aria-label="Close" onclick="closeCheckout()">✕</button>
      <h2 id="co-title">Your Order</h2>
      <div class="co-sum" id="co-sum"></div>
      <div class="co-total"><span>Total</span><strong id="co-total"></strong></div>
      ${f('name','Your Name','text','name')}
      ${f('phone','WhatsApp','tel','tel')}
      ${f('email','Email','email','email')}
      <div class="fg"><label for="co-address">Delivery Address</label><textarea id="co-address" autocomplete="street-address" required></textarea></div>
      <div class="fg"><label for="co-note">Note (optional)</label><input type="text" id="co-note"></div>
      <p class="co-hint">No payment now. We will contact you on WhatsApp to arrange payment and delivery.</p>
      <p class="co-err" id="co-err" role="alert" hidden><span id="co-err-t"></span> <b id="co-err-i"></b></p>
      <button class="cart-checkout" type="submit" id="co-send"></button>
    </form></div>`);
  document.getElementById('co-form').addEventListener('submit',e=>{e.preventDefault();submitCheckout();});
  // A corrected field clears the previous error.
  document.getElementById('co-form').addEventListener('input',()=>coError(''));
  document.getElementById('co-modal').addEventListener('mousedown',e=>{if(e.target.id==='co-modal')closeCheckout();});
}
function coSend(busy){
  const b=document.getElementById('co-send');
  b.disabled=!!busy;
  b.textContent=busy?'Sending…':'Send Order';
}
function coError(code,item){
  document.getElementById('co-err').hidden=!code;
  document.getElementById('co-err-t').textContent=code?(CO_ERR[code]||CO_ERR.other):'';
  document.getElementById('co-err-i').textContent=item||'';
}
function renderCheckout(){
  const sum=document.getElementById('co-sum');
  sum.replaceChildren(...cart.map(p=>{
    const d=document.createElement('div');
    d.textContent=p.name+(p.size?' · '+p.size:'')+((p.qty||1)>1?' × '+p.qty:'');
    return d;
  }));
  const s=promoSums();
  if(s.pct)sum.insertAdjacentHTML('beforeend','<div class="co-promo">'+promoRows(s)+'</div>');
  document.getElementById('co-total').textContent=s.shown;
}
// Signed-in buyer: saved details go into the fields that are still empty.
async function fillCheckout(){
  if(!localStorage.getItem('amb_acc'))return;
  try{
    const d=await accountApi('me');
    if(!d.signedIn){accountFlag(false);return;}
    if(d.owner)return;
    for(const [k,v] of Object.entries({...d.customer,email:d.email})){
      const el=document.getElementById('co-'+k);
      if(el&&!el.value)el.value=v||'';
    }
  }catch(e){} // the form works without it
}
function openCheckout(){
  if(!cart.length)return;
  if(!document.getElementById('co-modal')){buildCheckout();fillCheckout();}
  closeCart();
  coError('');coSend(false);renderCheckout();
  document.getElementById('co-modal').classList.add('open');
  document.getElementById('nav-shell').classList.add('nav-hidden');
  document.body.style.overflow='hidden';
}
function closeCheckout(){
  document.getElementById('co-modal').classList.remove('open');
  document.getElementById('nav-shell').classList.remove('nav-hidden');
  document.body.style.overflow='';
}
async function submitCheckout(){
  const v=id=>document.getElementById('co-'+id).value.trim();
  const customer={name:v('name'),phone:v('phone'),email:v('email'),address:v('address'),note:v('note')};
  const bad=['name','phone','email','address'].find(k=>!customer[k]||!document.getElementById('co-'+k).checkValidity())
    ||(customer.phone.replace(/\D/g,'').length<7?'phone':'');
  if(bad){coError('invalid_customer');document.getElementById('co-'+bad).focus();return;}
  coError('');coSend(true);
  const id=/^\/id(\/|$)/.test(location.pathname);
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),CO_TIMEOUT_MS);
  try{
    const r=await fetch('/api/order',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctl.signal,
      body:JSON.stringify({items:cart.map(p=>({id:p.id,qty:p.qty||1,size:p.size||''})),total:promoSums().usd,promo:promoOn()?PROMO.code:'',customer,lang:id?'id':'en'})});
    const d=await r.json().catch(()=>({}));
    if(r.ok&&d.orderId){
      localStorage.setItem('amb_order',d.orderId);
      gaNext('generate_lead',cart.map(p=>gaItem(p,p.qty)));
      location.href=(id?'/id':'')+'/thank-you?order='+encodeURIComponent(d.orderId);
      return;
    }
    if(d.error==='price_changed'&&Array.isArray(d.prices)){
      cart.forEach((p,i)=>{if(d.prices[i]>0)p.price=d.prices[i];});
      localStorage.setItem('amb_cart',JSON.stringify(cart));renderCheckout();
    }
    if(d.error==='promo_invalid'){setPromo('');renderCheckout();}
    coError(r.status===429?'busy':d.error||'other',d.item);
  }catch(e){coError(e.name==='AbortError'?'timeout':'other');}
  finally{clearTimeout(timer);}
  coSend(false);
}
// Wise: the button is hidden in the cart until the Wise business page accepts payments again.
window.cartWiseClick=function(){
  const amt=cartUsd(); // never parse the displayed total: /id/ shows rupiah
  const display=document.getElementById('wise-amount-display');
  if(display)display.textContent='$'+amt.toFixed(2);
  const openBtn=document.getElementById('wise-open-btn');
  if(openBtn)openBtn.href='https://wise.com/pay/business/amberra'+(amt?'?amount='+amt+'&currency=USD&description=AMBERRA+Jewelry+Order':'');
  const drop=document.getElementById('wise-modal-drop');
  if(drop)drop.style.display='flex';
};
window.closeWiseModal=function(){
  const drop=document.getElementById('wise-modal-drop');
  if(drop)drop.style.display='none';
};
window.copyWiseAmount=function(btn){
  const display=document.getElementById('wise-amount-display');
  const amt=(display?display.textContent:'').replace(/[^0-9.]/g,'');
  navigator.clipboard.writeText(amt).then(function(){
    btn.textContent='Copied ✓';
    setTimeout(function(){btn.textContent='Copy Amount';},2000);
  });
};
// ── WHOLESALE ──────────────────────────────────────────────────────────────
function openWholesale(){
  document.getElementById('ws-modal-wrap').classList.add('open');
  const sb=window.innerWidth-document.documentElement.clientWidth;
  document.body.style.paddingRight=sb+'px';
  document.body.style.overflow='hidden';
}
function closeWholesale(){
  document.getElementById('ws-modal-wrap').classList.remove('open');
  document.body.style.overflow='';
  document.body.style.paddingRight='';
}
// Sends a form to /api/contact; on failure restores the button and tells the visitor.
async function postContact(payload,btn,label){
  try{
    const r=await fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(r.ok)return true;
    const d=await r.json().catch(()=>({}));
    alert(r.status===429?'Too many requests. Please try again in a few minutes.':(d.error==='name and valid email are required'?'Please check your email address.':'Sending failed. Please try again or write to amberrajewelry@gmail.com.'));
  }catch(e){alert('Network error. Please try again or write to amberrajewelry@gmail.com.');}
  if(btn){btn.disabled=false;btn.textContent=label;}
  return false;
}
async function submitWholesale(){
  const name=document.getElementById('ws-fname').value.trim();
  const email=document.getElementById('ws-email').value.trim();
  const company=document.getElementById('ws-company').value.trim();
  const country=document.getElementById('ws-country').value;
  const partnerType=document.getElementById('ws-type').value;
  const volume=(document.getElementById('ws-volume')||{}).value||'';
  const message=(document.getElementById('ws-msg')||{}).value||'';
  if(!name||!email||!company||!country||!partnerType){
    alert('Please fill in all required fields.');return;
  }
  const btn=document.querySelector('#ws-form-wrap .btn-s');
  const label=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent='Sending…';}
  if(!await postContact({type:'wholesale',name,email,company,country,partnerType,volume,message},btn,label))return;
  document.getElementById('ws-form-wrap').style.display='none';
  document.getElementById('ws-thanks').style.display='block';
}

// ── REQUEST MODAL ──────────────────────────────────────────────────────────
function openReq(piece){
  document.getElementById('f-piece').value=piece||'';
  document.getElementById('req-form').style.display='block';
  document.getElementById('req-ok').style.display='none';
  document.getElementById('req-modal').classList.add('open');
  const sb=window.innerWidth-document.documentElement.clientWidth;
  document.body.style.paddingRight=sb+'px';
  document.body.style.overflow='hidden';
  document.getElementById('nav-shell').classList.add('nav-hidden');
}
function closeReq(){
  document.getElementById('req-modal').classList.remove('open');
  document.getElementById('nav-shell').classList.remove('nav-hidden');
  document.body.style.overflow='';
  document.body.style.paddingRight='';
}
async function submitReq(){
  const piece=document.getElementById('f-piece').value.trim();
  const name=document.getElementById('f-name').value.trim();
  const email=document.getElementById('f-email').value.trim();
  const phone=document.getElementById('f-phone').value.trim();
  const message=document.getElementById('f-msg').value.trim();
  if(!name||!email){alert('Please fill in your name and email.');return}
  const btn=document.querySelector('#req-form .btn-s');
  const label=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent='Sending…';}
  if(!await postContact({type:'request',piece,name,email,phone,message},btn,label))return;
  document.getElementById('req-form').style.display='none';
  document.getElementById('req-ok').style.display='block';
  setTimeout(closeReq,4000);
}

// ── SERVICES MODAL ─────────────────────────────────────────────────────────
function openSrv(){
  const sb=window.innerWidth-document.documentElement.clientWidth;
  document.body.style.paddingRight=sb+'px';
  document.body.style.overflow='hidden';
  document.getElementById('nav-shell').classList.add('nav-hidden');
  const modal=document.getElementById('srv-modal');
  modal.querySelectorAll('.srv-card').forEach(c=>{c.style.animation='none';c.offsetHeight;c.style.animation='';});
  modal.classList.add('open');
}
function closeSrv(){
  document.getElementById('srv-modal').classList.remove('open');
  document.getElementById('nav-shell').classList.remove('nav-hidden');
  document.body.style.overflow='';
  document.body.style.paddingRight='';
  const sg=document.getElementById('size-guide');
  if(sg) sg.classList.remove('open');
}
// Esc: service details → back to the list, list → close
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!document.getElementById('srv-modal')?.classList.contains('open')) return;
  if(document.getElementById('size-guide')?.classList.contains('open')) closeSizeGuide(); else closeSrv();
});
// ── SERVICE DETAIL PANEL ─────────────────────────────────────────────────────
const SVC={
consultation:{title:'Book an Appointment',body:`
<div class="sg-section">
<div class="sg-section-title">Your Personal Jewelry Appointment</div>
<p class="sg-intro">Every great piece of jewelry begins with a conversation. Our specialists in Bali are available for private one-on-one consultations by WhatsApp or video call.</p>
<div class="sg-method">
<div class="sg-method-step"><span class="sg-method-num">01</span><div class="sg-method-text"><b>Choose Your Format</b>WhatsApp consultation (instant) · Video call via Zoom or FaceTime. To see pieces in person, visit our partner boutique, Awakened Dreamers in Canggu, Bali, open daily 10:00–20:00. All consultations are complimentary and carry no obligation.</div></div>
<div class="sg-method-step"><span class="sg-method-num">02</span><div class="sg-method-text"><b>What to Expect</b>Share your occasion, style references, and budget. Our specialist will guide you through the collection, recommend pieces that suit your proportions and skin tone, and explain the story behind each amber stone.</div></div>
<div class="sg-method-step"><span class="sg-method-num">03</span><div class="sg-method-text"><b>After Your Consultation</b>We will send you a curated selection with high-resolution images and pricing. Reserved pieces are held for 48 hours. Full bespoke proposals are available within 5–7 business days.</div></div>
<div class="sg-method-step"><span class="sg-method-num">04</span><div class="sg-method-text"><b>Book Now</b>Contact us on WhatsApp at +62 878 5386 7120 or email <a href="mailto:amberrajewelry@gmail.com" style="color:var(--amber-ink)">amberrajewelry@gmail.com</a>. We respond within 4 hours during Bali business hours (08:00–20:00 WITA).</div></div>
</div>
<div class="sg-warranty-box" style="margin-top:32px">
<div class="sg-warranty-seal" style="background:var(--cream);border:1px solid var(--mist)"><svg viewBox="0 0 24 24" stroke="var(--amber)" fill="none" stroke-width="1.2"><path d="M20 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V6a2 2 0 00-2-2z"/><path d="M16 2v4M8 2v4M2 10h20"/></svg></div>
<div class="sg-warranty-body"><h4>COMPLIMENTARY SERVICE</h4><p>All consultations at AMBERRA are free of charge, regardless of format. Our philosophy is that exceptional service begins before the purchase — and continues long after.</p></div>
</div>
</div>`},

giftwrap:{title:'Gift Wrapping',body:`
<div class="sg-section">
<div class="sg-section-title">The Art of the Gift</div>
<p class="sg-intro">Every AMBERRA piece is presented in our signature packaging — illuminated in Bali using materials that honor the natural world from which amber itself comes.</p>
<div class="sg-method">
<div class="sg-method-step"><span class="sg-method-num">01</span><div class="sg-method-text"><b>Signature AMBERRA Box</b>Matte black rigid box with gold foil stamping. Interior lined with cream-colored velvet. Each box is sealed with our amber-toned wax stamp — a ritual in itself.</div></div>
<div class="sg-method-step"><span class="sg-method-num">02</span><div class="sg-method-text"><b>Luxury Ribbon & Tissue</b>Hand-tied satin ribbon in ivory or deep charcoal. Acid-free tissue paper with the AMBERRA emblem. All packaging is recyclable and plastic-free.</div></div>
<div class="sg-method-step"><span class="sg-method-num">03</span><div class="sg-method-text"><b>Personalised Message Card</b>Include a handwritten message on our cream-laid card stock — engraved with the AMBERRA monogram. Available in English, Russian, Arabic, Indonesian, and French. No extra charge.</div></div>
<div class="sg-method-step"><span class="sg-method-num">04</span><div class="sg-method-text"><b>Bali Gift Set Upgrade</b>Add a hand-painted batik pouch, artisan incense from Bali, and a small raw amber specimen for $28. A gift that carries the spirit of Bali.</div></div>
</div>
<p class="sg-note">Gift wrapping is complimentary on all orders. Upgrade options available at checkout. For corporate gifting (10+ pieces), contact our team directly for bespoke solutions.</p>
</div>`},

size:{title:'Size Guide',body:`
<div class="sg-section">
<div class="sg-section-title">Ring Size Guide</div>
<p class="sg-intro">Our rings are crafted by hand to international sizing standards. If you are between sizes, we recommend sizing up. For wide-band rings, consider one half-size larger.</p>
<div class="sg-method">
<div class="sg-method-step"><span class="sg-method-num">01</span><div class="sg-method-text"><b>String Method</b>Wrap a strip of paper or thin string around the base of your finger. Mark where it overlaps and measure the length in millimetres. Use the table below to find your size.</div></div>
<div class="sg-method-step"><span class="sg-method-num">02</span><div class="sg-method-text"><b>Existing Ring Method</b>Place a ring you already wear flat on a ruler. Measure the inner diameter in millimetres (across the widest inner point). Match to the diameter column below.</div></div>
</div>
<table class="sg-table">
<thead><tr><th>Inner Ø mm</th><th>Circumference mm</th><th>US / CA</th><th>EU / RU</th><th>UK</th><th>FR / IT</th><th>JP</th></tr></thead>
<tbody>
<tr><td>14.1</td><td>44.2</td><td>3</td><td>44</td><td>F</td><td>44</td><td>4</td></tr>
<tr><td>14.9</td><td>46.8</td><td>4</td><td>47</td><td>H</td><td>47</td><td>7</td></tr>
<tr><td>15.3</td><td>48.0</td><td>4½</td><td>48</td><td>I½</td><td>48</td><td>8</td></tr>
<tr><td>15.7</td><td>49.3</td><td>5</td><td>49</td><td>J½</td><td>49</td><td>9</td></tr>
<tr><td>16.1</td><td>50.6</td><td>5½</td><td>51</td><td>K½</td><td>51</td><td>10</td></tr>
<tr class="sg-highlight"><td>16.5</td><td>51.9</td><td>6</td><td>52</td><td>L½</td><td>52</td><td>12</td></tr>
<tr class="sg-highlight"><td>16.9</td><td>53.2</td><td>6½</td><td>53</td><td>M½</td><td>53</td><td>13</td></tr>
<tr class="sg-highlight"><td>17.3</td><td>54.4</td><td>7</td><td>55</td><td>N½</td><td>55</td><td>14</td></tr>
<tr class="sg-highlight"><td>17.7</td><td>55.7</td><td>7½</td><td>56</td><td>O</td><td>56</td><td>15</td></tr>
<tr class="sg-highlight"><td>18.1</td><td>57.0</td><td>8</td><td>57</td><td>P½</td><td>57</td><td>16</td></tr>
<tr><td>18.5</td><td>58.3</td><td>8½</td><td>59</td><td>Q</td><td>59</td><td>17</td></tr>
<tr><td>19.0</td><td>59.5</td><td>9</td><td>60</td><td>R½</td><td>60</td><td>18</td></tr>
<tr><td>19.4</td><td>61.0</td><td>9½</td><td>61</td><td>S</td><td>61</td><td>20</td></tr>
<tr><td>19.8</td><td>62.1</td><td>10</td><td>62</td><td>T½</td><td>62</td><td>22</td></tr>
</tbody></table>
<p class="sg-note">Highlighted rows (US 6–8) are our most requested sizes and are available from stock. Other sizes are made to order — allow 7–10 extra days. Measure in the evening when fingers are slightly larger. Knuckles larger than the finger base? Size up.</p>
</div>
<div class="sg-section">
<div class="sg-section-title">Bracelet Size Guide</div>
<p class="sg-intro">Measure your wrist with a soft tape measure or a strip of paper, keeping it snug but not tight. Add the preferred ease (loose or close fit) to find your bracelet length.</p>
<table class="sg-table">
<thead><tr><th>Size</th><th>Wrist Circumference</th><th>Bracelet Length</th><th>Fit Style</th><th>Best For</th></tr></thead>
<tbody>
<tr><td>XS</td><td>13–14 cm</td><td>15 cm</td><td>Snug · close to skin</td><td>Delicate chain styles</td></tr>
<tr><td>S</td><td>14–15 cm</td><td>16 cm</td><td>Fitted · slight movement</td><td>Beaded &amp; link bracelets</td></tr>
<tr class="sg-highlight"><td>M</td><td>15–16.5 cm</td><td>17 cm</td><td>Classic · relaxed drape</td><td>All bracelet styles</td></tr>
<tr class="sg-highlight"><td>M/L</td><td>16–17 cm</td><td>18 cm</td><td>Comfortable · natural hang</td><td>Chunky &amp; statement</td></tr>
<tr><td>L</td><td>17–18 cm</td><td>19 cm</td><td>Relaxed · generous</td><td>Layering looks</td></tr>
<tr><td>XL</td><td>18+ cm</td><td>20 cm</td><td>Loose · stacked</td><td>Multiple bangles</td></tr>
</tbody></table>
<p class="sg-note">Most AMBERRA bracelets come with a 3-link extender (adds up to 1.5 cm). If your wrist measurement falls between two sizes, choose the larger. Custom lengths are available at no extra charge — contact us on WhatsApp.</p>
</div>
<div class="sg-section">
<div class="sg-section-title">Necklace &amp; Chain Length Guide</div>
<p class="sg-intro">Chain length determines where a pendant falls on the body. Below are the standard positions used by all major jewelry houses, including where our pieces naturally sit.</p>
<table class="sg-table">
<thead><tr><th>Length</th><th>Style Name</th><th>Sits At</th><th>Best Worn With</th></tr></thead>
<tbody>
<tr><td>35–38 cm</td><td>Choker</td><td>Base of neck</td><td>Open necklines, strapless, evening</td></tr>
<tr class="sg-highlight"><td>40–42 cm</td><td>Collarbone</td><td>Collarbone</td><td>V-necks, everyday wear — our default length</td></tr>
<tr class="sg-highlight"><td>45 cm</td><td>Princess</td><td>Just below collarbone</td><td>Crew necks, casual &amp; professional</td></tr>
<tr><td>50 cm</td><td>Matinée</td><td>Upper chest</td><td>High necks, layering over blouse</td></tr>
<tr><td>55–60 cm</td><td>Opera</td><td>Bust line</td><td>Long pendants, evening gowns, layering</td></tr>
<tr><td>70+ cm</td><td>Rope / Lariat</td><td>Below bust</td><td>Can be doubled or knotted</td></tr>
</tbody></table>
<p class="sg-note">All AMBERRA pendant chains are 45 cm as standard. Alternative lengths (40 cm, 50 cm, 60 cm) are available. Chain thickness: 1.2 mm fine chain · 1.8 mm standard · 2.4 mm statement. Specify at checkout or via WhatsApp.</p>
</div>
<div class="sg-section">
<div class="sg-section-title">Earring Guide</div>
<p class="sg-intro">Our earrings are designed to complement different face shapes and ear types. All posts are standard 0.8 mm diameter and fit universal ear piercing gauges.</p>
<div class="sg-care-grid">
<div class="sg-care-item"><span class="sg-care-icon">◎</span><span class="sg-care-title">Stud Earrings</span><p class="sg-care-text">Diameter: 6–14 mm. Post length: 10 mm. Butterfly closure. Suitable for first and second piercings. Our amber studs range from 8 mm (everyday) to 12 mm (statement).</p></div>
<div class="sg-care-item"><span class="sg-care-icon">◡</span><span class="sg-care-title">Drop &amp; Dangle</span><p class="sg-care-text">Total length from lobe: 2–5 cm. Hook wire gauge: 0.7 mm. All hooks are nickel-free 925 silver. Lever-back option available on request for added security.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">○</span><span class="sg-care-title">Hoop Earrings</span><p class="sg-care-text">Inner diameter: 15–40 mm. Wire thickness: 1 mm. Hinged closure for easy wear. Our amber hoop collection uses 20 mm (small), 30 mm (medium), and 40 mm (large) inner diameter.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">✦</span><span class="sg-care-title">Clip-On Option</span><p class="sg-care-text">Available on select styles for non-pierced ears. Adjustable tension clip with silicone comfort pad. Suitable for 2–3 hours of continuous wear. Add to any order note or contact us.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">◈</span><span class="sg-care-title">Face Shape Guide</span><p class="sg-care-text">Round face → long drops and angular shapes. Oval face → any style. Square face → soft curves and hoops. Heart face → wider at the bottom (teardrops). Oblong face → short drops and studs.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">◇</span><span class="sg-care-title">Hypoallergenic</span><p class="sg-care-text">All AMBERRA earring posts and wires are 925 sterling silver — hypoallergenic and nickel-free. Gold vermeil options (18k gold over silver) are available across the collection.</p></div>
</div>
</div>`},

care:{title:'Care & Warranty',body:`
<div class="sg-section">
<div class="sg-section-title">Caring for Your Amber</div>
<p class="sg-intro">Baltic amber is an organic gemstone formed over 40 million years. It is warm, light, and alive — and with the right attention, it will remain luminous for generations.</p>
<div class="sg-care-grid">
<div class="sg-care-item"><span class="sg-care-icon">✦</span><span class="sg-care-title">Daily Wear</span><p class="sg-care-text">Remove before swimming, bathing, exercising, or using cleaning products. Apply perfume, hairspray, and lotions before putting on your jewelry — not after. Amber absorbs chemicals.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">◌</span><span class="sg-care-title">Cleaning</span><p class="sg-care-text">Wipe gently with a soft, slightly damp cloth. Dry immediately with a dry cloth. For deeper cleaning: lukewarm water + a drop of pH-neutral soap, then rinse and dry thoroughly. No ultrasonic cleaners. No steam.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">◇</span><span class="sg-care-title">Storage</span><p class="sg-care-text">Store in the provided velvet-lined AMBERRA pouch or box. Keep away from direct sunlight, heat sources, and humidity. Store pieces separately to prevent scratching. Amber's Mohs hardness is 2–2.5 — it scratches easily.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">○</span><span class="sg-care-title">Sterling Silver</span><p class="sg-care-text">Silver naturally oxidises — this is not a defect but a characteristic. Polish gently with a silver polishing cloth (never paper tissue). Avoid chlorine, bleach, rubber bands, and latex gloves, which accelerate tarnish.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">◈</span><span class="sg-care-title">Gold Vermeil</span><p class="sg-care-text">18k gold plated over 925 sterling silver (2.5 microns minimum). Wipe with a dry, soft cloth after each wear. Avoid prolonged water exposure. Do not use abrasive polishes. Gold vermeil will gradually reveal the silver base with heavy daily wear — this is natural.</p></div>
<div class="sg-care-item"><span class="sg-care-icon">✧</span><span class="sg-care-title">Restoring Amber</span><p class="sg-care-text">If your amber has lost its lustre, apply one small drop of food-grade olive oil to a soft cloth and buff gently in circular motions. Wipe off any excess. Never use acetone, alcohol, or commercial jewelry dips on amber — they will permanently cloud the surface.</p></div>
</div>
</div>
<div class="sg-section">
<div class="sg-section-title">1-Year Limited Warranty</div>
<div class="sg-warranty-box">
<div class="sg-warranty-seal"><svg viewBox="0 0 24 24"><path d="M12 2l2.4 4.8L20 8l-4 4 .9 5.5L12 15l-4.9 2.5L8 12 4 8l5.6-1.2L12 2z" stroke="#fff" stroke-width="1.2" fill="none"/></svg></div>
<div class="sg-warranty-body">
<h4>AMBERRA LIMITED WARRANTY — 12 MONTHS</h4>
<p>Every AMBERRA piece is covered by a <strong>12-month limited warranty</strong> from the date of purchase. We stand behind the integrity of every amber stone and the skill of every craftsman we work with.</p>
<p><strong>Covered under warranty:</strong></p>
<ul>
<li>Manufacturing defects in clasps, settings, and closures</li>
<li>Stone loss caused by a defective setting (not by impact, force, or misuse)</li>
<li>Premature and abnormal discoloration of sterling silver components</li>
<li>Separation of gold vermeil in less than 6 months of normal use</li>
<li>One complimentary professional inspection and clean within the warranty period</li>
</ul>
<p><strong>Not covered:</strong> normal wear and ageing, scratches, dents, accidental damage, loss or theft, chemical damage, or modifications made by third parties.</p>
<p>To make a claim: email <a href="mailto:amberrajewelry@gmail.com" style="color:var(--amber-ink)">amberrajewelry@gmail.com</a> with your order number and clear photographs of the item and defect. We will respond within 48 hours with a resolution — repair, replacement, or credit.</p>
</div>
</div>
</div>`},

custom:{title:'Custom Orders',body:`
<div class="sg-section">
<div class="sg-section-title">Your Bespoke Piece</div>
<p class="sg-intro">Every amber stone is unique — no two are alike. We accept fully bespoke commissions: from a ring made to your exact size and stone preference, to a multi-piece set designed for a special occasion.</p>
<div class="sg-method">
<div class="sg-method-step"><span class="sg-method-num">01</span><div class="sg-method-text"><b>Initial Consultation</b>Share your vision via WhatsApp or email. Reference images, stone colors, finish preferences (925 silver, 18k gold or rose gold plating, rhodium), occasion, and budget. No brief is too simple or too ambitious.</div></div>
<div class="sg-method-step"><span class="sg-method-num">02</span><div class="sg-method-text"><b>Stone Selection</b>We will present 3–5 amber specimens matching your specifications — photographed on white and on skin. You select the stone you feel drawn to. This is your piece, beginning with your choice.</div></div>
<div class="sg-method-step"><span class="sg-method-num">03</span><div class="sg-method-text"><b>Design Proposal</b>Our artisan prepares a hand-drawn sketch and, for complex pieces, a 3D render. You review and approve before any metal is touched. One round of revisions is included at no extra cost.</div></div>
<div class="sg-method-step"><span class="sg-method-num">04</span><div class="sg-method-text"><b>The Craft</b>Your piece is made by hand in our atelier. Standard completion: 2–3 weeks. Complex or engraved pieces: 4–5 weeks. You will receive progress photographs at each stage.</div></div>
<div class="sg-method-step"><span class="sg-method-num">05</span><div class="sg-method-text"><b>Delivery &amp; Ceremony</b>Shipped in our signature box with a personalised certificate of authenticity. Each custom piece is individually crafted by hand by our artisans before it leaves the atelier.</div></div>
</div>
<div class="sg-warranty-box" style="margin-top:32px">
<div class="sg-warranty-seal" style="background:var(--cream);border:1px solid var(--mist)"><svg viewBox="0 0 24 24" stroke="var(--amber)" fill="none" stroke-width="1.2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg></div>
<div class="sg-warranty-body"><h4>PRICING &amp; TIMELINE</h4><p>Custom pieces start from $180 (simple stone reset) to $2,400+ (full bespoke design). A 50% deposit is required to begin. The balance is due on approval of the finished piece photograph, before shipping.</p><p>Engraving (Latin script, Arabic, Balinese script) is available on most metal surfaces for $25–$45 depending on complexity.</p></div>
</div>
</div>`},

tryon:{title:'Virtual Try On',body:`
<div class="sg-section">
<div class="sg-section-title">Try Before You Buy</div>
<p class="sg-intro">Our Virtual Try On feature lets you see any AMBERRA piece on your own photo — before you commit. Powered by our augmented reality overlay system, available directly in the browser.</p>
<div class="sg-method">
<div class="sg-method-step"><span class="sg-method-num">01</span><div class="sg-method-text"><b>Upload Your Photo</b>Go to the Try On section on our Shop page. Upload a clear front-facing photo (good lighting, neutral background works best). Your photo is processed locally — it is never stored on our servers.</div></div>
<div class="sg-method-step"><span class="sg-method-num">02</span><div class="sg-method-text"><b>Select a Piece</b>Browse rings, earrings, pendants, and bracelets. Tap any piece to overlay it on your photo. The system automatically positions earrings at the ear, rings on the finger, and pendants at the collarbone.</div></div>
<div class="sg-method-step"><span class="sg-method-num">03</span><div class="sg-method-text"><b>Adjust &amp; Compare</b>Drag to reposition. Use pinch-to-zoom to scale. Compare up to three pieces side by side. Save your look as an image to share with friends or revisit later.</div></div>
<div class="sg-method-step"><span class="sg-method-num">04</span><div class="sg-method-text"><b>Order with Confidence</b>Once you have found your piece, add it directly to your cart from the Try On view. Not sure? Save it to your Wishlist or send us the image on WhatsApp for a personal stylist opinion.</div></div>
</div>
<p class="sg-note">Best results on desktop or tablet. Works on all modern browsers without installation. For the most accurate color rendering, use natural daylight when taking your source photo. Camera live mode coming soon.</p>
</div>`},

blessing:{title:'Illuminated in Bali',body:`
<div class="sg-section">
<div class="sg-section-title">Illuminated in Bali, Handcrafted by Our Artisans</div>
<p class="sg-intro">AMBERRA was founded in Bali, and every design begins here — shaped by the island's centuries-old silversmithing tradition. Each piece is then made by hand, one at a time, from 925 sterling silver and genuine Baltic amber.</p>
<div class="sg-method">
<div class="sg-method-step"><span class="sg-method-num">01</span><div class="sg-method-text"><b>Illuminated in Bali</b>Our designs are illuminated in Bali and drawn from the island's living tradition of silver craft. Balinese silverwork — with its fine granulation and organic motifs — inspires the character of every AMBERRA piece.</div></div>
<div class="sg-method-step"><span class="sg-method-num">02</span><div class="sg-method-text"><b>Handcrafted, One at a Time</b>Each piece is made by hand by our artisans in 925 sterling silver, set with genuine Baltic amber. No two stones are identical — every piece carries its own unique amber grain.</div></div>
<div class="sg-method-step"><span class="sg-method-num">03</span><div class="sg-method-text"><b>Finished &amp; Inspected by Hand</b>Every piece is polished, finished, and quality-checked by hand before it leaves us — the settings, the stone, and the silver reviewed individually to meet our standard.</div></div>
<div class="sg-method-step"><span class="sg-method-num">04</span><div class="sg-method-text"><b>Certificate of Authenticity</b>Your piece arrives with a Certificate of Authenticity recording its composition — 925 sterling silver and genuine Baltic amber — and the individual character of your stone.</div></div>
</div>
<div class="sg-warranty-box" style="margin-top:32px">
<div class="sg-warranty-seal" style="background:var(--cream);border:1px solid var(--mist)"><svg viewBox="0 0 24 24" stroke="var(--amber)" fill="none" stroke-width="1.2"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/></svg></div>
<div class="sg-warranty-body"><h4>INCLUDED WITH EVERY ORDER</h4><p>Handcraft is part of what AMBERRA is. Every piece — from a $45 stud to a $2,400 bespoke commission — is made and finished by hand with the same care, from 925 sterling silver and genuine Baltic amber.</p></div>
</div>
</div>`},

certificate:{title:'Certificate of Authenticity',body:`
<div class="sg-section">
<div class="sg-section-title">Your Guarantee of Origin &amp; Authenticity</div>
<p class="sg-intro">Every AMBERRA piece is accompanied by a Certificate of Authenticity — a document that records the origin, composition, and individual character of your amber stone and its setting.</p>
<div class="sg-method">
<div class="sg-method-step"><span class="sg-method-num">01</span><div class="sg-method-text"><b>What Is Certified</b>Baltic amber origin (Baltic region) · Succinic acid content (2–8%) confirming genuine resinite amber · Metal purity (925 sterling silver or 18k gold vermeil) · Stone color classification and inclusion description.</div></div>
<div class="sg-method-step"><span class="sg-method-num">02</span><div class="sg-method-text"><b>The Physical Certificate</b>Printed on heavyweight 300gsm cream cotton paper. Bears the AMBERRA embossed seal, the artisan's signature, the date of completion, and a unique piece reference number. Presented in a protective archival sleeve.</div></div>
<div class="sg-method-step"><span class="sg-method-num">03</span><div class="sg-method-text"><b>Digital Verification</b>Each certificate includes a QR code linking to your piece's unique digital record — including high-resolution photography, stone provenance documentation, and the completion date. Permanently hosted and accessible at any time.</div></div>
<div class="sg-method-step"><span class="sg-method-num">04</span><div class="sg-method-text"><b>Resale &amp; Inheritance Value</b>AMBERRA certificates are transferable. Should your piece be gifted, inherited, or resold, the certificate travels with it. A re-authentication service is available for $35, updating the certificate with a new owner name and date.</div></div>
</div>
<div class="sg-warranty-box" style="margin-top:32px">
<div class="sg-warranty-seal"><svg viewBox="0 0 24 24"><path d="M12 2l2.4 4.8L20 8l-4 4 .9 5.5L12 15l-4.9 2.5L8 12 4 8l5.6-1.2L12 2z" stroke="#fff" stroke-width="1.2" fill="none"/></svg></div>
<div class="sg-warranty-body"><h4>HOW TO IDENTIFY AUTHENTIC AMBERRA</h4><ul><li>Certificate reference number matches the QR code in the digital record</li><li>The amber passes the saltwater float test (genuine amber floats in saturated saltwater)</li><li>Under UV light, natural Baltic amber fluoresces blue-white or blue-green</li><li>Each piece has a unique amber grain — no two are identical. If yours looks mass-produced, contact us.</li></ul><p>Concerned about authenticity? Email us a photograph of your piece and certificate at <a href="mailto:amberrajewelry@gmail.com" style="color:var(--amber-ink)">amberrajewelry@gmail.com</a>. Verification is always free.</p></div>
</div>
</div>`}
};

function openService(slug){
  const data=SVC[slug];
  if(!data)return;
  const sg=document.getElementById('size-guide');
  if(!sg)return;
  const titleEl=sg.querySelector('.sg-head-title');
  const bodyEl=sg.querySelector('.sg-body');
  if(titleEl)titleEl.textContent=data.title;
  if(bodyEl)bodyEl.innerHTML=data.body;
  sg.classList.add('open');
  sg.scrollTop=0;
}
function openSizeGuide(){openService('size');}
function closeSizeGuide(){
  const sg=document.getElementById('size-guide');
  if(sg) sg.classList.remove('open');
}

// ── SMOOTH SCROLL ──────────────────────────────────────────────────────────
function s(id){const el=document.getElementById(id);if(el)el.scrollIntoView({behavior:'smooth'})}

// ── REVEAL ────────────────────────────────────────────────────────────────
function initReveal(){
  const vph=window.innerHeight;
  const obs=new IntersectionObserver(es=>es.forEach(e=>{
    if(!e.isIntersecting)return;
    const el=e.target;
    el.classList.remove('pre');
    el.classList.add('on','vis');
    obs.unobserve(el);
  }),{threshold:0,rootMargin:'0px 0px -40px 0px'});
  const revealSel='.reveal,.rv,.rv-line,.prod-grid>.pc,.cat-grid>.pc,[data-grid]>.pc';
  // read all rects first, then write classes: interleaving forced a reflow per element
  const els=[...document.querySelectorAll(revealSel)];
  const rects=els.map(el=>el.getBoundingClientRect());
  els.forEach((el,i)=>{
    const r=rects[i];
    if(r.bottom<0||r.top>vph-40){
      if(el.classList.contains('reveal')||el.classList.contains('pc'))el.classList.add('pre');
    }else{
      el.classList.add('on','vis');
      return;
    }
    obs.observe(el);
  });
  // auto-stagger: children of [data-stagger] get sequential delays
  document.querySelectorAll('[data-stagger]').forEach(wrap=>{
    const kids=[...wrap.children].filter(c=>c.classList.contains('rv'));
    kids.forEach((c,i)=>{c.style.transitionDelay=(i*0.1)+'s'});
  });
  // ponytail: stagger catalog cards via --i (CSS transition-delay calc), no per-card HTML wiring
  document.querySelectorAll('.prod-grid,.cat-grid,[data-grid]').forEach(g=>{
    [...g.children].filter(c=>c.classList.contains('pc')).forEach((c,i)=>{
      if(!c.style.getPropertyValue('--i'))c.style.setProperty('--i', i % 8);
    });
  });
}

// ── NAV SCROLL ────────────────────────────────────────────────────────────
const HAS_HERO=!!document.getElementById('hero');
const nav=document.getElementById('nav-shell');
// Light sections: journal slides have white/light bg images
const LIGHT_SECTIONS=['journal'];
function updateNavColor(){
  if(!nav)return;
  const srvModal=document.getElementById('srv-modal');
  if(srvModal&&srvModal.classList.contains('open')){
    nav.classList.add('nav-over-light');return;
  }
  // While nav is over hero (dark media) — force white text
  if(HAS_HERO&&!nav.classList.contains('solid')){
    nav.classList.remove('nav-over-light');return;
  }
  const navBottom=nav.getBoundingClientRect().bottom;
  let el=document.elementFromPoint(innerWidth/2,navBottom+4);
  // Walk up DOM to find first element with a real background color
  let isLight=false;
  let cur=el;
  while(cur&&cur!==document.documentElement){
    const bg=getComputedStyle(cur).backgroundColor;
    if(bg&&bg!=='rgba(0, 0, 0, 0)'&&bg!=='transparent'){
      const m=bg.match(/\d+/g);
      if(m){const r=+m[0],g=+m[1],b=+m[2];isLight=(r*299+g*587+b*114)/1000>160;}
      break;
    }
    cur=cur.parentElement;
  }
  nav.classList.toggle('nav-over-light',isLight);
}
function updateNavSolid(){
  if(!HAS_HERO){nav&&nav.classList.add('solid');return;}
  nav&&nav.classList.toggle('solid',scrollY>80);
}
// first colour check after the first paint: reading layout here forced a full reflow inside app.js
updateNavSolid();requestAnimationFrame(()=>setTimeout(updateNavColor,0));
window.addEventListener('scroll',()=>{
  nav&&nav.classList.toggle('sc',scrollY>60);
  updateNavSolid();updateNavColor();
  document.querySelectorAll('.nl').forEach(n=>n.classList.remove('act'));
  closeLang();
},{passive:true});


// ── CANVAS PARTICLES ──────────────────────────────────────────────────────
(function(){try{
  const canvas=document.getElementById('particles-canvas');
  if(!canvas)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  let W,H,parts=[];
  function resize(){W=canvas.width=window.innerWidth;H=canvas.height=window.innerHeight}
  resize();window.addEventListener('resize',resize);
  const COLORS=['rgba(201,168,50,','rgba(212,184,74,','rgba(184,148,30,'];
  function Particle(){this.reset(true)}
  Particle.prototype.reset=function(init){
    this.x=Math.random()*W;
    this.y=init?Math.random()*H:Math.random()*H+H;
    this.r=Math.random()*2+.5;
    this.speed=Math.random()*.4+.15;
    this.vx=(Math.random()-.5)*.3;
    this.alpha=Math.random()*.5+.1;
    this.color=COLORS[Math.floor(Math.random()*COLORS.length)];
    this.wobble=Math.random()*Math.PI*2;
    this.wobbleSpeed=Math.random()*.015+.005;
  };
  for(let i=0;i<35;i++)parts.push(new Particle());
  let rafId=null;
  function animate(){
    ctx.clearRect(0,0,W,H);
    parts.forEach(p=>{
      p.y-=p.speed;p.wobble+=p.wobbleSpeed;p.x+=Math.sin(p.wobble)*.4+p.vx;
      if(p.y<-10)p.reset(false);
      ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
      ctx.fillStyle=p.color+p.alpha+')';ctx.fill();
    });
    rafId=requestAnimationFrame(animate);
  }
  animate();
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(rafId){cancelAnimationFrame(rafId);rafId=null;}}
    else{if(!rafId)animate();}
  });
}catch(e){console.warn('particles error',e)}})();

// ── HERO FULL-PAGE SLIDER ─────────────────────────────────────────────────────────────────────────────
(function(){
  const slides=document.querySelectorAll('.h-slide');
  const dots=document.querySelectorAll('.hfs-dot');
  if(!slides.length||!dots.length)return;
  let cur=0;
  function goTo(n){
    if(n===cur)return;
    slides[cur].classList.remove('h-act');
    dots[cur].classList.remove('act');
    cur=n;
    slides[cur].classList.add('h-act');
    dots[cur].classList.add('act');
  }
  dots.forEach((d,i)=>d.addEventListener('click',()=>goTo(i)));
})();

// ── TRANSLATIONS ──────────────────────────────────────────────────────────
const TR={nav_home:'Home',nav_shop:'Shop All',util_store:'Find a Store',util_services:'Services',util_contact:'Contact Us',util_account:'My Account',util_wishlist:'Wishlist',search_ph:'Search',nav_collections:'Collections',nav_rings:'Rings',nav_earrings:'Earrings',nav_pendants:'Pendants',nav_bracelets:'Bracelets',nav_journal:'Journal',nav_about:'Our Story',nav_tryon:'Try On',nav_wholesale:'Wholesale',hero_eyebrow:'Baltic Amber · Illuminated in Bali',hero_title:'Amber from the Ancient World',hero_sub:'Natural amber & 925 sterling silver, finished by hand and shipped worldwide.',hero_cta:'Explore Collections',hero_cta2:'All Jewelry',tick1:'Natural Baltic Amber',tick2:'Illuminated in Bali',tick3:'925 Sterling Silver',tick4:'Certificate of Authenticity',tick5:'Free Gift Wrapping',coll_lbl:'Our Universe',coll_title:'Collections',coll_all:'View all pieces',cat_rings:'Collection',cat_earrings:'Collection',cat_pendants:'Collection',cat_bracelets:'Collection',cat_chains:'Collection',col_rings:'Rings',col_earrings:'Earrings',col_pendants:'Pendants',col_bracelets:'Bracelets',col_chains:'Chains',nav_chains:'Chains',f_chains:'Chains',discover:'Discover',ed_lbl:'The Craft',ed_title:'Born from <em>Ancient Earth</em>',ed_body1:'Amber is not merely stone — it is time crystallized. An ancient forest of insects, light and rain, preserved in a single warm stone.',ed_body2:'Our artisans spend lifetimes learning to honor it. Every piece is shaped, set and finished by hand before it reaches you.',stat1:'Years of amber',stat2:'Unique pieces',stat3:'Countries',tryon_lbl:'New Feature',tryon_title:'Try On<br><em>Before You Buy</em>',tryon_desc:'Upload your photo and see how each AMBERRA piece looks on you.',tryon_cta:'Upload Your Photo',tryon_badge:'AR Try-On',tryon_hint:'Upload photo to begin',quiz_title:'Find My Amber',quiz_sub:'Answer 5 questions — discover your perfect piece',quiz_cta:'Start Quiz',cat_lbl:'The Collection',cat_title:'All Jewelry',f_all:'All',f_rings:'Rings',f_earrings:'Earrings',f_pendants:'Pendants',f_bracelets:'Bracelets',j_lbl:'Insights',j_title:'The Amber <em>Journal</em>',j_all:'View all articles',j1_date:'March 2026',j1_title:'Baltic Amber Healing Properties: The Science of Succinic Acid',j1_body:'Baltic amber contains up to 8% succinic acid — a natural compound studied for its anti-inflammatory and immune-supporting effects when worn against the skin.',j2_date:'February 2026',j2_title:'How to Clean Amber Jewelry: The Complete Care Guide',j2_body:'Natural amber is softer than most gemstones. Warm water, mild soap, and a soft cloth are all you need to keep it radiant for generations. Avoid chemicals and ultrasound cleaners.',j3_date:'January 2026',j3_title:'From Baltic Forests to Bali: The Journey of Every AMBERRA Stone',j3_body:'Forty million years beneath ancient Baltic forests, then a world away in the Bali studio where it is designed and set — the remarkable story of each Baltic amber stone.',j4_date:'December 2025',j4_title:'How to Tell Real Baltic Amber from Fake: 5 Simple Tests',j4_body:'With replicas flooding the market, knowing how to identify authentic Baltic amber is essential. Salt water, UV light, and the scent test reveal the truth instantly.',j5_date:'November 2025',j5_title:'5 Ways to Style Amber Jewelry This Season',j5_body:'From layered gold chains to minimalist rings, discover how natural amber complements every aesthetic — from golden sunsets to city evenings.',j6_date:'October 2025',j6_title:'The Golden Spectrum: Understanding Amber Colors and Their Meaning',j6_body:'From cognac to cherry, green to milky white — every shade of Baltic amber tells a different geological story and carries its own energy signature.',j7_date:'September 2025',j7_title:'Why Baltic Amber Is the World\'s Most Ancient Gemstone',j7_body:'Unlike diamonds or sapphires, Baltic amber is organic — fossilized resin from forests that disappeared 40 million years ago. Its rarity lies not in hardness, but in time.',j8_date:'August 2025',j8_title:'The Artisans: Hands Behind Every AMBERRA Piece',j8_body:'Our silversmiths spend years perfecting the art of setting Baltic amber in the geometric forms drawn from Bali\'s silversmithing tradition.',j9_date:'July 2025',j9_title:'Amber and Feminine Energy: The Ancient Spiritual Connection',j9_body:'Baltic cultures associated amber with the goddess of the sea. In Bali it is worn for protection, warmth, and the awakening of feminine power.',c_lbl:'Private Appointments',c_title:'Book an Appointment',c_body:'Our team in Bali will personally guide you to the perfect piece.',fc_coll:'Collections',fc_srv:'Services',fc_contact:'Contact',req_btn:'Request This Piece',req_title:'Request a Piece',req_sub:'Tell us which piece caught your eye.',f_piece:'Piece of Interest',f_name:'Your Name',f_email:'Email',f_phone:'WhatsApp (optional)',f_msg:'Message',req_send:'Send Request',req_thanks:'Thank you ✦',req_thanks_sub:'We will be in touch within 24 hours. Warm regards from Bali.',qm_title:'Find My Amber',qm_sub:'5 questions · 2 minutes · Perfect match',q_next:'Next',ep_title:'A Gift from Amberra',ep_sub:'Join our world — receive 10% off your first order',ep_ph:'Your email address',ep_btn:'Claim Offer',ep_note:'No spam, ever. Unsubscribe anytime.',ep_thanks:'✦ Welcome to Amberra ✦',ep_thanks_sub:'Your 10% code is on its way',chat_lbl:'Ask Us Anything',chat_status:'Online · Bali, Indonesia',chat_welcome:"Hello! I'm your personal Amberra guide. How can I help you find the perfect piece today?",cq1:'Ring sizes',cq2:'Shipping info',cq3:'Care guide',cq4:'Gift ideas',chat_ph:'Ask anything...',cont_btn:'Continue Browsing',to_lbl:'Virtual Try‑On',to_title:'Try On at Home',to_body:'Upload your photo and see how our jewelry looks on you.',to_cam_btn:'Start Camera',to_choose:'Choose a Piece',to_save:'Save Look',to_reset:'Reset',
fd:'Natural Baltic amber jewelry,<br>illuminated in Bali by our artisans.<br>Each piece is unique — like its wearer.',
fc_all:'All Jewelry',fc_consultation:'Consultation',fc_gift:'Gift Wrapping',fc_custom:'Custom Orders',
ws_lbl:'B2B Program',ws_title:'Partner With <em>Amberra</em>',ws_body:'We welcome boutiques, concept stores, and jewelry retailers worldwide. Our wholesale program offers exclusive pricing, full product range access, and dedicated account support from Bali.',
ws_t1:'Starter',ws_t2:'Partner',ws_t3:'Exclusive',ws_ppo:'pieces per order',
ws_n1:'Access to full catalog<br>Standard wholesale pricing<br>WhatsApp support',
ws_n2:'Priority access to new drops<br>Enhanced pricing tiers<br>Dedicated account manager',
ws_n3:'Custom packaging options<br>Best pricing available<br>Co-branding opportunities',};

function navTo(path){location.href=path;}
// Active translation table — starts as EN, replaced by setLang()
let TR_ACTIVE=TR;
function t(k){return TR_ACTIVE[k]||TR[k]||k}
// ISO country → UI language (content stays EN; only [data-i18n] UI chrome is translated).
const COUNTRY_TO_LANG={US:'en',GB:'en',AU:'en',CA:'en',NZ:'en',IE:'en',ZA:'en',RU:'ru',BY:'ru',KZ:'ru',GE:'ka',DE:'de',AT:'de',CH:'de',LI:'de',FR:'fr',BE:'fr',LU:'fr',ES:'es',MX:'es',AR:'es',CO:'es',CL:'es',PE:'es',PT:'pt',BR:'pt',IT:'it',TR:'tr',CN:'zh',JP:'ja',KR:'ko',IN:'hi',ID:'id',AE:'ar',SA:'ar',EG:'ar',QA:'ar',UA:'uk'};
// Site languages: EN + Indonesian only (09.12) — legacy TRANSLATIONS for others stay unused.
function hasTrans(l){return (l==='en'||l==='id')&&typeof TRANSLATIONS!=='undefined'&&!!TRANSLATIONS[l];}
// Priority: saved choice → geo-IP → navigator → 'en'. First visit triggers /api/geo (cached at edge 24h).
async function initLang(){
  // Saved manual choice always wins.
  const saved=localStorage.getItem('amb_lang');
  if(saved&&hasTrans(saved)){setLang(saved);return;}
  // Paint English first (primary market) — no flash of a wrong locale.
  setLang('en');
  // SAFE auto-switch: only to a language that is 100% translated (zero English
  // islands). Blocks the mixed-locale mess partial machine translations caused
  // (e.g. ka in Tbilisi with untranslated content). Self-maintaining: when a
  // language's translation table becomes complete, it auto-qualifies here.
  try{
    const cand=await preferredLang();
    if(cand&&cand!=='en'&&isLangComplete(cand)) setLang(cand);
  }catch(_){}
}
// A language is complete when EVERY on-page i18n key resolves in it — no fallback
// to the English base (TR). Measured against the live DOM, so it stays honest.
function isLangComplete(lang){
  if(lang==='en') return true;
  if(typeof TRANSLATIONS==='undefined'||!TRANSLATIONS[lang]) return false;
  const t=TRANSLATIONS[lang], keys=new Set();
  document.querySelectorAll('[data-i18n]').forEach(e=>keys.add(e.dataset.i18n));
  document.querySelectorAll('[data-i18n-ph]').forEach(e=>keys.add(e.dataset.i18nPh));
  for(const k of keys){const v=t[k]; if(v===undefined||v===null||String(v).trim()==='') return false;}
  return true;
}
// Preferred UI language: browser preference first (what the user reads), then a
// geo-IP fallback via the edge-cached /api/geo. Returns null if unsupported.
async function preferredLang(){
  const nav=(navigator.language||navigator.userLanguage||'').split('-')[0].toLowerCase();
  if(nav&&hasTrans(nav)) return nav;
  try{
    // one shared request per page (currency.js uses the same promise)
    const g=await (window.__geoP=window.__geoP||fetch('/api/geo', { priority: 'low' }).then(r=>r.json()));
    const byCountry={GE:'ka',RU:'ru',UA:'uk',CN:'zh',TW:'zh',HK:'zh',JP:'ja',KR:'ko',DE:'de',AT:'de',FR:'fr',ES:'es',MX:'es',AR:'es',PT:'pt',BR:'pt',IT:'it',TR:'tr',ID:'id',MY:'ms',TH:'th',VN:'vi',PL:'pl',NL:'nl',IN:'hi',BD:'bn',PH:'tl',MM:'my',SA:'ar',AE:'ar',EG:'ar'};
    const c=((g&&(g.country||g.countryCode||''))+'').toUpperCase();
    return byCountry[c]||null;
  }catch(_){ return null; }
}
function setLang(lang){
  // Merge: TR (full EN base) + TRANSLATIONS[lang] overrides
  const overrides=(typeof TRANSLATIONS!=='undefined'&&TRANSLATIONS[lang])||{};
  const dict=Object.assign({},TR,overrides);
  TR_ACTIVE=dict;
  document.documentElement.lang=lang;
  document.dir=(lang==='ar')?'rtl':'ltr';
  localStorage.setItem('amb_lang',lang);
  document.querySelectorAll('[data-i18n]').forEach(el=>{
    const k=el.dataset.i18n;const v=dict[k];
    if(v!==undefined)el.innerHTML=v;
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el=>{
    const k=el.dataset.i18nPh;const v=dict[k];
    if(v!==undefined)el.placeholder=v;
  });
  if(typeof renderProducts==='function') renderProducts();
  breatheTitle();
}
// Wrap each hero-title word in a span with a staggered delay — a slow vertical
// "breathing" wave that works for any language (text comes from lang.js as one string).
function breatheTitle(){
  const t=document.querySelector('.hero-title');
  if(!t)return;
  // <br> carries the word gap in the source ("remembers<br>forty") — textContent drops it.
  t.querySelectorAll('br').forEach(b=>b.replaceWith(' '));
  const words=t.textContent.trim().split(/\s+/);
  if(words.length<2)return;
  t.innerHTML=words.map((w,i)=>`<span class="bw" style="animation-delay:${(-i*0.9).toFixed(2)}s">${w}</span>`).join(' ');
}
function toggleLang(){}
function closeLang(){}
document.addEventListener('click',e=>{if(!e.target.closest('#lang-sw'))closeLang()});

// ── JOURNAL TOGGLE ────────────────────────────────────────────────────────
function toggleJournal(){
  const extras=document.querySelectorAll('.j-extra');
  const btn=document.getElementById('j-toggle-btn');
  if(!extras.length)return;
  const isHidden=extras[0].style.display==='none'||extras[0].style.display==='';
  extras.forEach(el=>el.style.display=isHidden?'flex':'none');
  if(btn){btn.textContent=isHidden?'Show less':'View all articles';}
  if(isHidden){initReveal();}
}

// ── QUIZ ──────────────────────────────────────────────────────────────────
const quizData=[
  {q:'What draws you most to amber jewelry?',opts:['The ancient history','The warm golden color','The spiritual energy','The uniqueness of each stone']},
  {q:'How would you describe your personal style?',opts:['Minimalist & refined','Bold & expressive','Earthy & natural','Classic & timeless']},
  {q:'When do you most often wear jewelry?',opts:['Every day, always','Special occasions only','Work & professional settings','Meditation & wellness moments']},
  {q:'Which metal feels most like you?',opts:['Pure sterling silver','Gold-plated glamour','Oxidized & rustic','Mixed metals']},
  {q:'What is this piece for?',opts:['A gift for someone special','Treating myself','A meaningful occasion','Building my collection']},
];
// Quiz scoring: each answer[question][option] = {rings, earrings, pendants, bracelets}
const quizMatrix=[
  [{rings:2,earrings:0,pendants:3,bracelets:1},{rings:1,earrings:3,pendants:1,bracelets:1},{rings:0,earrings:1,pendants:3,bracelets:2},{rings:2,earrings:2,pendants:2,bracelets:0}],
  [{rings:3,earrings:1,pendants:1,bracelets:1},{rings:0,earrings:3,pendants:1,bracelets:2},{rings:1,earrings:1,pendants:2,bracelets:3},{rings:2,earrings:2,pendants:1,bracelets:1}],
  [{rings:2,earrings:3,pendants:1,bracelets:2},{rings:1,earrings:3,pendants:2,bracelets:0},{rings:2,earrings:1,pendants:1,bracelets:2},{rings:0,earrings:0,pendants:3,bracelets:1}],
  [{rings:2,earrings:2,pendants:2,bracelets:1},{rings:1,earrings:3,pendants:1,bracelets:1},{rings:1,earrings:1,pendants:2,bracelets:3},{rings:2,earrings:2,pendants:1,bracelets:2}],
  [{rings:1,earrings:3,pendants:2,bracelets:1},{rings:2,earrings:2,pendants:2,bracelets:1},{rings:1,earrings:3,pendants:2,bracelets:1},{rings:2,earrings:1,pendants:1,bracelets:3}],
];
let qStep=0;const qAnswers=[];
function openQuiz(){qStep=0;qAnswers.length=0;renderQ();document.getElementById('quiz-modal').classList.add('open')}
function closeQuiz(){document.getElementById('quiz-modal').classList.remove('open')}
function renderQ(){
  if(qStep>=quizData.length){showQuizResult();return}
  const q=quizData[qStep];
  document.getElementById('q-question').textContent=q.q;
  document.getElementById('q-opts').innerHTML=q.opts.map((o,i)=>
    `<div class="q-opt" onclick="selectOpt(this,${i})"><div class="q-dot"></div>${o}</div>`).join('');
  document.getElementById('q-step').textContent=`${qStep+1} / ${quizData.length}`;
  document.getElementById('q-prog').style.width=((qStep/quizData.length)*100)+'%';
  document.getElementById('q-next').textContent=qStep===quizData.length-1?'See My Match →':t('q_next');
}
function selectOpt(el,i){
  document.querySelectorAll('.q-opt').forEach(o=>o.classList.remove('ch'));
  el.classList.add('ch');qAnswers[qStep]=i;
}
function nextQ(){if(qAnswers[qStep]===undefined)qAnswers[qStep]=0;qStep++;renderQ()}
function showQuizResult(){
  // Tally scores by category
  const score={rings:0,earrings:0,pendants:0,bracelets:0};
  qAnswers.forEach((ans,qi)=>{
    const row=quizMatrix[qi]&&quizMatrix[qi][ans];
    if(row)Object.keys(score).forEach(k=>score[k]+=(row[k]||0));
  });
  const winCat=Object.keys(score).reduce((a,b)=>score[a]>=score[b]?a:b);
  const prods=typeof products!=='undefined'?products:[];
  const pool=prods.filter(p=>p.cat===winCat);
  const p=pool[Math.floor(Math.random()*Math.min(pool.length,5))]||prods[0];
  if(!p){closeQuiz();return;}
  const catLabel={rings:'Ring',earrings:'Earring',pendants:'Pendant',bracelets:'Bracelet'}[winCat]||winCat;
  document.getElementById('quiz-modal').innerHTML=`
    <div class="qbdrop" onclick="closeQuiz()"></div>
    <div class="qbox">
      <div class="q-head">
        <p style="font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:var(--amber);margin-bottom:8px">Your Perfect Match</p>
        <h2 style="font-family:var(--serif);font-size:26px;font-weight:400">We found your <em>${catLabel}</em></h2>
        <p style="font-size:12px;color:var(--gray);margin-top:4px">Based on your unique style profile</p>
      </div>
      <div class="q-body">
        <img src="${wsrc(p.img)}"${mss(wsrc(p.img),'(max-width:600px) 80vw, 400px')} onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${p.img}'" style="width:100%;aspect-ratio:1;object-fit:contain;background:var(--silk);padding:20px;margin-bottom:16px" alt="${p.name}">
        <div class="pcat" style="margin-bottom:4px">${p.cat.toUpperCase()}</div>
        <h3 style="font-family:var(--serif);font-size:20px;margin-bottom:6px">${p.name}</h3>
        <p style="font-size:11px;color:var(--gray);margin-bottom:6px">${p.material}</p>
        <p style="font-family:var(--serif);font-size:18px;color:var(--amber);margin-bottom:18px">$${p.price}</p>
        <div style="display:flex;gap:10px">
          <button class="btn-s" style="flex:1;padding:12px" onclick="closeQuiz();if(typeof openDrawer==='function')openDrawer(${p.id})">View Details</button>
          <button class="btn-o" style="padding:12px 16px" onclick="closeQuiz();location.href='/shop?cat='+encodeURIComponent('${winCat}')">See All ${catLabel}s</button>
        </div>
      </div>
    </div>`;
}

// ── EMAIL POPUP ───────────────────────────────────────────────────────────
let popShown=false;
function showEpop(){
  if(popShown||sessionStorage.getItem('amb_pop'))return;
  popShown=true;
  document.getElementById('epop').classList.add('open');
}
function closeEpop(){document.getElementById('epop').classList.remove('open');sessionStorage.setItem('amb_pop','1')}
async function submitEpop(){
  const inp=document.getElementById('epop-email');
  if(!inp.value||!inp.value.includes('@'))return;
  document.getElementById('epop-form').style.display='none';
  document.getElementById('epop-thanks').style.display='block';
  sessionStorage.setItem('amb_pop','1');
  setTimeout(closeEpop,2800);
  try{
    await fetch('/api/contact',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({type:'request',piece:'Newsletter subscription',name:'Subscriber',email:inp.value,phone:'',message:'New newsletter subscriber from popup.'})
    });
  }catch(e){}
}
// Email popup disabled
// setTimeout(showEpop,18000);
// window.addEventListener('scroll',()=>{if(window.scrollY>window.innerHeight*.65)showEpop()});

// ── CHAT ──────────────────────────────────────────────────────────────────
let chatOpen=false;
const chatAnswers={
  'ring sizes':'We offer ring sizes XS (14mm) through XL (19mm). Measure your finger with a string for the best fit. Our team can also help.',
  'shipping info':'We ship worldwide from Bali, Indonesia. Standard shipping 7–14 days. Express 3–5 days. Delivery within Bali is included in the price; for other countries the cost is agreed with our team.',
  'care guide':'Keep amber away from perfume and chemicals. Clean with a soft dry cloth. Store separately to avoid scratches. Amber loves to be worn.',
  'gift ideas':'Popular gifts: Sacred Drop Pendant ($165), Solar Thread Ring ($99), Bali Dusk Drops earrings ($145). Free gift wrapping with every order.',
  'размеры колец':'Предлагаем размеры от XS (14мм) до XL (19мм). Измерьте палец ниткой для точного размера.',
  'доставка':'Отправляем по всему миру с Бали. Стандарт 7–14 дней. Экспресс 3–5 дней. Стоимость согласуем с вами.',
  'уход':'Избегайте парфюма и химикатов. Протирайте мягкой тканью. Храните отдельно. Янтарь любит, когда его носят.',
  'подарочные идеи':'Популярные подарки: подвеска Sacred Drop ($165), кольцо Solar Thread ($99), серьги Bali Dusk Drops ($145).',
};
function toggleChat(){
  chatOpen=!chatOpen;
  document.getElementById('chat-pop').classList.toggle('open',chatOpen);
  const btn=document.getElementById('chat-btn');
  btn.querySelector('.chat-ico').style.display=chatOpen?'none':'block';
  btn.querySelector('.chat-x').style.display=chatOpen?'block':'none';
}
function toggleSound(){
  const a=document.getElementById('amb-music');
  const b=document.getElementById('sound-btn');
  if(!a||!b)return;
  if(a.paused){a.play().catch(()=>{});}
  else{a.pause();}
}
(function(){
  const init=()=>{
    const a=document.getElementById('amb-music');
    const b=document.getElementById('sound-btn');
    if(!a||!b)return;
    a.addEventListener('play',()=>b.classList.add('playing'));
    a.addEventListener('pause',()=>b.classList.remove('playing'));
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
  else init();
})();
function chatSend(text){
  const inp=document.getElementById('chat-input');
  const msg=(text||inp.value).trim();if(!msg)return;
  inp.value='';
  addMsg(msg,'user');
  document.getElementById('chat-quick').style.display='none';
  const typing=document.getElementById('chat-typing');
  typing.style.display='flex';
  setTimeout(()=>{
    typing.style.display='none';
    const key=Object.keys(chatAnswers).find(k=>msg.toLowerCase().includes(k));
    addMsg(key?chatAnswers[key]:`Thank you for your question! Our team in Bali is happy to help. Please email us at amberrajewelry@gmail.com`,'bot');
  },1200);
}
function addMsg(text,type){
  const msgs=document.getElementById('chat-msgs');
  const div=document.createElement('div');
  div.className=`chat-msg chat-${type}`;
  div.textContent=text;
  msgs.appendChild(div);
  msgs.scrollTop=msgs.scrollHeight;
}

// ── LEGAL MODAL ───────────────────────────────────────────────────────────
const legalContent={
  privacy:`
    <h3>Privacy Policy</h3>
    <p>Last updated: December 2026</p>
    <p>AMBERRA ("we", "our", or "us") is committed to protecting your personal information. This Privacy Policy explains how we collect, use, and safeguard your data when you visit amberrajewelry.com.</p>
    <h3>Information We Collect</h3>
    <ul>
      <li><strong>Contact information</strong> — name, email address, phone number when you submit an inquiry or request form.</li>
      <li><strong>Usage data</strong> — pages visited, time spent, browser type, collected via cookies and analytics tools (Google Analytics, Microsoft Clarity, PostHog) only if you accept cookies, and via Sentry for technical errors.</li>
      <li><strong>Orders</strong> — name, email address, phone number, delivery address and the pieces you order.</li>
      <li><strong>Account</strong> — if you sign in: your email address, saved delivery details and wishlist. We send a one-time code by email and do not use passwords.</li>
      <li><strong>Wishlist &amp; cart data</strong> — stored locally in your browser (localStorage). Your wishlist is saved on our servers only if you sign in to an account.</li>
    </ul>
    <h3>How We Use Your Information</h3>
    <ul>
      <li>To process and deliver your orders and show them in your account.</li>
      <li>To respond to your jewelry inquiries and wholesale partnership requests.</li>
      <li>To improve our website performance and user experience.</li>
      <li>To monitor and fix technical errors (Sentry error tracking).</li>
    </ul>
    <h3>Data Sharing</h3>
    <p>We do not sell, trade, or transfer your personal information to third parties. We use the following trusted service providers: Resend (email delivery), Google Analytics, Microsoft Clarity and PostHog (analytics), Sentry (error monitoring), Vercel (hosting), Neon (database of orders and accounts), Airtable (product catalog).</p>
    <h3>Data Retention</h3>
    <p>Inquiry data is retained for up to 2 years. You may request deletion at any time by emailing us at amberrajewelry@gmail.com.</p>
    <p>You can delete your account at any time on the My Account page: your saved details and wishlist are erased and your orders are no longer linked to an account. We keep the order records for delivery and warranty.</p>
    <h3>Your Rights</h3>
    <p>You have the right to access, correct, or delete your personal data. To exercise these rights, contact us at amberrajewelry@gmail.com.</p>
    <h3>Contact</h3>
    <p>AMBERRA · Bali, Indonesia · amberrajewelry@gmail.com</p>`,

  terms:`
    <h3>Terms of Use</h3>
    <p>Last updated: March 2026</p>
    <p>By accessing and using amberrajewelry.com, you agree to the following terms and conditions.</p>
    <h3>Use of Website</h3>
    <p>This website is for informational and commercial inquiry purposes only. You may browse our jewelry catalog, submit inquiries, and explore our services. Any unauthorized use, reproduction, or redistribution of site content is prohibited.</p>
    <h3>Products &amp; Pricing</h3>
    <p>All prices displayed are in USD and subject to change without notice. Product photographs aim to accurately represent items; however, colors may vary slightly due to screen calibration. Each piece of Baltic amber is unique — natural variations in color, inclusions, and texture are inherent to the stone.</p>
    <h3>Inquiries &amp; Orders</h3>
    <p>Submitting a request form does not constitute a binding order. Our team will contact you within 24–48 hours to confirm availability, pricing, and shipping details. Orders are confirmed only upon written agreement and receipt of payment.</p>
    <h3>Intellectual Property</h3>
    <p>All content on this website — including photographs, text, logos, and design — is the property of AMBERRA and protected by copyright. You may not use our content without prior written permission.</p>
    <h3>Limitation of Liability</h3>
    <p>AMBERRA shall not be liable for any indirect, incidental, or consequential damages arising from the use of this website or our products.</p>
    <h3>Governing Law</h3>
    <p>These terms are governed by the laws of Indonesia. Any disputes shall be resolved in the courts of Bali, Indonesia.</p>
    <h3>Contact</h3>
    <p>AMBERRA · Bali, Indonesia · amberrajewelry@gmail.com</p>`,

  cookies:`
    <h3>Cookie Policy</h3>
    <p>Last updated: December 2026</p>
    <p>This Cookie Policy explains how AMBERRA uses cookies and similar technologies on amberrajewelry.com.</p>
    <h3>What Are Cookies</h3>
    <p>Cookies are small text files placed on your device when you visit a website. They help the site remember your preferences and improve your experience.</p>
    <h3>Cookies We Use</h3>
    <ul>
      <li><strong>Essential cookies</strong> — necessary for the site to function (e.g., remembering your cookie preference, cart, and wishlist). Cannot be disabled.</li>
      <li><strong>Analytics cookies</strong> — Google Analytics (loaded through Google Tag Manager), Microsoft Clarity and PostHog collect data about pages visited and interactions to help us improve the site. Only loaded if you accept cookies.</li>
      <li><strong>Error monitoring</strong> — Sentry collects technical error data to help us identify and fix bugs. Active on all sessions for site stability.</li>
    </ul>
    <h3>localStorage (Not Cookies)</h3>
    <p>Your cart and wishlist are stored in your browser's localStorage. If you sign in to an account, your wishlist is also saved in it, and one essential cookie keeps you signed in for 30 days.</p>
    <h3>Managing Cookies</h3>
    <p>You can reject non-essential cookies using the "Decline" button on our cookie banner. You can also clear cookies at any time through your browser settings. Note that rejecting cookies may affect certain site features.</p>
    <h3>Third-Party Services</h3>
    <p>Google Analytics, Microsoft Clarity, PostHog (analytics) and Sentry (error monitoring) may set their own cookies. Please refer to their respective privacy policies for details.</p>
    <h3>Contact</h3>
    <p>Questions about our cookie use? Email us at amberrajewelry@gmail.com</p>`
};

let currentLegalTab='privacy';
function openLegal(tab){
  currentLegalTab=tab||'privacy';
  document.getElementById('legal-modal').classList.add('open');
  document.getElementById('nav-shell').classList.add('nav-hidden');
  document.body.style.overflow='hidden';
  legalTab(currentLegalTab);
}
function closeLegal(){
  document.getElementById('legal-modal').classList.remove('open');
  document.getElementById('nav-shell').classList.remove('nav-hidden');
  document.body.style.overflow='';
}
function legalTab(tab){
  currentLegalTab=tab;
  document.getElementById('legal-body').innerHTML=legalContent[tab]||'';
  document.querySelectorAll('.legal-tab').forEach((t,i)=>{
    t.classList.toggle('act',['privacy','terms','cookies'][i]===tab);
  });
}

// ── COOKIE BANNER ─────────────────────────────────────────────────────────
(function(){
  // shown right away (no delay): a late-appearing bar became the page's LCP element
  if(!localStorage.getItem('ck_choice')){
    var o=document.getElementById('cookie-overlay');
    if(o){o.style.display='flex';setTimeout(function(){o.classList.remove('hide')},10);
      // reserve bar height so FABs and hero CTA are not hidden under it
      document.documentElement.style.setProperty('--ck-h',o.offsetHeight+'px');
      document.body.classList.add('ck-open');}
  }
})();
function ckClose(){
  var o=document.getElementById('cookie-overlay');
  if(!o)return;
  o.classList.add('hide');
  document.body.classList.remove('ck-open');
  document.documentElement.classList.remove('ck-pre');
  setTimeout(function(){o.style.display='none'},400);
}
function ckAccept(){
  localStorage.setItem('ck_choice','accepted');
  ckClose();
  // Google Tag Manager, Analytics and Clarity: loader in <head> waits for this consent
  if(window.ambTrack)window.ambTrack();
  // Init PostHog analytics now that user has consented
  if(window.posthog && typeof posthog._i!=='undefined' && !posthog.__loaded){
    posthog.init('phc_UqL7ychAdg6sU0vOBr2z8ACypL6NgvRUKQ9u9If99Il',{
      api_host:'https://app.posthog.com',
      autocapture:false,
      capture_pageview:true,
      session_recording:false
    });
  }
}
function ckReject(){localStorage.setItem('ck_choice','rejected');ckClose();}

// ── MOBILE NAV ────────────────────────────────────────────────────────────
function openMobNav(){
  document.getElementById('mob-nav-overlay').classList.add('open');
  document.getElementById('mob-nav-drawer').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeMobNav(){
  document.getElementById('mob-nav-overlay').classList.remove('open');
  document.getElementById('mob-nav-drawer').classList.remove('open');
  document.body.style.overflow='';
}

// ── MOB BAR BADGES ────────────────────────────────────────────────────────
function updateMobBadges(){
  const cb=document.getElementById('mob-cart-badge');
  const wb=document.getElementById('mob-wish-badge');
  if(cb){cb.textContent=cart.length;cb.classList.toggle('show',cart.length>0)}
  if(wb){wb.textContent=wishlist.length;wb.classList.toggle('show',wishlist.length>0)}
}

// ── INIT ──────────────────────────────────────────────────────────────────
window.addEventListener('load',()=>{
  if(location.hash){
    const el=document.querySelector(location.hash);
    if(el){
      const nav=document.getElementById('nav-shell');
      const navH=nav?nav.offsetHeight:110;
      window.scrollTo({top:el.getBoundingClientRect().top+window.scrollY-navH,behavior:'instant'});
    }
  }
});

// ── JOURNAL SLIDER (index.html + journal.html) ────────────────────────────
(function(){
  const wrap=document.getElementById('js-wrap');
  if(!wrap)return;
  const slides=[...document.querySelectorAll('.js-slide')];
  const dotsEl=document.getElementById('js-dots');
  const progFill=document.getElementById('js-prog-fill');
  const curEl=document.getElementById('js-cur');
  const N=slides.length;
  let cur=0,anim=false,touchX=0,dragging=false,dragDx=0;

  // Build dots
  slides.forEach((_,i)=>{
    const d=document.createElement('button');
    d.className='js-dot'+(i===0?' act':'');
    d.setAttribute('aria-label','Article '+(i+1));
    d.onclick=()=>goTo(i);
    dotsEl.appendChild(d);
  });

  function update(n){
    slides[cur].classList.remove('js-active');
    slides[n].classList.add('js-active');
    dotsEl.children[cur].classList.remove('act');
    dotsEl.children[n].classList.add('act');
    cur=n;
    progFill.style.width=Math.round((n+1)/N*100)+'%';
    curEl.textContent=String(n+1).padStart(2,'0');
  }

  function goTo(n){
    if(anim)return;
    n=((n%N)+N)%N;
    if(n===cur)return;
    anim=true;
    const dir=n>cur?1:-1;
    const outgoing=slides[cur];
    const incoming=slides[n];
    incoming.style.transform=dir>0?'translateX(100%)':'translateX(-100%)';
    incoming.style.transition='none';
    incoming.style.visibility='visible';
    incoming.style.zIndex='2';
    outgoing.style.zIndex='1';
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      incoming.style.transition='transform .85s cubic-bezier(.4,0,.2,1)';
      outgoing.style.transition='transform .85s cubic-bezier(.4,0,.2,1)';
      incoming.style.transform='translateX(0)';
      outgoing.style.transform=dir>0?'translateX(-100%)':'translateX(100%)';
      update(n);
      setTimeout(()=>{
        outgoing.style.transform='';
        outgoing.style.transition='';
        outgoing.style.zIndex='';
        incoming.style.transition='';
        incoming.style.zIndex='';
        incoming.style.visibility='';
        anim=false;
      },870);
    }));
  }

  document.getElementById('js-prev').onclick=()=>goTo(cur-1);
  document.getElementById('js-next').onclick=()=>goTo(cur+1);

  document.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft')goTo(cur-1);
    else if(e.key==='ArrowRight')goTo(cur+1);
  });

  wrap.addEventListener('touchstart',e=>{touchX=e.touches[0].clientX;dragging=false;dragDx=0;},{passive:true});
  wrap.addEventListener('touchmove',e=>{dragDx=e.touches[0].clientX-touchX;dragging=true;},{passive:true});
  wrap.addEventListener('touchend',()=>{
    if(!dragging)return;
    if(Math.abs(dragDx)>50)goTo(dragDx<0?cur+1:cur-1);
    dragging=false;
  });

  wrap.addEventListener('mousedown',e=>{touchX=e.clientX;wrap.classList.add('grabbing');});
  wrap.addEventListener('mousemove',e=>{if(e.buttons)dragDx=e.clientX-touchX;});
  wrap.addEventListener('mouseup',()=>{
    wrap.classList.remove('grabbing');
    if(Math.abs(dragDx)>60)goTo(dragDx<0?cur+1:cur-1);
    dragDx=0;
  });

  progFill.style.width=Math.round(1/N*100)+'%';
})();

document.addEventListener('DOMContentLoaded',()=>{
  initLang();
  initReveal();
  updateWishBadge();
  updateCartBadge();
  updateMobBadges();
  // Search input — redirect to shop on index pages (shop.html handles its own search via shop.js)
  const si=document.querySelector('.nav-search-inp');
  if(si&&typeof renderProducts==='undefined'){
    si.addEventListener('keydown',e=>{
      if(e.key==='Enter'&&si.value.trim()){
        navTo('/shop?q='+encodeURIComponent(si.value.trim()));
      }
    });
  }
  // Ensure hero video plays
  const heroVid=document.getElementById('hero-video');
  if(heroVid) heroVid.addEventListener('canplay',()=>{heroVid.play().catch(()=>{});},{once:true});
  // Below-the-fold video posters: set only when near the viewport, so they don't compete with the hero
  const lazyPosters=document.querySelectorAll('video[data-poster]');
  if(lazyPosters.length){
    const pio=new IntersectionObserver(es=>es.forEach(e=>{
      if(!e.isIntersecting)return;
      e.target.poster=e.target.dataset.poster; pio.unobserve(e.target);
    }),{rootMargin:'1200px 0px'});
    lazyPosters.forEach(v=>pio.observe(v));
  }
  // About video lazy loading (20.5MB - load only when in viewport)
  const abVid=document.querySelector('.ab-video');
  if(abVid&&abVid.dataset.src){
    const abIo=new IntersectionObserver(es=>{
      if(es[0].isIntersecting){
        const s=document.createElement('source');
        s.src=abVid.dataset.src; s.type='video/mp4';
        abVid.appendChild(s);
        const tryPlay=()=>abVid.play().catch(()=>{});
        abVid.addEventListener('canplay',tryPlay,{once:true});
        abVid.addEventListener('loadeddata',tryPlay,{once:true});
        abVid.load(); tryPlay();
        abIo.disconnect();
      }
    },{rootMargin:'200px'});
    abIo.observe(abVid);
  } else if(abVid){
    // direct <source>: force play (autoplay may be blocked, e.g. Yandex)
    const tryPlay=()=>abVid.play().catch(()=>{});
    abVid.addEventListener('canplay',tryPlay,{once:true});
    abVid.addEventListener('loadeddata',tryPlay,{once:true});
    tryPlay();
  }
  // Editorial model reveal
  const edm=document.querySelector('.ed-model-wrap');
  if(edm){
    const io=new IntersectionObserver(es=>{
      if(es[0].isIntersecting){edm.classList.add('ed-on');io.disconnect();}
    },{threshold:.15});
    io.observe(edm);
  }
  // Brand video — load only when its section nears the viewport (1.7 MB, skipped on bounce)
  const brandVid=document.querySelector('.brand-vid');
  if(brandVid&&brandVid.dataset.src){
    const io=new IntersectionObserver(es=>{
      if(!es[0].isIntersecting)return;
      io.disconnect();
      const s=document.createElement('source');
      s.src=brandVid.dataset.src; s.type='video/mp4';
      brandVid.appendChild(s);
      const tryPlay=()=>brandVid.play().catch(()=>{});
      brandVid.addEventListener('canplay',tryPlay,{once:true});
      brandVid.addEventListener('loadeddata',tryPlay,{once:true});
      brandVid.addEventListener('playing',()=>brandVid.classList.add('is-playing'),{once:true});
      brandVid.load(); tryPlay();
    },{rootMargin:'800px 0px'});
    io.observe(brandVid);
  }
  // Brand video: no scroll pin (11.12, Vladimir: «скролл видео заедает») — plain full-bleed section.
  // Nav alignment handled by CSS only
});

// Active nav item from the URL (shells were copied between pages with hardcoded "act")
(function(){
  const path=location.pathname.replace(/\.html$/,'').replace(/\/$/,'')||'/';
  document.querySelectorAll('.nav-main .nl, .mob-nav-link').forEach(a=>{
    const h=(a.getAttribute('href')||'').replace(/\/$/,'')||'/';
    const on=h==='/'?path==='/':(path===h||path.startsWith(h+'/'));
    a.classList.toggle('act',on);
  });
})();
