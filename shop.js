// ═══════════════════════════════════════════════════════════════════════════
// AMBERRA — Shop JS (shop.js)
// Shop-specific: products, catalog, drawer, try-on, quiz, search, hover detail
// ═══════════════════════════════════════════════════════════════════════════
const C='https://res.cloudinary.com/dtfq3xq3t/image/upload';
const I='/images';
// WebP delivery with fallback (mirrors app.js; safe if app.js loads first)
if(typeof wsrc!=='function'){window.wsrc=function(p){if(typeof p!=='string')return p;var w=/^\/?images\/.*\.(jpe?g|png)$/i.test(p)?p.replace(/\.(jpe?g|png)$/i,'.webp'):p;return /\/images\/products\/\d+\.webp$/.test(w)?w+'?v=10':w;};}
if(typeof mss!=='function'){window.mss=function(p,s){if(typeof p!=='string'||!/-m\.webp(\?|$)/.test(p))return '';return ' srcset="'+p.replace(/-m\.webp/,'-m300.webp')+' 300w, '+p.replace(/-m\.webp/,'-m600.webp')+' 600w, '+p+' 1000w" sizes="'+(s||'(max-width:600px) 34vw, 260px')+'"';};}
if(typeof wimg!=='function'){window.wimg=function(el,src){if(!el)return;el.onerror=function(){this.onerror=null;this.src=src;};el.src=wsrc(src);};}

