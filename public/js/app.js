import { api, link, currentPath, asset, esc, money, PREVIEW } from './api.js';
import { board, gear, isBoard, scenes, byDesign, turns, colors, colorOf, extra } from './art.js';
import { snow } from './snow.js';

const $ = (s, el = document) => el.querySelector(s);
const main = $('#main'), cartEl = $('#cart'), menuEl = $('#menu');
const CATS = [['snowboards', 'Snowboards'], ['bindings', '[Bindings]'], ['boots', 'Boots'], ['accessories', '[Accessories]'], ['clothing', 'Clothing']];
const plain = c => c.replace(/[[\]]/g, '');
let store = { settings: {}, products: [] }, cleanup = null;

export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500);
}
export async function reloadStore() { store = await api('GET', '/store'); }
export const go = path => { if (PREVIEW) { if (location.hash === link(path)) render(); else location.hash = link(path); } else { history.pushState(null, '', path); render(); } };

/* Cart */
let cart = [];
try { cart = JSON.parse(localStorage.getItem('vvs-cart')) || []; } catch { /* storage is off */ }
const saveCart = () => { try { localStorage.setItem('vvs-cart', JSON.stringify(cart)); } catch { /* storage is off */ } };
function cartLines() {
  const found = [];
  for (const c of cart) for (const p of store.products) { const v = p.variants.find(v => v.id === c.v); if (v) found.push({ p, v, qty: Math.min(c.q, Math.max(v.stock, 0)) }); }
  return found;
}
const count = () => cartLines().reduce((n, l) => n + l.qty, 0);
function setQty(id, q) {
  cart = q > 0 ? (cart.some(c => c.v === id) ? cart.map(c => c.v === id ? { ...c, q } : c) : [...cart, { v: id, q }]) : cart.filter(c => c.v !== id);
  saveCart(); drawCart(); document.querySelectorAll('.cart-n').forEach(e => { e.textContent = count(); });
}
function drawCart(error = '') {
  const lines = cartLines(), sub = lines.reduce((n, l) => n + l.p.price * l.qty, 0), { freeShippingOver: free, flatShipping: flat } = store.settings;
  const ship = sub >= free ? 0 : flat;
  cartEl.innerHTML = `
    <div class="drawer-head"><h2>Cart</h2><button class="text-btn" data-close>Close</button></div>
    ${lines.length ? `
      <ul class="lines">${lines.map(({ p, v, qty }) => `<li>
        <a href="${link('/product/' + p.slug)}" class="thumb" tabindex="-1" aria-hidden="true">${pic(p)}</a>
        <div><a href="${link('/product/' + p.slug)}"><b>${esc(p.name)}</b></a><span>${esc(v.label)}</span>
          ${qty ? `<div class="qty"><button data-q="${v.id},${qty - 1}" aria-label="One less ${esc(p.name)}">&minus;</button><span>${qty}</span><button data-q="${v.id},${qty + 1}" ${qty >= v.stock || qty >= 20 ? 'disabled' : ''} aria-label="One more ${esc(p.name)}">+</button></div>` : `<div class="qty sold">Sold out <button class="text-btn" data-q="${v.id},0">Remove</button></div>`}</div>
        <b>${money(p.price * qty)}</b></li>`).join('')}</ul>
      <div class="totals">
        <p class="${ship ? '' : 'yes'}">${ship ? `${money(free - sub)} more and shipping is free.` : 'Your order ships free.'}</p>
        <div class="bar"><i style="width:${free ? Math.min(100, sub / free * 100) : 100}%"></i></div>
        <dl><dt>Subtotal</dt><dd>${money(sub)}</dd><dt>Shipping</dt><dd>${ship ? money(ship) : 'Free'}</dd><dt><b>Total before tax</b></dt><dd><b>${money(sub + ship)}</b></dd></dl>
        <p class="error" role="alert">${esc(error)}</p>
        <button class="btn" id="pay" ${sub ? '' : 'disabled'}>Check out</button>
        ${PREVIEW ? '<p class="note">Preview: this places a practice order. No payment is taken.</p>' : ''}
      </div>` : `<div class="empty"><p>Nothing in here yet.</p><a class="btn" href="${link('/snowboards')}">See the boards</a></div>`}`;
}
cartEl.addEventListener('click', async e => {
  const q = e.target.closest('[data-q]');
  if (q) { const [id, n] = q.dataset.q.split(',').map(Number); setQty(id, n); ($(`[data-q^="${id},"]`, cartEl) || $('[data-close]', cartEl)).focus(); }
  if (e.target.id === 'pay') {
    const btn = e.target; btn.disabled = true; btn.textContent = 'Opening checkout';
    try {
      const { url } = await api('POST', '/checkout', { items: cartLines().filter(l => l.qty).map(l => ({ variantId: l.v.id, qty: l.qty })) });
      if (url.startsWith('/')) { cartEl.close(); go(url); } else location.href = url;
    } catch (err) { await reloadStore().catch(() => {}); drawCart(err.message); }
  }
});
for (const d of [cartEl, menuEl]) d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]') || e.target.closest('a[href]')) d.close(); });
document.addEventListener('click', e => {
  if (e.target.closest('[data-cart]')) { drawCart(); cartEl.showModal(); }
  if (e.target.closest('[data-menu]')) menuEl.showModal();
  if (e.target.closest('.skip')) { e.preventDefault(); main.focus(); return; }
  const a = e.target.closest('a[href^="/"]');
  if (a && !PREVIEW && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0 && !a.target) { e.preventDefault(); go(a.getAttribute('href')); }
  else if (a === null && PREVIEW) { const h = e.target.closest('a[href^="#"]'); if (h && h.getAttribute('href') === (location.hash || '#home')) render(); }
});

