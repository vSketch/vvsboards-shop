import { api, link, asset, esc, money, PREVIEW } from './api.js';
import { board, gear, isBoard, ARTS } from './art.js';
import { go, toast, reloadStore } from './app.js';

const $ = (s, el = document) => el.querySelector(s);
const CATS = { snowboards: 'Snowboards', bindings: 'Bindings', boots: 'Boots', accessories: 'Accessories', clothing: 'Clothing' };
const STATUS = { active: 'On sale', draft: 'Draft', archived: 'Archived' };
const ORDER = { paid: 'To ship', shipped: 'Shipped', refunded: 'Refunded' };
const pic = p => p.images.length ? `<img src="${esc(asset(p.images[0]))}" alt="">` : isBoard(p) ? board(p.art) : gear(p.art);
let root, me;

export async function admin(el, seg) {
  root = el;
  try {
    me = await api('GET', '/auth/me');
    if (!me) return signIn();
    const page = seg[0] || 'products';
    const fn = { products: seg[1] ? () => editor(seg[1]) : products, orders, team: me.role === 'owner' && team, store: me.role === 'owner' && settings }[page] || products;
    await fn();
  } catch (err) {
    if (err.status === 401) return signIn();
    root.innerHTML = `<div class="empty wrap"><p>${esc(err.message)}</p><a class="btn" href="${link('/admin')}">Back to products</a></div>`;
  }
}