// ── PRODUCTS ──────────────────────────────────────────────────────────────
let products=[];
let productsLoaded=false;
async function loadProducts(){
  try{
    const r=await fetch('/api/products',{priority:'low'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    products=await r.json();
  }catch(e){
    console.error('Failed to load products',e);
  }
  productsLoaded=true;
}

// ── CATALOG STATE ─────────────────────────────────────────────────────────
let activeFilter='all';
let searchQuery='';
let activeSort='featured';
let activeCollection='all';
let activeColor='all';
let activeMetal='all';
let activePrice='all';
// Render the grid in pages so phones don't decode 93 images at once.
const PAGE_SIZE=24;
let shownCount=PAGE_SIZE;
let lastListKey='';

// ── FACETS (Bulgari-style filters, 29.11) ─────────────────────────────────
// Amber colour: the word after "Baltic Amber ·" in Stone, else a colour word in the name.
const STONE_COLORS={mix:'Multi-color','dark blue marble':'Blue'};
const NAME_COLORS={blue:'Blue',butterscotch:'Butterscotch',cherry:'Cherry',cognac:'Cognac',green:'Green',honey:'Honey',
  multicolor:'Multi-color',mosaic:'Multi-color',milky:'Milky',red:'Red',white:'White',yellow:'Yellow',emerald:'Emerald',
  turquoise:'Turquoise',beige:'Beige',lemon:'Lemon'};
const PRICE_BANDS=[['u100','Under $100',0,99.99],['100-200','$100 – $200',100,200],['o200','Over $200',200.01,Infinity]];
// Band labels follow the page currency (rupiah on /id/, lari on /ka/): amounts via formatPrice, words in the page language.
function bandLabel(k,l){var fp=window.formatPrice,cur=window.getCurrency?window.getCurrency():'USD';if(!fp||cur==='USD')return l;if(cur==='GEL'&&k!=='100-200')return fp(k==='u100'?100:200)+(k==='u100'?'-მდე':'-ზე მეტი');return k==='u100'?'Di bawah '+fp(100):k==='o200'?'Di atas '+fp(200):fp(100)+' – '+fp(200)}
function colorOf(p){
  const stone=(((p.props&&p.props.Stone)||'').split('·')[1]||'').trim();
  if(stone)return STONE_COLORS[stone.toLowerCase()]||stone;
  const w=searchWords(p.name).find(w=>Object.hasOwn(NAME_COLORS,w));
  return w?NAME_COLORS[w]:'';
}
// ── SEARCH ── the catalog data is English; buyers also type Indonesian and Georgian.
// Word stem → category or colour. Stems, because Georgian and English words change their endings.
const SEARCH_CATS={rings:'ring cincin ბეჭედ ბეჭდ',earrings:'earring anting საყურ',pendants:'pendant necklace liontin kalung კულონ ყელსაბამ',
  bracelets:'bracelet gelang სამაჯურ',chains:'chain necklace rantai kalung ძეწკვ ყელსაბამ'};
const SEARCH_COLORS={Green:'green hijau მწვანე',Blue:'blue biru ლურჯ',Milky:'milky susu რძისფერ',Red:'red merah წითელ წითლ',
  Yellow:'yellow kuning ყვითელ ყვითლ',White:'white putih თეთრ',Turquoise:'turquoise pirus ფირუზ',Emerald:'emerald zamrud ზურმუხტ',
  Lemon:'lemon ლიმონ',Beige:'beige krem ბეჟ',Cognac:'cognac კონიაკ',Cherry:'cherry ceri ალუბ',Honey:'honey madu თაფლ',
  'Multi-color':'mix multicolor mosaic campuran ნაზავ'};
const SEARCH_WORDS={silver:'perak ვერცხლ',gold:'emas ოქრო',rose:'mawar ვარდისფერ',rhodium:'rodium როდიუმ',amber:'ქარვ'};
const SEARCH_STEMS=[['cat',SEARCH_CATS],['color',SEARCH_COLORS],['word',SEARCH_WORDS]]
  .flatMap(([type,map])=>Object.entries(map).flatMap(([v,stems])=>stems.split(' ').map(stem=>({type,v,stem}))));
const SEARCH_PREFIX_MIN=3;
function searchWords(t){return String(t||'').toLowerCase().replace(/multi-colou?r/g,'multicolor').replace(/putih susu/g,'susu').split(/[^\p{L}\p{N}]+/u).filter(Boolean);}
// One typed word → a test for a product. A whole known word is strict; a part of it also looks at the text.
function searchTest(w){
  const whole=SEARCH_STEMS.filter(s=>w.startsWith(s.stem));
  const hits=whole.length?whole:(w.length>=SEARCH_PREFIX_MIN?SEARCH_STEMS.filter(s=>s.stem.startsWith(w)):[]);
  return (p,words)=>hits.some(h=>h.type==='cat'?p.cat===h.v:h.type==='color'?colorOf(p)===h.v:words.includes(h.v))
    ||((!whole.length||whole.some(h=>h.type==='cat'&&h.stem==='necklace'))&&words.some(x=>x.startsWith(w)));
}
function searchProducts(list,q){
  const tests=searchWords(q).map(searchTest);
  if(!tests.length)return list;
  const run=withDesc=>list.filter(p=>{
    const words=searchWords([p.name,p.cat,p.material,...Object.values(p.props||{}),withDesc?p.desc:''].join(' '));
    return tests.every(t=>t(p,words));
  });
  const strict=run(false);
  return strict.length?strict:run(true); // descriptions only when nothing else matched
}
function metalOf(p){
  const m=((p.props&&p.props.Metal)||p.material||'').toLowerCase();
  return m.includes('rose')?'Rose Gold':(m.includes('gold')?'Gold-Plated':'Sterling Silver');
}
function priceBandOf(p){
  const v=Number(p.price)||0;
  const b=PRICE_BANDS.find(([,,lo,hi])=>v>=lo&&v<=hi);
  return b?b[0]:'';
}
function fillSelect(id,allLabel,entries,cur){
  const sel=document.getElementById(id);
  if(!sel)return;
  sel.innerHTML=`<option value="all">${allLabel}</option>`+entries.map(([v,l,n])=>`<option value="${v}">${l} (${n})</option>`).join('');
  sel.value=entries.some(([v])=>v===cur)?cur:'all';
}
function populateFacets(){
  const cc={},mc={},pc={};
  products.forEach(p=>{
    const c=colorOf(p);if(c)cc[c]=(cc[c]||0)+1;
    const m=metalOf(p);mc[m]=(mc[m]||0)+1;
    const b=priceBandOf(p);if(b)pc[b]=(pc[b]||0)+1;
  });
  fillSelect('cat-color','All Colors',Object.keys(cc).sort((a,b)=>cc[b]-cc[a]).map(k=>[k,k,cc[k]]),activeColor);
  fillSelect('cat-metal','All Metals',['Sterling Silver','Gold-Plated','Rose Gold'].filter(k=>mc[k]).map(k=>[k,k,mc[k]]),activeMetal);
  fillSelect('cat-price','All Prices',PRICE_BANDS.filter(([k])=>pc[k]).map(([k,l])=>[k,bandLabel(k,l),pc[k]]),activePrice);
}
function applyFacets(list){
  if(activeColor!=='all')list=list.filter(p=>colorOf(p)===activeColor);
  if(activeMetal!=='all')list=list.filter(p=>metalOf(p)===activeMetal);
  if(activePrice!=='all')list=list.filter(p=>priceBandOf(p)===activePrice);
  const clr=document.getElementById('cat-clear');
  if(clr)clr.hidden=activeColor==='all'&&activeMetal==='all'&&activePrice==='all'&&activeCollection==='all';
  return list;
}
function setColorF(v){activeColor=v;renderProducts();}
function setMetalF(v){activeMetal=v;renderProducts();}
function setPriceF(v){activePrice=v;renderProducts();}
function clearFilters(){
  activeColor=activeMetal=activePrice=activeCollection='all';
  ['cat-color','cat-metal','cat-price','cat-collection'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='all';});
  renderProducts();
}
// Curated collection pages (/collections/*) inject window.COLLECTION_IDS — an
// ordered id list. When present, the grid renders exactly that set (see renderProducts).
const collectionIds=Array.isArray(window.COLLECTION_IDS)?window.COLLECTION_IDS:null;
// SEO landings (#cat-hero: /amber/<color>, /amber, /rings…) ship a server-rendered grid
// with exactly their own pieces. Keep it instead of re-rendering the whole catalog.
const keepStaticGrid=!!(document.getElementById('cat-hero')&&!document.body.classList.contains('page-shop')&&!collectionIds
  &&!new URLSearchParams(location.search).get('cat')&&!new URLSearchParams(location.search).get('q')
  &&document.querySelector('#prod-grid > .pc'));
const staticGridHTML=keepStaticGrid?document.getElementById('prod-grid').innerHTML:'';

// Handle URL category params on page load
const urlParams=new URLSearchParams(window.location.search);
const catParam=urlParams.get('cat');
// Also detect category from clean path URLs: /rings, /earrings, /pendants, /bracelets, /chains
const pathCats=['rings','earrings','pendants','bracelets','chains'];
const pathCat=pathCats.find(c=>window.location.pathname==='/' + c)||null;
if(catParam){activeFilter=catParam;}
else if(pathCat){activeFilter=pathCat;}
const qParam=urlParams.get('q');
if(qParam){searchQuery=qParam.toLowerCase();}

// Highlight nav item matching current category
document.querySelectorAll('.nav-main .nl').forEach(a=>{
  a.classList.remove('act');
  if(catParam&&a.href.includes('cat='+catParam))a.classList.add('act');
});

// ── RENDER PRODUCTS ────────────────────────────────────────────────────────
function renderProducts(){
  const grid=document.getElementById('prod-grid');
  if(!grid)return;
  // Early calls (language/currency apply) before data arrives must not wipe server-rendered cards
  if(!productsLoaded&&grid.querySelector('.pc'))return;
  if(keepStaticGrid&&!showingWishlist&&!searchQuery){if(grid.innerHTML!==staticGridHTML)grid.innerHTML=staticGridHTML;return;}
  let list=showingWishlist
    ? products.filter(p=>wishlist.includes(p.id))
    : collectionIds
      ? collectionIds.map(id=>products.find(p=>p.id===id)).filter(Boolean)
      : (activeFilter==='all'?products:products.filter(p=>p.cat===activeFilter));
  if(searchQuery){
    list=searchProducts(list,searchQuery);
  }
  if(activeCollection!=='all'){
    list=list.filter(p=>(p.props&&p.props.Collection)===activeCollection);
  }
  list=applyFacets(list);
  list=sortList(list,activeSort);
  const listKey=[activeFilter,searchQuery,activeCollection,activeColor,activeMetal,activePrice,activeSort,showingWishlist].join('|');
  if(listKey!==lastListKey){shownCount=PAGE_SIZE;lastListKey=listKey;}
  const total=list.length;
  const cnt=document.getElementById('cat-count');
  if(cnt)cnt.textContent=list.length+(list.length===1?' piece':' pieces');
  if(!list.length){
    const m0=document.getElementById('cat-more');if(m0)m0.hidden=true;
    grid.innerHTML=`<div style="grid-column:1/-1;text-align:center;padding:60px;color:var(--stone);font-size:11px;letter-spacing:.15em">${showingWishlist?'YOUR WISHLIST IS EMPTY':'NO RESULTS FOUND'}</div>`;
    return;
  }
  const more=document.getElementById('cat-more');
  if(more){const rest=total-shownCount;more.hidden=rest<=0;more.textContent=rest>0?`Show more (${rest})`:'';}
  grid.innerHTML=list.slice(0,shownCount).map((p,i)=>{
    const b=p.soldOut?'<div class="pbadge sold-out">Out of stock</div>':p.badge?`<div class="pbadge ${p.badge}">${p.badge==='bestseller'?'Best Seller':p.badge==='limited'?'Limited':'New'}</div>`:'';
    const wish=`<button class="pc-wish${isWished(p.id)?' on':''}" data-id="${p.id}" aria-label="Add to wishlist" onclick="toggleWish(${p.id},event)"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg></button>`;
    const cam=``;
    const props=Object.entries(p.props||{}).slice(0,3).map(([k,v])=>
      `<div class="pc-xprop"><span class="pc-xpk">${k}</span><span class="pc-xpv">${k==='Stone'&&/amber/i.test(v)?v+' (toned)':v}</span></div>`).join('');
    const hasMulti=p.imgs&&p.imgs.length>1;
    const imgHtml=hasMulti
      ? `<div class="pc-slides">${p.imgs.map((src,si)=>`<img src="${wsrc(src)}"${mss(wsrc(src))} onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${src}'" alt="${p.name}" class="pcs${si===0?' active':''}" loading="${i<4&&si===0?'eager':'lazy'}"${i<2&&si===0?' fetchpriority="high"':''} width="400" height="400">`).join('')}</div><div class="pc-sdots">${p.imgs.map((_,si)=>`<span class="pc-sdot${si===0?' on':''}"></span>`).join('')}</div>`
      : `<img src="${wsrc(p.img)}"${mss(wsrc(p.img))} onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${p.img}'" alt="${p.name}" loading="${i<4?'eager':'lazy'}"${i<2?' fetchpriority="high"':''} width="400" height="400">`;
    return `<div class="pc pc-${p.cat} reveal" style="transition-delay:${(i%4)*.06}s"
      onmouseenter="hxOn(this)"
      onmouseleave="hxOff(this)">
      <div class="pc-inner" onclick="${p.slug?`location.href='/products/${p.slug}'`:`openDrawer(${p.id})`}">
        <div class="pc-img" style="position:relative">${b}${wish}${cam}${imgHtml}</div>
        <div class="pc-label">
          <span class="pcat">${p.cat.toUpperCase()}</span>
          <h3 class="pname">${p.name}</h3>
          <p class="pmaterial" title="${p.material}">${String(p.material||'').split(' · ').slice(0,2).join(' · ')}</p>
          <div class="pfoot"><span class="pprice">${window.formatPrice?window.formatPrice(p.price):'$'+p.price}</span></div>
        </div>
      </div>
      <div class="pc-xpanel" onclick="${p.slug?`location.href='/products/${p.slug}'`:`openDrawer(${p.id})`}">
        <span class="pc-xcat">${p.cat.toUpperCase()}</span>
        <h3 class="pc-xname">${p.name}</h3>
        <p class="pc-xmat">${p.material}</p>
        ${p.desc?`<p class="pc-xdesc">${p.desc}</p>`:''}
        <div>${props}</div>
        <div class="pc-xprice">${window.formatPrice?window.formatPrice(p.price):'$'+p.price}</div>
      </div>
    </div>`;
  }).join('');
  initReveal();
}

// ── FILTER FUNCTIONS ───────────────────────────────────────────────────────
function sf(cat,el){
  activeFilter=cat;
  document.querySelectorAll('.ftab').forEach(t=>t.classList.remove('act'));
  el.classList.add('act');
  const bc=document.getElementById('bc-cat');
  if(bc) bc.textContent=cat==='all'?'All Jewelry':cat.charAt(0).toUpperCase()+cat.slice(1);
  renderProducts();
}

function fac(cat){
  activeFilter=cat;
  document.querySelectorAll('.ftab').forEach((t,i)=>{
    const cats=['all','rings','earrings','pendants','bracelets','chains'];
    t.classList.toggle('act',cats[i]===cat);
  });
  s('catalog');
  setTimeout(renderProducts,300);
}

// ── SORT ──────────────────────────────────────────────────────────────────
// ponytail: deterministic copy-sort, original products order preserved as Featured (Airtable order).
function sortList(list,mode){
  const out=list.slice();
  if(mode==='price-asc')out.sort((a,b)=>(a.price||0)-(b.price||0));
  else if(mode==='price-desc')out.sort((a,b)=>(b.price||0)-(a.price||0));
  return out; // 'featured' = keep source order
}
function setSort(v){activeSort=v;renderProducts();}
function showMore(){shownCount+=PAGE_SIZE;renderProducts();}

// ── COLLECTION FILTER ──────────────────────────────────────────────────────
// ponytail: populate only collections present in loaded products, sorted by count desc.
function populateCollections(){
  const sel=document.getElementById('cat-collection');
  if(!sel)return;
  const counts={};
  products.forEach(p=>{const c=p.props&&p.props.Collection;if(c)counts[c]=(counts[c]||0)+1;});
  const names=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]||a.localeCompare(b));
  const cur=activeCollection;
  sel.innerHTML='<option value="all">All Collections</option>'+names.map(n=>`<option value="${n}">${n} (${counts[n]})</option>`).join('');
  sel.value=cur&&names.includes(cur)?cur:'all';
}
function setCollection(v){activeCollection=v;renderProducts();}