/* Shared pieces */
const pic = p => p.images.length ? `<img src="${esc(asset(p.images[0]))}" alt="" loading="lazy">` : isBoard(p) ? board(p.art) : gear(p.art);
const left = p => p.variants.reduce((n, v) => n + v.stock, 0);
const badge = p => left(p) ? '' : '<span class="tag">Sold out</span>';
const card = p => `<a class="card" href="${link('/product/' + p.slug)}"><div class="shot">${pic(p)}${badge(p)}</div><div class="cap"><b>${esc(p.name)}</b><span>${money(p.price)}</span></div></a>`;
const hung = p => `<a class="hung" href="${link('/product/' + p.slug)}">
  <div class="spin">${p.images.length ? `<img src="${esc(asset(p.images[0]))}" alt="">` : `<div class="face">${board(p.art)}</div><div class="face back">${board(p.art, 'base')}</div>`}</div>
  <div class="cap"><b>${esc(p.name)}</b><span>${left(p) ? money(p.price) : 'Sold out'}</span></div></a>`;
const rack = list => `<div class="rack" tabindex="0" role="group" aria-label="Snowboards, scroll sideways">${list.map(hung).join('')}</div>`;
const sampleNote = list => list.some(p => p.sample) ? '<p class="note wrap">These are sample products with made-up names, specs and prices.</p>' : '';

