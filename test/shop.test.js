import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-'));
Object.assign(process.env, { DATA_DIR: dir, PORT: '3199', SITE_URL: 'http://localhost:3199', ADMIN_EMAILS: 'nineadvise@gmail.com', STRIPE_SECRET_KEY: '', RESEND_API_KEY: '', NODE_ENV: 'test', VERCEL: '' });
let mailed = '', ownerCookie; const log = console.log; console.log = (...a) => { const t = a.join(' '); if (t.includes('[email')) mailed = t; };
const { server } = await import('../server.js');
const { one, run, close } = await import('../src/db.js');
const { markPaid } = await import('../src/orders.js');
const wait = () => new Promise(r => setTimeout(r, 120));
const B = 'http://localhost:3199';
const call = async (method, p, body, cookie, headers = {}) => { const r = await fetch(B + '/api' + p, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0], raw: r.headers.get('set-cookie') }; };
const signIn = async email => { mailed = ''; await call('POST', '/auth/request', { email }); await wait(); const code = mailed.match(/\b\d{6}\b/)?.[0]; return code && call('POST', '/auth/verify', { email, code }); };
test.after(async () => { server.close(); server.closeAllConnections(); await close(); console.log = log; fs.rmSync(dir, { recursive: true, force: true }); });

test('strangers cannot reach the admin', async () => {
  for (const [m, p] of [['GET', '/admin/products'], ['POST', '/admin/products'], ['GET', '/admin/orders'], ['DELETE', '/admin/products/1'], ['GET', '/admin/team'], ['PUT', '/admin/settings'], ['POST', '/admin/uploads'], ['DELETE', '/admin/samples']])
    assert.equal((await call(m, p, m === 'GET' || m === 'DELETE' ? undefined : {})).status, 401, `${m} ${p}`);
  assert.equal((await call('GET', '/admin/orders', undefined, 'vvs=made-up')).status, 401);
});
test('an email not on the list gets no code and the same answer', async () => {
  mailed = ''; const a = await call('POST', '/auth/request', { email: 'stranger@example.com' }); await wait();
  assert.equal(mailed, ''); const b = await call('POST', '/auth/request', { email: 'nineadvise@gmail.com' }); await wait();
  assert.deepEqual([a.status, a.body], [b.status, b.body]); assert.match(mailed, /\d{6}/);
});
test('a code stops working after 5 wrong tries, and works only once', async () => {
  mailed = ''; await call('POST', '/auth/request', { email: 'nineadvise@gmail.com' }); await wait(); const code = mailed.match(/\b\d{6}\b/)[0], wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/auth/verify', { email: 'nineadvise@gmail.com', code: wrong })).status, 400);
  assert.equal((await call('POST', '/auth/verify', { email: 'nineadvise@gmail.com', code })).status, 400);
  const ok = await signIn('nineadvise@gmail.com'); assert.equal(ok.status, 200); assert.match(ok.raw, /HttpOnly/i);
  const again = mailed.match(/\b\d{6}\b/)[0]; assert.equal((await call('POST', '/auth/verify', { email: 'nineadvise@gmail.com', code: again })).status, 400);
});
test('owner adds a seller; seller sells but cannot manage the team; removal is instant', async () => {
  const owner = ownerCookie = (await signIn('nineadvise@gmail.com')).cookie;
  await call('POST', '/admin/team', { email: 'Rider@Example.com', role: 'seller' }, owner);
  const seller = (await signIn('rider@example.com')).cookie;
  const made = await call('POST', '/admin/products', { name: 'Test Deck', category: 'snowboards', price: 10000, status: 'active', art: 'carve', specs: [], images: ['https://evil.example/x.png'], variants: [{ label: '150', stock: 2 }] }, seller);
  assert.equal(made.status, 200); assert.deepEqual(made.body.images, []);
  assert.equal((await call('GET', '/admin/team', undefined, seller)).status, 403);
  assert.equal((await call('POST', '/admin/team', { email: 'x@y.zz', role: 'owner' }, seller)).status, 403);
  assert.equal((await call('PUT', '/admin/settings', {}, seller)).status, 403);
  await call('DELETE', '/admin/team/rider%40example.com', undefined, owner);
  assert.equal((await call('GET', '/admin/products', undefined, seller)).status, 401);
  assert.equal((await call('DELETE', '/admin/samples', undefined, owner, { origin: 'https://evil.example' })).status, 403);
});
test('checkout uses database prices, limits stock and adds shipping', async () => {
  const p = (await call('GET', '/store')).body.products.find(p => p.name === 'Test Deck'), v = p.variants[0].id;
  assert.equal((await call('POST', '/checkout', { items: [{ variantId: v, qty: 3 }] })).status, 409);
  assert.equal((await call('POST', '/checkout', { items: [{ variantId: v, qty: -1 }] })).status, 400);
  const r = await call('POST', '/checkout', { items: [{ variantId: v, qty: 1, price: 1 }] }); assert.equal(r.status, 200);
  const o = (await call('GET', r.body.url.replace('/order', '/orders'))).body;
  assert.deepEqual([o.subtotal, o.shipping, o.total, o.email], [10000, 1500, 11500, undefined]);
  assert.equal((await one('SELECT stock FROM variants WHERE id = ?', v)).stock, 1);
});
test('drafts stay hidden and stock edits keep sales made meanwhile', async () => {
  const c = ownerCookie, p = (await call('GET', '/admin/products', undefined, c)).body.find(p => p.name === 'Test Deck');
  const r = await call('PUT', `/admin/products/${p.id}`, { ...p, status: 'draft', variants: [{ ...p.variants[0], was: 2, stock: 5 }] }, c);
  assert.equal(r.body.variants[0].stock, 4); // form opened at 2, one sold, owner added 3
  assert.ok(!(await call('GET', '/store')).body.products.some(x => x.id === p.id));
});
test('a Stripe payment is recorded once, and late payments still count', async () => {
  const v = await one('SELECT id, stock FROM variants LIMIT 1'), items = JSON.stringify([{ variantId: v.id, qty: 1, name: 'A', size: 'B', price: 5000 }]);
  await run(`INSERT INTO orders (token, status, items, subtotal, shipping, total, stripe_session) VALUES ('t1', 'expired', ?, 5000, 0, 5000, 'cs_1')`, items);
  const id = (await one(`SELECT id FROM orders WHERE token = 't1'`)).id, s = { id: 'cs_1', metadata: { order: String(id) }, amount_total: 5400, total_details: { amount_tax: 400 }, livemode: true, payment_intent: 'pi_1', customer_details: { email: 'a@b.co', name: 'A' }, collected_information: { shipping_details: { name: 'A', address: { city: 'X' } } } };
  await Promise.all([markPaid(s), markPaid(s)]);
  const o = await one('SELECT * FROM orders WHERE id = ?', id); assert.deepEqual([o.status, o.total, o.tax], ['paid', 5400, 400]);
  assert.equal((await one('SELECT stock FROM variants WHERE id = ?', v.id)).stock, v.stock - 1);
});
test('uploads must be real images; pages get the right status', async () => {
  const c = ownerCookie, up = body => fetch(B + '/api/admin/uploads', { method: 'POST', headers: { cookie: c, 'content-type': 'image/png' }, body });
  assert.equal((await up('<svg onload=alert(1)>')).status, 400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), ok = await up(png); assert.equal(ok.status, 200);
  assert.equal((await fetch(B + (await ok.json()).url)).headers.get('content-type'), 'image/png');
  assert.equal((await fetch(B + '/product/nope')).status, 404); const page = await fetch(B + '/product/pillow-line'); assert.equal(page.status, 200); assert.match(await page.text(), /<title>Pillow Line \| VVSBOARDS/);
});