// ── SIZE SELECTOR ─────────────────────────────────────────────────────────
// Sizes come from the inventory sheet (p.sizes, scripts/import-sizes.py): only sizes we hold
// are clickable, the rest of the scale is shown as out of stock. Same tables as the product
// pages (scripts/generate-products.js sizeHTML) — keep in sync.
// Ring: inner diameter mm (RU sheet) -> US / EU (circumference mm).
const RING_SCALE=[['16','5.5','50'],['16.5','6','52'],['17','6.5','53'],['17.5','7.5','55'],
  ['18','8','57'],['18.5','8.5','58'],['19','9','60'],['19.5','9.5','61']];
const BRACELET_SCALE=[['15','XS'],['16','S'],['17','M'],['18','L'],['19','XL']];
const CHAIN_SCALE=['40','45','50','55','60'];
const SZ_OFF_TITLE='Out of stock';
function szBtn(value,label,title,on,sel){
  return `<button type="button" class="sz-btn${sel?' sel':''}" data-size="${value}"`+
    (on?` onclick="selSz(this)" title="${title}"`:` disabled aria-disabled="true" title="${SZ_OFF_TITLE}"`)+
    `>${label}</button>`;
}
function szOne(lbl,txt){
  return `<div class="d-size"><span class="d-size-lbl">${lbl}</span><span class="sz-onesize">${txt}</span></div>`;
}
function buildSizeSelector(p){
  const cat=p.cat||'';
  const props=p.props||{};
  const have=Array.isArray(p.sizes)?p.sizes:null;
  if(cat==='rings'){
    if(!have)return szOne('Size','Size on request');
    if(have.includes('adjustable'))return szOne('Size','Adjustable · One Size');
    const only=have.length===1?have[0]:null;
    const btns=RING_SCALE.map(([ru,us,eu])=>szBtn(`US ${us} · Ø ${ru} mm`,us,
      `EU ${eu} · Ø ${ru} mm`,have.includes(ru),ru===only)).join('');
    const o=only&&RING_SCALE.find(r=>r[0]===only);
    return `<div class="d-size">
      <div class="d-size-head"><span class="d-size-lbl">Ring Size <span style="color:var(--stone);font-size:8px">(US)</span></span><span class="d-size-eu" id="d-eu">${o?`EU ${o[2]} · Ø ${o[0]} mm`:''}</span></div>
      <div class="sz-btns">${btns}</div>
    </div>`;
  }
  if(cat==='bracelets'){
    if((props.Length||'').toLowerCase().includes('elastic'))return szOne('Size','One Size · Elastic Fit');
    if(!have)return szOne('Size','Size on request');
    const only=have.length===1?have[0]:null;
    const btns=BRACELET_SCALE.map(([cm,l])=>szBtn(`${l} · ${cm}cm`,`${l} · ${cm}cm`,'',
      have.includes(cm),cm===only)).join('');
    return `<div class="d-size"><span class="d-size-lbl">Bracelet Size</span><div class="sz-btns">${btns}</div></div>`;
  }
  if(cat==='chains'&&!have)return szOne('Length','Length on request');
  if(cat==='pendants'||cat==='necklaces'||cat==='chains'){
    // Pendants/necklaces: chain length is chosen at order. Chains: only lengths in stock.
    const m=(props.Chain||'').match(/(\d+)/);
    const def=cat==='chains'?(have.length===1?have[0]:''):(m?m[1]:'45');
    const btns=CHAIN_SCALE.map(cm=>szBtn(`${cm}cm`,`${cm}cm`,'',
      cat!=='chains'||have.includes(cm),cm===def)).join('');
    return `<div class="d-size">
      <div class="d-size-head"><span class="d-size-lbl">Chain Length</span><a class="d-size-guide" href="javascript:void(0)" title="40cm=choker 45cm=princess 50cm=matinee">ℹ Guide</a></div>
      <div class="sz-btns">${btns}</div>
    </div>`;
  }
  if(cat==='earrings')return szOne('Size','One Size · Fits All');
  return '';
}
function selSz(el){
  if(el.disabled)return;
  const wrap=el.closest('.sz-btns');
  wrap.querySelectorAll('.sz-btn').forEach(b=>b.classList.remove('sel'));
  const ds=el.closest('.d-size');if(ds)ds.classList.remove('d-size-need');
  el.classList.add('sel');
  // Ring: EU + inner diameter next to the label
  const eu=document.getElementById('d-eu');
  if(eu&&el.title&&el.title.startsWith('EU '))eu.textContent=el.title;
}
function getSelectedSize(){
  const sel=document.querySelector('#d-size .sz-btn.sel');
  return sel?(sel.dataset.size||sel.textContent.trim()):null;
}