const header = home => {
  const s = store.settings, here = currentPath();
  return `<div class="announce">${esc(s.announcement)} <a href="${link('/policies')}">Read more ↗</a></div>
  <header class="${home ? 'over' : ''}">
    <a class="home" href="${link('/')}" ${home ? '' : 'aria-label="vvsboards home"'}>${home ? 'vvsboards' : '<svg><use href="#wm"/></svg>'}</a>
    <nav aria-label="Shop">${CATS.map(([c, n]) => `<a href="${link('/' + c)}" ${here === '/' + c ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
    <span class="mail"><a href="mailto:${esc(s.contactEmail)}">${esc(s.contactEmail)}</a> — 11.27</span>
    <button data-cart>Cart <span class="cart-n">${count()}</span></button>
    <button class="menu-btn" data-menu>Menu</button>
  </header>`;
};
const footer = () => `<footer><div class="foot-a">
    <div><a href="${link('/')}"><b>vvsboards</b></a><p>Independent snow equipment<br>for independent lines.</p><p>USA</p></div>
    <div class="foot-links"><a href="${link('/shop')}">Shop</a><a href="mailto:${esc(store.settings.contactEmail)}">Contact</a><a href="${link('/admin')}">Admin</a></div></div>
  <div class="foot-b"><span>© 2026 VVS Co.</span><a href="${link('/policies')}">Policies</a><span>WIP by MMG</span></div></footer>`;

/* Pages */
const boards = () => store.products.filter(p => p.category === 'snowboards').sort(byDesign);
function home() {
  main.innerHTML = `
    <section class="hero"><h1 class="sr">vvsboards</h1>
      ${PREVIEW ? `<img src="${asset('/images/hero.jpg')}" alt="A snowboarder dropping off a snow-covered cliff">` : `<video autoplay muted loop playsinline poster="/images/hero.jpg" src="/images/hero.mp4" aria-label="A snowboarder riding deep snow between trees"></video>`}
      <svg class="wordmark" aria-hidden="true"><use href="#wm"/></svg></section>
    <section class="field"><canvas aria-hidden="true"></canvas><div class="rider" aria-hidden="true">${board('carve', 'top', true)}</div>
      <div class="field-in"><div class="approach"><p class="label">The VVS approach</p>
        <p>We make the things we want to ride. Less issues, better materials, thoughtful details — all designed to glide beneath you when it matters most.</p></div>
        <h2 class="duo">Equipment for the <span>unreasonable line.</span></h2>
        <p class="hint">That's your board. Move across the snow to carve. <button class="text-btn">Fresh snow</button></p></div></section>
    ${boards().length ? `<section class="wall"><div class="wall-head"><h2>Snowboards</h2><a class="more" href="${link('/snowboards')}">See all ${boards().length}</a></div>${rack(boards().slice(0, 6))}</section>` : ''}
    <section class="index">${CATS.filter(([c]) => c !== 'snowboards').map(([c, n]) => { const l = store.products.filter(p => p.category === c); return `<a href="${link('/' + c)}"><span>${n}</span><i class="peek">${l.slice(0, 2).map(pic).join('')}</i><small>${l.length || 'Soon'}</small></a>`; }).join('')}</section>
    ${sampleNote(store.products)}
    <section class="mind"><div><p class="label">We made this</p><h2 class="duo">Snow is a <span>state of mind.</span></h2><a class="more" href="${link('/shop')}">Shop everything ↗</a></div>
      <div class="vvs" aria-hidden="true">VVS<small>Field<br>tested<br>guaranteed</small></div></section>`;
  cleanup = snow($('.field'));
  const v = $('.hero video'); if (v && matchMedia('(prefers-reduced-motion: reduce)').matches) { v.autoplay = false; v.pause(); }
}
function list(cat) {
  const l = cat ? store.products.filter(p => p.category === cat) : store.products;
  const name = cat ? CATS.find(c => c[0] === cat)[1] : 'Everything';
  main.innerHTML = `<section class="page-head"><h1>${name}</h1><p>${l.length} ${l.length === 1 ? 'product' : 'products'}</p></section>
    ${!l.length ? `<div class="empty wrap"><p>Nothing here yet. Email ${esc(store.settings.contactEmail)} to hear when it lands.</p><a class="btn" href="${link('/shop')}">Shop everything</a></div>`
      : cat === 'snowboards' ? `<section class="wall">${rack(boards())}</section>` : `${cat ? '' : `<section class="wall">${rack(boards())}</section>`}<section class="grid">${l.filter(p => cat || p.category !== 'snowboards').map(card).join('')}</section>`}${sampleNote(l)}`;
}
function product(slug) {
  const p = store.products.find(p => p.slug === slug);
  if (!p) return missing('That product isn\'t here any more.');
  const stock = left(p), single = p.variants.length === 1;
  const tones = colors(p, store.products), match = x => colorOf(x) === colorOf(p) ? 0 : 1;
  const more = store.products.filter(x => x !== p && x.category === p.category && !tones.includes(x)).sort((a, b) => match(a) - match(b)).slice(0, 3);
  main.innerHTML = `<article class="product"><div class="stage ${isBoard(p) ? 'is-board' : ''}">
      ${isBoard(p) ? `<div class="spin big" tabindex="0" role="img" aria-label="${esc(p.name)}, top and base. Drag or use the arrow keys to turn it."><div class="face">${board(p.art, 'top', true)}</div><div class="face back">${board(p.art, 'base', true)}</div></div><p class="hint">Drag to turn it over</p>`
        : p.images.length ? `<div class="shots">${p.images.map((u, i) => `<img src="${esc(asset(u))}" alt="${esc(p.name)}, photo ${i + 1}">`).join('')}</div>` : turns(p) ? `<div class="spin big wide" tabindex="0" role="img" aria-label="${esc(p.name)}, front and back. Drag or use the arrow keys to turn it."><div class="face">${gear(p.art, true, 'front')}</div><div class="face back">${gear(p.art, true, 'back')}</div></div><p class="hint">Drag to see the back</p>`
          : `${gear(p.art, true)}<p class="hint">Rendered picture</p>`}</div>
    <div class="buy"><a class="crumb" href="${link('/' + p.category)}">${plain(CATS.find(c => c[0] === p.category)[1])}</a><h1>${esc(p.name)}</h1><p class="price">${money(p.price)}</p>
      <p class="desc">${esc(p.description)}</p>
      ${tones.length > 1 ? `<nav class="tones" aria-label="Color"><b>Color</b><div>${tones.map(t => `<a href="${link('/product/' + t.slug)}" ${t === p ? 'aria-current="true"' : ''}><i class="${colorOf(t).toLowerCase()}"></i>${colorOf(t)}</a>`).join('')}</div></nav>` : ''}
      <form><fieldset><legend>${p.category === 'snowboards' ? 'Length in cm' : 'Size'}</legend><div class="sizes">${p.variants.map(v => `<label><input type="radio" name="v" value="${v.id}" ${v.stock ? '' : 'disabled'} ${single && v.stock ? 'checked' : ''}><span>${esc(v.label)}</span></label>`).join('')}</div></fieldset>
        <p class="avail" aria-live="polite"></p><button class="btn" ${stock ? '' : 'disabled'}>${stock ? 'Add to cart' : 'Sold out'}</button></form>
      ${p.specs.length ? `<table class="specs"><tbody>${p.specs.map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${p.sample ? '<p class="note">Sample product. The name, specs and price are made up.</p>' : ''}</div></article>
    ${isBoard(p) ? `<figure class="scene">${scenes(p.art).map(s => `<img ${s.square ? 'class="square" width="1200" height="1200"' : 'width="1400" height="1050"'} src="${s.src}" loading="lazy" alt="${s.src.includes('glow') ? `The ${esc(p.name)} drawn as a glowing mesh` : `The ${esc(p.name)} standing in fresh snow, top and base`}">`).join('')}<figcaption>Rendered picture. The finished board may look a little different.${scenes(p.art).some(s => s.square) ? ' Bindings not included.' : ''}</figcaption></figure>` : ''}
    ${extra(p) ? `<figure class="scene"><img class="square" width="1200" height="1200" src="${extra(p).src}" loading="lazy" alt="${extra(p).alt}"><figcaption>${extra(p).note}</figcaption></figure>` : ''}
    ${more.length ? `<section class="also"><h2>More ${plain(CATS.find(c => c[0] === p.category)[1])}</h2><div class="grid">${more.map(card).join('')}</div></section>` : ''}`;
  const form = $('form', main), avail = $('.avail', main);
  form.addEventListener('change', () => { const v = p.variants.find(v => v.id === Number(form.v.value)); avail.textContent = v && v.stock <= 3 ? `Only ${v.stock} left in ${v.label}.` : 'In stock.'; });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = p.variants.find(v => v.id === Number(new FormData(form).get('v')));
    if (!v) { avail.textContent = 'Choose a size first.'; $('input:enabled', form)?.focus(); return; }
    const have = cart.find(c => c.v === v.id)?.q || 0;
    if (have >= Math.min(v.stock, 20)) { avail.textContent = `You already have all ${v.stock} we've got in ${v.label}.`; return; }
    setQty(v.id, have + 1); cartEl.showModal();
  });
  const spin = $('.spin.big', main); if (spin) turntable(spin);
}
function turntable(el) {
  const rest0 = el.classList.contains('wide') ? -10 : -24; let a = rest0, vel = 0, from = null, raf = 0; const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = () => { el.style.transform = `rotateY(${a}deg)`; };
  const coast = () => { raf = 0; if (from !== null) return; const rest = Math.round(a / 180) * 180 + (Math.abs(vel) > .5 ? 0 : rest0); a += vel; vel *= .94; if (Math.abs(vel) < 1) { a += (rest - a) * .08; if (Math.abs(rest - a) < .1) return draw(); } draw(); raf = requestAnimationFrame(coast); };
  el.addEventListener('pointerdown', e => { from = e.clientX; vel = 0; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (from === null) return; vel = (e.clientX - from) * .6; a += vel; from = e.clientX; draw(); });
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, () => { from = null; if (still) return; if (!raf) raf = requestAnimationFrame(coast); });
  el.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); a += e.key === 'ArrowRight' ? 30 : -30; draw(); } });
  draw();
}
function policies() {
  const s = store.settings;
  main.innerHTML = `<section class="page-head"><h1>Policies</h1></section><section class="policies">${[['Shipping', s.shippingPolicy], ['Returns', s.returnsPolicy], ['Privacy', s.privacyPolicy]].map(([h, t]) => `<div><h2>${h}</h2><p>${esc(t)}</p></div>`).join('')}</section>`;
}
async function order(token) {
  main.innerHTML = '<section class="page-head"><h1>One second</h1></section>';
  try {
    const o = await api('GET', '/orders/' + encodeURIComponent(token));
    if (['paid', 'shipped'].includes(o.status)) { cart = []; saveCart(); $('.cart-n').textContent = 0; await reloadStore(); }
    const words = { paid: ['It\'s yours', 'We\'ve got your order and we\'ll email you when it ships.'], shipped: ['On its way', o.tracking ? `Tracking: ${o.tracking}` : 'Your order has shipped.'], pending: ['Payment not finished', 'Your payment hasn\'t come through yet. If you just paid, refresh this page in a minute.'], expired: ['Order not placed', 'Checkout timed out and you weren\'t charged.'], refunded: ['Refunded', 'This order was refunded to your card.'] }[o.status];
    main.innerHTML = `<section class="page-head"><h1>${words[0]}</h1><p>Order ${esc(o.number)}</p></section><section class="receipt"><p>${esc(words[1])}</p>${o.test ? '<p class="note">Practice order. No money moved.</p>' : ''}
      <ul class="lines">${o.items.map(i => `<li><div><b>${esc(i.name)}</b><span>${esc(i.size)}, quantity ${i.qty}</span></div><b>${money(i.price * i.qty)}</b></li>`).join('')}</ul>
      <dl><dt>Subtotal</dt><dd>${money(o.subtotal)}</dd><dt>Shipping</dt><dd>${o.shipping ? money(o.shipping) : 'Free'}</dd>${o.tax ? `<dt>Tax</dt><dd>${money(o.tax)}</dd>` : ''}<dt><b>Total</b></dt><dd><b>${money(o.total)}</b></dd></dl><a class="btn" href="${link('/shop')}">Keep shopping</a></section>`;
  } catch (err) { missing(err.message); }
}
function missing(msg = 'That page doesn\'t exist.') { main.innerHTML = `<section class="page-head"><h1>Off the map</h1></section><div class="empty wrap"><p>${esc(msg)}</p><a class="btn" href="${link('/')}">Back to the start</a></div>`; }

