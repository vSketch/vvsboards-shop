// Runs the real checkout code against a stand-in for Stripe's API.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Stripe from 'stripe';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-'));
Object.assign(process.env, { DATA_DIR: dir, PORT: '3198', SITE_URL: 'http://localhost:3198', ADMIN_EMAILS: 'nineadvise@gmail.com', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', RESEND_API_KEY: '' });
let sent; const proto = Object.getPrototypeOf(new Stripe('sk_test_x').checkout.sessions);
proto.create = async p => { sent = p; return { id: 'cs_test_1', url: 'https://checkout.stripe.com/x' }; };
proto.retrieve = async () => ({ id: 'cs_test_1', payment_status: 'unpaid', status: 'open' });
console.log = () => {};
const { server } = await import('../server.js'); const { one, close } = await import('../src/db.js');
const wait = () => new Promise(r => setTimeout(r, 120));
const B = 'http://localhost:3198/api', post = (p, b, h) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: b });
test.after(async () => { server.close(); server.closeAllConnections(); await close(); fs.rmSync(dir, { recursive: true, force: true }); });
const hook = (type, object) => { const payload = JSON.stringify({ id: 'evt', object: 'event', type, data: { object } }); return post('/stripe/webhook', payload, { 'stripe-signature': new Stripe('x').webhooks.generateTestHeaderString({ payload, secret: 'whsec_x' }) }); };
test('holds stock, opens Stripe, frees stock on timeout, and rejects forged webhooks', async () => {
  const v = await one('SELECT id, stock FROM variants WHERE stock > 1 LIMIT 1'), stock = async () => (await one('SELECT stock FROM variants WHERE id = ?', v.id)).stock;
  const r = await (await post('/checkout', JSON.stringify({ items: [{ variantId: v.id, qty: 1 }] }))).json();
  assert.equal(r.url, 'https://checkout.stripe.com/x'); assert.equal(await stock(), v.stock - 1);
  assert.equal(sent.line_items[0].price_data.unit_amount, 54900); assert.equal(sent.shipping_options[0].shipping_rate_data.fixed_amount.amount, 0);
  assert.deepEqual([sent.payment_method_types, sent.allowed_payment_method_types], [undefined, ['card']]); // Stripe retired the first one
  const s = { id: 'cs_test_1', metadata: sent.metadata };
  assert.equal((await post('/stripe/webhook', JSON.stringify({ type: 'checkout.session.completed', data: { object: s } }), { 'stripe-signature': 't=1,v1=bad' })).status, 400);
  assert.equal((await hook('checkout.session.expired', s)).status, 200); assert.equal(await stock(), v.stock);
  assert.equal((await hook('checkout.session.completed', { ...s, payment_status: 'paid', amount_total: 54900, livemode: false, customer_details: { email: 'a@b.co' }, payment_intent: 'pi_9' })).status, 200);
  assert.equal((await one('SELECT status FROM orders')).status, 'paid'); assert.equal(await stock(), v.stock - 1);
  await hook('charge.refunded', { refunded: true, payment_intent: 'pi_9' }); assert.equal((await one('SELECT status FROM orders')).status, 'refunded');
});