// ── DRAWER ────────────────────────────────────────────────────────────────
function openDrawer(id){
  const p=products.find(x=>x.id===id);if(!p)return;
  drawerProductId=id;
  gaEvent('view_item',[gaItem(p)]);
  const cartBtn=document.getElementById('d-cart');
  if(cartBtn){
    const item=cart.find(x=>x.id===id);
    cartBtn.textContent=item?`In Cart (${item.qty||1}) — Add More`:'Add to Cart';
    cartBtn.classList.toggle('in-cart',!!item);
    cartBtn.disabled=false;
  }
  const imgs=p.imgs||[p.img];
  const dImgEl=document.getElementById('d-img');
  wimg(dImgEl,imgs[0]); if(dImgEl) dImgEl.alt=p.name;
  document.getElementById('d-cat').textContent=p.cat.toUpperCase();
  document.getElementById('d-name').textContent=p.name;
  document.getElementById('d-mat').textContent=p.material;
  document.getElementById('d-price').textContent=window.formatPrice?window.formatPrice(p.price):'$'+p.price;
  document.getElementById('d-desc').textContent=p.desc;
  document.getElementById('d-props').innerHTML=Object.entries(p.props||{}).map(([k,v])=>
    `<div class="d-prop"><span class="d-pk">${k}</span><span class="d-pv">${v}</span></div>`).join('');
  // Show "Request This Piece" only for sold-out / made-to-order items
  const reqBtn=document.getElementById('d-req');
  const soldOut=p.soldOut||p.badge==='sold-out'||p.badge==='made-to-order';
  if(reqBtn){
    reqBtn.style.display=soldOut?'':'none';
    reqBtn.onclick=()=>{closeDrawer();openReq(p.name)};
  }
  if(cartBtn) cartBtn.style.display=soldOut?'none':'';
  const gallery=document.getElementById('d-gallery');
  if(imgs.length>1){
    gallery.innerHTML=imgs.map((src,i)=>
      `<img class="d-thumb${i===0?' act':''}" src="${wsrc(src)}"${mss(wsrc(src),'80px')} onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${src}'" onclick="setDImg(this,'${src}')" alt="${p.name} thumbnail">`
    ).join('');
    gallery.style.display='flex';
  } else {
    gallery.innerHTML='';
    gallery.style.display='none';
  }
  const sizeEl=document.getElementById('d-size');
  if(sizeEl) sizeEl.innerHTML=buildSizeSelector(p);
  // You may also like — 3 pieces from the same category
  const rel=document.getElementById('d-related');
  if(rel){
    const others=products.filter(x=>x.cat===p.cat&&x.id!==id).slice(0,3);
    rel.innerHTML=others.length?`<h3 class="d-rel-h">You May Also Like</h3><div class="d-rel-grid">${others.map(o=>{
      const oi=(o.imgs&&o.imgs[0])||o.img;
      return `<a class="d-rel-card" href="#" onclick="openDrawer(${o.id});return false"><span class="d-rel-imgw"><img src="${wsrc(oi)}"${mss(wsrc(oi),'160px')} onerror="this.onerror=null;this.removeAttribute('srcset');this.src='${oi}'" alt="${o.name}" loading="lazy"></span><span class="d-rel-name">${o.name}</span><span class="d-rel-price">${window.formatPrice?window.formatPrice(o.price):'$'+o.price}</span></a>`;
    }).join('')}</div>`:'';
  }
  const sb=window.innerWidth-document.documentElement.clientWidth;
  document.body.style.paddingRight=sb+'px';
  document.body.style.overflow='hidden';
  document.getElementById('nav-shell').classList.add('nav-hidden');
  const panel = document.querySelector('.d-panel'); if(panel) panel.scrollTop = 0;
  document.getElementById('drawer').classList.add('open');
}
function setDImg(el,src){
  const dEl=document.getElementById('d-img');
  wimg(dEl,src);
  const p=products.find(x=>x.id===drawerProductId);
  if(dEl&&p) dEl.alt=p.name;
  document.querySelectorAll('.d-thumb').forEach(t=>t.classList.remove('act'));
  el.classList.add('act');
}
function closeDrawer(){
  document.getElementById('drawer').classList.remove('open');
  document.getElementById('nav-shell').classList.remove('nav-hidden');
  document.body.style.overflow='';
  document.body.style.paddingRight='';
}