function frame(page, title, action, body) {
  const tabs = [['products', 'Products'], ['orders', 'Orders'], ...(me.role === 'owner' ? [['team', 'Team'], ['store', 'Shop settings']] : [])];
  root.innerHTML = `<div class="adm"><div class="adm-top"><a href="${link('/')}" aria-label="Back to the shop"><svg><use href="#wm"/></svg></a>
      <nav aria-label="Admin">${tabs.map(([k, n]) => `<a href="${link('/admin/' + k)}" ${k === page ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
      <span class="who">${esc(me.email)}</span><button class="text-btn" id="out">Sign out</button></div>
    ${PREVIEW ? '<p class="adm-note">Preview: changes stay in this browser and no payment is taken.</p>' : ''}
    <div class="adm-head"><h1>${title}</h1>${action}</div><div class="adm-body">${body}</div></div>`;
  $('#out').onclick = async () => { await api('POST', '/auth/logout'); go('/admin'); };
}
// Runs a form or button action, shows the problem next to it, and stops double clicks.
async function act(btn, fn, errEl) {
  const label = btn.textContent; btn.disabled = true; if (errEl) errEl.textContent = '';
  try { return await fn(); }
  catch (err) { if (err.status === 401) { toast('You were signed out. Sign in again.'); return signIn(); } if (errEl) { errEl.textContent = err.message; errEl.scrollIntoView({ block: 'nearest' }); } else toast(err.message); }
  finally { btn.disabled = false; btn.textContent = label; }
}
function sure(btn, words, fn) {
  if (btn.dataset.sure) return act(btn, fn);
  const old = btn.textContent; btn.dataset.sure = 1; btn.textContent = words;
  setTimeout(() => { delete btn.dataset.sure; if (btn.isConnected) btn.textContent = old; }, 4000);
}

/* Sign in */
function signIn(email) {
  root.innerHTML = `<div class="gate"><a href="${link('/')}" aria-label="Back to the shop"><svg><use href="#wm"/></svg></a>
    <form><h1>${email ? 'Enter your code' : 'Team only'}</h1>
    <p>${email ? `If ${esc(email)} has access, a 6-digit code is on its way. It works for 10 minutes.` : 'Enter your email. If it has access, we\'ll send you a sign-in code.'}</p>
    ${email ? '<label>6-digit code<input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>' : `<label>Email<input id="email" type="email" autocomplete="email" required ${PREVIEW ? 'value="nineadvise@gmail.com"' : ''}></label>`}
    <p class="error" role="alert"></p><button class="btn">${email ? 'Sign in' : 'Send code'}</button>
    ${email ? '<button type="button" class="text-btn" id="again">Use a different email</button>' : ''}
    ${PREVIEW ? `<p class="note">${email ? 'Preview: no email is sent. The code is 111111.' : 'Preview: only nineadvise@gmail.com can get in, plus anyone you add under Team.'}</p>` : ''}</form></div>`;
  const form = $('form', root); $('input', form).focus();
  form.onsubmit = e => {
    e.preventDefault();
    act($('.btn', form), async () => {
      if (!email) { const v = $('#email').value.trim(); await api('POST', '/auth/request', { email: v }); return signIn(v); }
      await api('POST', '/auth/verify', { email, code: $('#code').value }); await admin(root, location.href.includes('orders') ? ['orders'] : []);
    }, $('.error', form));
  };
  if (email) $('#again').onclick = () => signIn();
}

/* Products */
async function products() {
  const [list, sum] = await Promise.all([api('GET', '/admin/products'), api('GET', '/admin/summary')]);
  const samples = list.filter(p => p.sample).length;
  const pay = { live: '', test: '<p class="adm-note">Stripe is in test mode, so no real money moves.</p>', off: PREVIEW ? '' : '<p class="adm-note">Payments are off. Add your Stripe key in Vercel to start selling.</p>' }[sum.payments];
  frame('products', 'Products', `<a class="btn" href="${link('/admin/products/new')}">Add product</a>`, `${pay}
    <dl class="figures"><div><dt>Sales, last 30 days</dt><dd>${money(sum.sales)}</dd></div><div><dt>Orders, last 30 days</dt><dd>${sum.orders}</dd></div><div><dt>Waiting to ship</dt><dd>${sum.toShip}</dd></div></dl>
    <div class="tools"><label class="sr" for="find">Find a product</label><input id="find" type="search" placeholder="Find a product"><label class="sr" for="cat">Category</label><select id="cat"><option value="">All categories</option>${Object.entries(CATS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
      ${samples ? `<button class="text-btn" id="samples">Delete the ${samples} sample products</button>` : ''}</div>
    <ul class="rows" id="rows"></ul>`);
  const draw = () => {
    const q = $('#find').value.toLowerCase(), c = $('#cat').value, l = list.filter(p => (!c || p.category === c) && p.name.toLowerCase().includes(q));
    $('#rows').innerHTML = l.map(p => { const n = p.variants.reduce((s, v) => s + v.stock, 0), low = p.variants.filter(v => v.stock <= 2).map(v => v.label); return `<li><a href="${link('/admin/products/' + p.id)}"><span class="thumb">${pic(p)}</span><span class="grow"><b>${esc(p.name)}</b><small>${CATS[p.category]}${p.sample ? ', sample' : ''}</small></span>
      <span class="stock"><b>${n} in stock</b><small>${low.length && n ? `Low: ${esc(low.join(', '))}` : ''}</small></span><span>${money(p.price)}</span><span class="pill ${p.status}">${STATUS[p.status]}</span></a></li>`; }).join('') || `<li class="none">${list.length ? 'No products match.' : 'No products yet. Add your first one.'}</li>`;
  };
  $('#find').oninput = $('#cat').onchange = draw; draw();
  if (samples) $('#samples').onclick = e => sure(e.target, 'Tap again to delete them for good', async () => { await api('DELETE', '/admin/samples'); await reloadStore(); toast('Sample products deleted.'); await products(); });
}

async function shrink(file) {
  let img; try { img = await createImageBitmap(file); } catch { throw new Error('That photo can\'t be opened. Use a JPG, PNG or WebP.'); }
  const max = PREVIEW ? 800 : 2000, k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const make = type => new Promise(r => c.toBlob(r, type, .86)), out = await make('image/webp');
  return out.type === 'image/webp' || out.size < 3e6 ? out : make('image/jpeg'); // Safari can't write WebP
}
async function editor(id) {
  const isNew = id === 'new';
  const p = isNew ? { name: '', category: 'snowboards', price: 0, description: '', specs: [['', '']], images: [], art: 'carve', status: 'draft', variants: [{ label: '', stock: 0 }] } : (await api('GET', '/admin/products')).find(x => x.id === Number(id));
  if (!p) throw new Error('That product no longer exists.');
  let images = [...p.images];
  const vRow = v => `<div class="vr" data-id="${v.id || ''}" data-was="${v.stock}"><input aria-label="Size" value="${esc(v.label)}" placeholder="156 or One size" maxlength="40"><input aria-label="Stock" type="number" min="0" step="1" inputmode="numeric" value="${v.stock}"><button type="button" class="text-btn" data-x>Remove</button></div>`;
  const sRow = s => `<div class="sr2"><input aria-label="Detail name" value="${esc(s[0])}" placeholder="Flex" maxlength="60"><input aria-label="Detail" value="${esc(s[1])}" placeholder="7 out of 10" maxlength="200"><button type="button" class="text-btn" data-x>Remove</button></div>`;
  frame('products', isNew ? 'Add product' : esc(p.name), `<a class="more" href="${link('/admin/products')}">All products</a>`, `<form class="edit" novalidate>
    <div class="edit-main">
      <label>Name<input id="p-name" value="${esc(p.name)}" maxlength="120"></label>
      <div class="two"><label>Category<select id="p-cat">${Object.entries(CATS).map(([k, n]) => `<option value="${k}" ${k === p.category ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Price in dollars<input id="p-price" inputmode="decimal" value="${p.price ? (p.price / 100).toFixed(2) : ''}" placeholder="549.00"></label></div>
      <label>Description<textarea id="p-desc" rows="4" maxlength="5000">${esc(p.description)}</textarea></label>
      <fieldset><legend>Sizes and stock</legend><div id="vs">${p.variants.map(vRow).join('')}</div><button type="button" class="text-btn" id="add-v">Add a size</button></fieldset>
      <fieldset><legend>Details</legend><div id="ss">${p.specs.map(sRow).join('')}</div><button type="button" class="text-btn" id="add-s">Add a detail</button></fieldset>
    </div>
    <div class="edit-side">
      <div class="preview" id="pv"></div>
      <fieldset><legend>Photos</legend><div id="imgs"></div><label class="file">Add photos<input id="p-file" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><p class="note">The first photo is the main one.</p></fieldset>
      <label id="art-l">Picture to use until you add photos<select id="p-art"></select></label>
      <label>Status<select id="p-status">${Object.entries(STATUS).map(([k, n]) => `<option value="${k}" ${k === p.status ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <p class="error" role="alert"></p><button class="btn" id="save">${isNew ? 'Add product' : 'Save changes'}</button>${isNew ? '' : '<button type="button" class="text-btn danger" id="del">Delete product</button>'}
    </div></form>`);
  const form = $('.edit'), err = $('.error', form), art = $('#p-art');
  const drawArt = keep => { const o = ARTS[$('#p-cat').value]; art.innerHTML = Object.entries(o).map(([k, n]) => `<option value="${k}" ${k === keep ? 'selected' : ''}>${n}</option>`).join(''); drawPv(); };
  const drawPv = () => {
    $('#pv').innerHTML = pic({ category: $('#p-cat').value, images, art: art.value }); $('#art-l').hidden = !!images.length;
    $('#imgs').innerHTML = images.map((u, i) => `<div class="im"><img src="${esc(asset(u))}" alt="Photo ${i + 1}">${i ? `<button type="button" class="text-btn" data-first="${i}">Make main</button>` : '<span>Main</span>'}<button type="button" class="text-btn" data-rm="${i}">Remove</button></div>`).join('');
  };
  drawArt(p.art); $('#p-cat').onchange = () => drawArt(); art.onchange = drawPv;
  form.addEventListener('click', e => {
    const t = e.target;
    if ('x' in t.dataset) t.parentElement.remove();
    if (t.dataset.rm) { images.splice(t.dataset.rm, 1); drawPv(); }
    if (t.dataset.first) { images.unshift(images.splice(t.dataset.first, 1)[0]); drawPv(); }
    if (t.id === 'add-v') { $('#vs').insertAdjacentHTML('beforeend', vRow({ label: '', stock: 0 })); $('#vs').lastElementChild.firstElementChild.focus(); }
    if (t.id === 'add-s') { $('#ss').insertAdjacentHTML('beforeend', sRow(['', ''])); $('#ss').lastElementChild.firstElementChild.focus(); }
    if (t.id === 'del') sure(t, 'Tap again to delete it for good', async () => { await api('DELETE', '/admin/products/' + id); await reloadStore(); toast('Product deleted.'); go('/admin/products'); });
  });
  $('#p-file').onchange = async e => {
    const files = [...e.target.files]; e.target.value = ''; err.textContent = ''; $('#save').disabled = true;
    try { for (const f of files) { images.push((await api('POST', '/admin/uploads', await shrink(f))).url); drawPv(); } }
    catch (x) { err.textContent = x.message; } finally { $('#save').disabled = false; }
  };
  form.onsubmit = e => {
    e.preventDefault();
    act($('#save'), async () => {
      const dollars = $('#p-price').value.replace(/[$,\s]/g, '');
      if (dollars && !/^\d+(\.\d{1,2})?$/.test(dollars)) throw new Error('Enter the price as a number, such as 549 or 549.00.');
      const body = {
        name: $('#p-name').value, category: $('#p-cat').value, price: Math.round(Number(dollars) * 100), description: $('#p-desc').value, status: $('#p-status').value, art: art.value, images,
        variants: [...$('#vs').children].map(r => ({ id: Number(r.dataset.id) || null, was: Number(r.dataset.was), label: r.children[0].value, stock: r.children[1].value === '' ? 0 : Number(r.children[1].value) })),
        specs: [...$('#ss').children].map(r => [r.children[0].value, r.children[1].value]),
      };
      const saved = await api(isNew ? 'POST' : 'PUT', '/admin/products' + (isNew ? '' : '/' + id), body);
      await reloadStore(); toast(saved.status === 'active' ? 'Saved. It\'s on sale now.' : 'Saved. It\'s hidden from the shop.'); go('/admin/products');
    }, err);
  };
}

/* Orders */
async function orders() {
  const list = await api('GET', '/admin/orders');
  frame('orders', 'Orders', '', `<ul class="orders">${list.map(o => { const a = o.address; return `<li data-o="${o.id}"><div class="o-top"><b>Order ${esc(o.number)}</b><span>${new Date(o.createdAt.replace(' ', 'T') + 'Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>${o.test ? '<span class="pill">Practice</span>' : ''}<span class="pill ${o.status}">${ORDER[o.status]}</span><b class="end">${money(o.total)}</b></div>
    <div class="o-mid"><ul>${o.items.map(i => `<li>${i.qty} × ${esc(i.name)}, ${esc(i.size)}</li>`).join('')}</ul><p>${esc(o.name || '')}<br>${esc(o.email || '')}${a ? `<br>${esc([a.line1, a.line2].filter(Boolean).join(', '))}<br>${esc([a.city, a.state, a.postal_code].filter(Boolean).join(' '))}` : ''}</p>
      ${o.status === 'refunded' ? '' : `<form><label>Tracking number<input id="t-${o.id}" value="${esc(o.tracking)}" maxlength="200"></label><button class="btn small">${o.status === 'paid' ? 'Mark as shipped' : 'Save tracking'}</button></form>`}</div></li>`; }).join('') || '<li class="none">No orders yet. They show up here as soon as someone pays.</li>'}</ul>`);
  root.querySelectorAll('[data-o] form').forEach(f => { f.onsubmit = e => { e.preventDefault(); act($('button', f), async () => { await api('PATCH', '/admin/orders/' + f.closest('[data-o]').dataset.o, { status: 'shipped', tracking: $('input', f).value }); toast('Order updated.'); await orders(); }); }; });
}

/* Team */
async function team() {
  const list = await api('GET', '/admin/team');
  frame('team', 'Team', '', `<p class="lead">Only these emails can sign in. Sellers manage products and orders. Owners can also change this list and the shop settings.</p>
    <ul class="rows people">${list.map(t => `<li><span class="grow"><b>${esc(t.email)}</b><small>${t.fixed ? 'Set on the server' : `Added by ${esc(t.addedBy)}`}</small></span><span class="pill">${t.role === 'owner' ? 'Owner' : 'Seller'}</span>${t.fixed || t.email === me.email ? '' : `<button class="text-btn danger" data-rm="${esc(t.email)}">Remove</button>`}</li>`).join('')}</ul>
    <form class="invite"><h2>Give someone access</h2><div class="two"><label>Email<input id="t-email" type="email" autocomplete="off" required></label><label>Role<select id="t-role"><option value="seller">Seller</option><option value="owner">Owner</option></select></label></div><p class="error" role="alert"></p><button class="btn">Give access</button></form>`);
  $('.invite').onsubmit = e => { e.preventDefault(); act($('.invite .btn'), async () => { const email = $('#t-email').value; await api('POST', '/admin/team', { email, role: $('#t-role').value }); toast(`${email} can sign in now.`); await team(); }, $('.invite .error')); };
  root.querySelectorAll('[data-rm]').forEach(b => { b.onclick = () => sure(b, 'Tap again to remove', async () => { await api('DELETE', '/admin/team/' + encodeURIComponent(b.dataset.rm)); toast('Access removed.'); await team(); }); });
}

/* Settings */
async function settings() {
  const s = await api('GET', '/admin/settings');
  const area = (id, name, v) => `<label>${name}<textarea id="${id}" rows="4">${esc(v)}</textarea></label>`;
  frame('store', 'Shop settings', '', `<form class="set"><label>Bar at the top of every page<input id="s-ann" value="${esc(s.announcement)}"></label>
    <div class="two"><label>Free shipping over, in dollars<input id="s-free" inputmode="decimal" value="${s.freeShippingOver / 100}"></label><label>Shipping below that, in dollars<input id="s-flat" inputmode="decimal" value="${s.flatShipping / 100}"></label></div>
    <label>Contact email<input id="s-mail" type="email" value="${esc(s.contactEmail)}"></label>${area('s-ship', 'Shipping policy', s.shippingPolicy)}${area('s-ret', 'Returns policy', s.returnsPolicy)}${area('s-priv', 'Privacy policy', s.privacyPolicy)}
    <p class="error" role="alert"></p><button class="btn">Save settings</button></form>`);
  $('.set').onsubmit = e => { e.preventDefault(); act($('.set .btn'), async () => {
    const c = id => { const v = $(id).value.trim(); if (!/^\d+(\.\d{1,2})?$/.test(v)) throw new Error('Enter shipping amounts as numbers, such as 150 or 12.50.'); return Math.round(v * 100); };
    await api('PUT', '/admin/settings', { announcement: $('#s-ann').value, freeShippingOver: c('#s-free'), flatShipping: c('#s-flat'), contactEmail: $('#s-mail').value, shippingPolicy: $('#s-ship').value, returnsPolicy: $('#s-ret').value, privacyPolicy: $('#s-priv').value });
    await reloadStore(); toast('Settings saved.');
  }, $('.set .error')); };
}