let last;
async function render() {
  cleanup?.(); cleanup = null;
  const path = currentPath(), seg = path.split('/').filter(Boolean), admin = seg[0] === 'admin';
  if (cartEl.open) cartEl.close(); if (menuEl.open) menuEl.close();
  document.body.classList.toggle('in-admin', admin);
  if (admin) {
    $('#top').innerHTML = $('#foot').innerHTML = '';
    const m = await import('./admin.js'); await m.admin(main, seg.slice(1));
  } else {
    $('#top').innerHTML = header(path === '/'); $('#foot').innerHTML = footer();
    menuEl.innerHTML = `<div class="drawer-head"><svg class="menu-logo" aria-hidden="true"><use href="#wm"/></svg><button class="text-btn" data-close>Close</button></div><nav aria-label="Menu">${CATS.map(([c, n]) => `<a href="${link('/' + c)}">${n}</a>`).join('')}</nav><a href="mailto:${esc(store.settings.contactEmail)}">${esc(store.settings.contactEmail)}</a>`;
    if (path === '/') home();
    else if (path === '/shop') list();
    else if (CATS.some(c => path === '/' + c[0])) list(seg[0]);
    else if (seg[0] === 'product' && seg.length === 2) product(seg[1]);
    else if (path === '/policies') policies();
    else if (seg[0] === 'order' && seg.length === 2) await order(seg[1]);
    else missing();
  }
  if (last !== undefined && last !== path) {
    scrollTo(0, 0); main.focus({ preventScroll: true });
    if (!PREVIEW) document.title = path === '/' ? 'VVSBOARDS' : `${$('h1', main)?.textContent || 'Shop'} | VVSBOARDS`;
  }
  last = path;
}
addEventListener(PREVIEW ? 'hashchange' : 'popstate', render);
// Not awaited at the top level: admin.js imports this file, so the two would wait on each other forever.
(async () => {
  try {
    await reloadStore(); await render();
    if (!PREVIEW && new URLSearchParams(location.search).get('cart') === 'open') { history.replaceState(null, '', '/'); drawCart(); cartEl.showModal(); }
  } catch (err) { console.error(err); main.innerHTML = '<div class="empty wrap"><p>The shop didn\'t load. Refresh the page to try again.</p></div>'; }
})();