// ── HOVER DETAIL ──────────────────────────────────────────────────────────
let hdTimer=null;
let slideTimer=null;
function hxOn(el){
  document.querySelectorAll('.pc').forEach(c=>{
    c.classList.remove('hx','hx-l');
    c.style.pointerEvents=c===el?'':'none';
  });
  const rect=el.getBoundingClientRect();
  const panelW=rect.width;
  el.classList.add('hx');
  if(rect.right+panelW+10>window.innerWidth) el.classList.add('hx-l');
  // auto-cycle card slides on hover
  clearInterval(slideTimer);
  const slides=el.querySelectorAll('.pcs');
  const dots=el.querySelectorAll('.pc-sdot');
  if(slides.length>1){
    let si=0;
    slideTimer=setInterval(()=>{
      slides[si].classList.remove('active');
      dots[si]&&dots[si].classList.remove('on');
      si=(si+1)%slides.length;
      slides[si].classList.add('active');
      dots[si]&&dots[si].classList.add('on');
    },1400);
  }
}
function hxOff(el){
  el.classList.remove('hx','hx-l');
  document.querySelectorAll('.pc').forEach(c=>c.style.pointerEvents='');
  clearInterval(slideTimer);slideTimer=null;
  // reset to first slide
  const slides=el.querySelectorAll('.pcs');
  const dots=el.querySelectorAll('.pc-sdot');
  slides.forEach((s,i)=>{s.classList.toggle('active',i===0);});
  dots.forEach((d,i)=>{d.classList.toggle('on',i===0);});
}

