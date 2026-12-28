// Stands in for the server in the shareable preview. Same requests and answers, kept in this browser.
import { samples } from './samples.js';
const KEY = 'vvs-preview-2', OWNER = 'nineadvise@gmail.com';
const fail = (m, status = 400) => { throw Object.assign(new Error(m), { status }); };
const fresh = () => ({
  next: 100, user: null, pending: null, orders: [], team: [],
  settings: { announcement: 'Free shipping on orders over $150', contactEmail: OWNER, freeShippingOver: 15000, flatShipping: 1500,
    shippingPolicy: 'Orders over $150 ship free. Smaller orders pay one flat rate, shown at checkout before you pay. We ship within the USA.',
    returnsPolicy: 'Email nineadvise@gmail.com with your order number and we will sort it out with you.',
    privacyPolicy: 'We keep your name, email, address and order so we can ship it to you. Card details go straight to Stripe, our payment provider. We never see or store them.' },
  products: samples.map((p, i) => ({ ...p, id: i + 1, slug: slug(p.name), images: [], status: 'active', sample: true, variants: p.variants.map((v, j) => ({ id: (i + 1) * 100 + j, ...v })) })),
});
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'product';
let s = fresh();
try { s = JSON.parse(localStorage.getItem(KEY)) || s; } catch { /* storage is off */ }
// Previews saved before the main email changed.
const OLD = 'md@vvsboards.com';
for (const k of ['contactEmail', 'returnsPolicy']) s.settings[k] = s.settings[k].replaceAll(OLD, OWNER);
if (s.user === OLD) s.user = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full or off: still works until the page closes */ } };
const copy = v => JSON.parse(JSON.stringify(v ?? null));
const role = e => e === OWNER ? 'owner' : s.team.find(t => t.email === e)?.role;
const me = () => s.user && role(s.user) ? { email: s.user, role: role(s.user) } : null;
const teamList = () => [{ email: OWNER, role: 'owner', fixed: true }, ...s.team];

function saveProduct(id, b) {
  const name = b.name.trim();
  if (!name) fail('Give the product a name.');
  if (b.status === 'active' && b.price < 50) fail('Set a price of at least $0.50 before you put it on sale.');
  if (!b.variants.length) fail('Add at least one size. Use "One size" if it only comes in one.');
  if (b.variants.some(v => !Number.isInteger(v.stock) || v.stock < 0)) fail('Stock must be a whole number, 0 or more.');
  const variants = b.variants.map(v => ({ id: v.id || ++s.next * 100, label: v.label.trim() || 'One size', stock: v.stock }));
  if (new Set(variants.map(v => v.label.toLowerCase())).size !== variants.length) fail('Two sizes have the same name.');
  const old = s.products.find(p => p.id === id);
  let sl = old?.slug || slug(name); if (!old) for (let n = 2, base = sl; s.products.some(p => p.slug === sl); n++) sl = `${base}-${n}`;
  const p = { id: id || ++s.next, slug: sl, name, category: b.category, price: b.price, description: b.description.trim(), specs: b.specs.filter(x => x[0].trim() && x[1].trim()), images: b.images, art: b.art, status: b.status, sample: false, variants };
  if (old) s.products[s.products.indexOf(old)] = p; else s.products.push(p);
  return p;
}
const readFile = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('That photo can\'t be opened.')); r.readAsDataURL(f); });

export async function handle(method, path, body) {
  const out = await route(method, path, body); save(); return copy(out);
}
async function route(method, path, b) {
  const [, a, x, y] = path.split('/').map(decodeURIComponent), at = method + ' ' + a + (x ? '/' + x : '');
  if (at === 'GET store') return { settings: s.settings, products: s.products.filter(p => p.status === 'active') };
  if (at === 'POST checkout') {
    const items = b.items.map(i => { for (const p of s.products) { const v = p.variants.find(v => v.id === i.variantId); if (v && p.status === 'active') { if (v.stock < i.qty) fail(v.stock ? `Only ${v.stock} left of ${p.name}, ${v.label}.` : `${p.name}, ${v.label} just sold out.`, 409); return { v, qty: i.qty, name: p.name, size: v.label, price: p.price }; } } return fail('Something in your cart is no longer for sale. Remove it and try again.', 409); });
    if (!items.length) fail('Your cart is empty.');
    items.forEach(i => { i.v.stock -= i.qty; });
    const subtotal = items.reduce((n, i) => n + i.price * i.qty, 0), shipping = subtotal >= s.settings.freeShippingOver ? 0 : s.settings.flatShipping, id = s.orders.length + 1;
    s.orders.unshift({ id, number: `VVS-${1000 + id}`, token: 'practice-' + id, status: 'paid', test: true, email: 'practice@example.com', name: 'Practice order', address: null, items: items.map(({ v, ...i }) => i), subtotal, shipping, tax: 0, total: subtotal + shipping, tracking: '', createdAt: new Date().toISOString().slice(0, 19).replace('T', ' ') });
    return { url: '/order/practice-' + id };
  }
  if (a === 'orders') return s.orders.find(o => o.token === x) || fail('We can\'t find that order.', 404);
  if (at === 'GET auth/me') return me();
  if (at === 'POST auth/request') { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim())) fail('Enter a full email address.'); s.pending = b.email.trim().toLowerCase(); return { ok: true }; }
  if (at === 'POST auth/verify') { if (b.code.replace(/\D/g, '') !== '111111' || !role(s.pending)) fail('That code is wrong or has expired. Check it, or ask for a new one.', 400); s.user = s.pending; return me(); }
  if (at === 'POST auth/logout') { s.user = null; return {}; }
  if (a !== 'admin') fail('Not found.', 404);
  if (!me()) fail('Sign in to continue.', 401);
  const id = Number(y);
  switch (method + ' ' + x) {
    case 'GET summary': return { sales: 0, orders: 0, toShip: s.orders.filter(o => o.status === 'paid').length, payments: 'off' };
    case 'GET products': return s.products;
    case 'POST products': return saveProduct(null, b);
    case 'PUT products': return saveProduct(id, b);
    case 'DELETE products': s.products = s.products.filter(p => p.id !== id); return {};
    case 'DELETE samples': s.products = s.products.filter(p => !p.sample); return {};
    case 'POST uploads': return { url: await readFile(b) };
    case 'GET orders': return s.orders;
    case 'PATCH orders': return Object.assign(s.orders.find(o => o.id === id), b);
  }
  if (me().role !== 'owner') fail('Only an owner can do that.', 403);
  switch (method + ' ' + x) {
    case 'GET settings': return s.settings;
    case 'PUT settings': return Object.assign(s.settings, b);
    case 'GET team': return teamList();
    case 'POST team': { const email = b.email.trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a full email address.'); if (email === OWNER) fail('That email already has owner access.'); s.team = [...s.team.filter(t => t.email !== email), { email, role: b.role, addedBy: s.user }]; return teamList(); }
    case 'DELETE team': s.team = s.team.filter(t => t.email !== y); return teamList();
  }
  return fail('Not found.', 404);
}