function showHD(id){
  clearTimeout(hdTimer);
  const p=products.find(x=>x.id===id);if(!p)return;
  const hdEl=document.getElementById('hd-img');
  wimg(hdEl,p.img); if(hdEl) hdEl.alt=p.name;
  document.getElementById('hd-cat').textContent=p.cat.toUpperCase();
  document.getElementById('hd-name').textContent=p.name;
  const mat=document.getElementById('hd-material');
  mat.textContent=p.material||'';mat.style.display=p.material?'':'none';
  const desc=document.getElementById('hd-desc');
  desc.textContent=p.desc||'';desc.style.display=p.desc?'':'none';
  document.getElementById('hd-price').textContent=window.formatPrice?window.formatPrice(p.price):'$'+p.price;
  document.getElementById('hd-props').innerHTML=Object.entries(p.props||{}).slice(0,4).map(([k,v])=>
    `<div class="hd-prop"><span class="hd-pk">${k}</span><span class="hd-pv">${v}</span></div>`).join('');
  document.getElementById('hover-detail').classList.add('show');
}
function hideHD(){
  hdTimer=setTimeout(()=>document.getElementById('hover-detail').classList.remove('show'),180);
}

// ── SHOP PAGE INIT ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded',()=>{
  const grid=document.getElementById('prod-grid');
  // Server-rendered cards stay until data arrives — wiping them to LOADING collapsed the grid (CLS 0.58)
  if(grid&&!keepStaticGrid&&!grid.querySelector('.pc')){
    grid.innerHTML='<div style="grid-column:1/-1;text-align:center;padding:60px;color:var(--gray);letter-spacing:.1em;font-size:12px">LOADING…</div>';
  }

  loadProducts().then(()=>{
    // Apply URL category filter after products load
    if(catParam){
      activeFilter=catParam;
      document.querySelectorAll('.ftab').forEach((t,i)=>{
        const cats=['all','rings','earrings','pendants','bracelets','chains'];
        t.classList.toggle('act',cats[i]===catParam);
      });
    }
    renderProducts();
    populateCollections();
    populateFacets();
    // Trigger reveal after load
    setTimeout(()=>{
      document.querySelectorAll('.reveal').forEach(el=>{
        el.classList.remove('pre');el.classList.add('on');
      });
    },2000);
  });

  const inp=document.querySelector('.nav-search-inp');
  if(inp){
    if(qParam)inp.value=qParam;
    // Category and collection pages show one part of the catalog: search there opens the full catalog.
    const inCatalog=/\/shop(\.html)?$/.test(location.pathname);
    if(!inCatalog)inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'&&inp.value.trim())location.href=LANG_BASE+'/shop?q='+encodeURIComponent(inp.value.trim());
    });
    else inp.addEventListener('input',e=>{
      searchQuery=e.target.value.trim().toLowerCase();
      renderProducts();
    });
    inp.addEventListener('keydown',e=>{
      if(e.key==='Escape'){inp.value='';if(inCatalog){searchQuery='';renderProducts();}}
    });
  }

  // Handle hash-based navigation
  if(window.location.hash){
    const hash=window.location.hash.replace('#','');
    const validCats=['rings','earrings','pendants','bracelets','chains'];
    if(validCats.includes(hash)){
      activeFilter=hash;
    }
  }
});
