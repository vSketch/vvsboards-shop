// Checkout, stock holds and Stripe. Prices always come from the database, never the browser.
import crypto from 'node:crypto';
import Stripe from 'stripe';
import { config } from './config.js';
import { all, one, run, tx } from './db.js';
import { UserError } from './errors.js';
import { sendMail } from './mail.js';
import { later } from './later.js';
import { getSettings, listTeam } from './store.js';

const stripe = config.stripeKey ? new Stripe(config.stripeKey) : null;
const live = /^(sk|rk)_live_/.test(config.stripeKey);
const money = c => `$${(c / 100).toFixed(2)}`;

// Stripe tells the shop about payments through a webhook. The shop sets that up by itself, once for each
// Stripe key and site address, so moving to a new domain or to the live key needs no extra steps.
const EVENTS = ['checkout.session.completed', 'checkout.session.expired', 'charge.refunded'];
const hookKey = `_webhook:${crypto.createHash('sha256').update(`${config.stripeKey}|${config.siteUrl}`).digest('hex').slice(0, 24)}`;
let hooked = false;
export async function connectWebhook() {
  if (!stripe || hooked || !config.siteUrl.startsWith('https://')) return;
  hooked = true;
  if (!(await run(`INSERT INTO settings VALUES (?, '') ON CONFLICT DO NOTHING`, hookKey)).changes) return; // done already
  try {
    const hook = await stripe.webhookEndpoints.create({ url: `${config.siteUrl}/api/stripe/webhook`, enabled_events: EVENTS, description: 'VVSBOARDS shop' });
    await run('UPDATE settings SET value = ? WHERE key = ?', hook.secret, hookKey);
    console.log('Stripe webhook connected.');
  } catch (err) {
    hooked = false;
    await run('DELETE FROM settings WHERE key = ?', hookKey);
    console.error('Stripe webhook was not connected:', err.message);
  }
}
// A secret from the server settings may belong to a different webhook, so either one is accepted.
const webhookSecrets = async () => [(await one('SELECT value FROM settings WHERE key = ?', hookKey))?.value, config.stripeWebhookSecret].filter(Boolean);

export const paymentMode = () => live ? 'live' : stripe ? 'test' : 'off';

function shape(o) {
  return { id: o.id, token: o.token, status: o.status, test: !!o.test, email: o.email, name: o.name, address: o.address && JSON.parse(o.address),
    items: JSON.parse(o.items), subtotal: o.subtotal, shipping: o.shipping, tax: o.tax, total: o.total, tracking: o.tracking, createdAt: new Date(o.created_at).toISOString().slice(0, 19).replace('T', ' ') };
}
export const listOrders = async () => (await all(`SELECT * FROM orders WHERE status NOT IN ('pending', 'expired') ORDER BY id DESC LIMIT 500`)).map(shape);
export const summary = async () => ({
  ...await one(`SELECT COUNT(*)::int AS orders, COALESCE(SUM(total), 0)::int AS sales FROM orders WHERE status IN ('paid', 'shipped') AND test = 0 AND created_at > now() - interval '30 days'`),
  toShip: (await one(`SELECT COUNT(*)::int AS n FROM orders WHERE status = 'paid'`)).n,
  payments: paymentMode(),
});

const restock = async o => { for (const i of JSON.parse(o.items)) await run('UPDATE variants SET stock = stock + ? WHERE id = ?', i.qty, i.variantId); };

export async function checkout(input) {
  const want = new Map();
  for (const i of Array.isArray(input.items) ? input.items.slice(0, 50) : []) {
    const id = Number(i?.variantId), qty = Number(i?.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 20) throw new UserError('Something in your cart isn\'t right. Refresh the page and try again.');
    want.set(id, (want.get(id) || 0) + qty);
  }
  if (!want.size) throw new UserError('Your cart is empty.');
  if (!stripe && config.production) throw new UserError('Checkout isn\'t open yet. Check back soon.', 503);

  await sweep();
  later(connectWebhook());
  const s = await getSettings();
  const order = await tx(async () => {
    const items = [];
    for (const [id, qty] of [...want].sort((a, b) => a[0] - b[0])) { // same order every time, so two checkouts can't block each other
      const v = await one(`SELECT v.id, v.label, v.stock, p.name, p.slug, p.price, p.images, p.sample FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? AND p.status = 'active' FOR UPDATE OF v`, id);
      if (!v) throw new UserError('Something in your cart is no longer for sale. Remove it and try again.', 409);
      if (live && v.sample) throw new UserError(`${v.name} is a sample and isn't for sale yet.`, 409);
      if (v.stock < qty) throw new UserError(v.stock ? `Only ${v.stock} left of ${v.name}, ${v.label}.` : `${v.name}, ${v.label} just sold out.`, 409);
      await run('UPDATE variants SET stock = stock - ? WHERE id = ?', qty, id);
      items.push({ variantId: id, qty, name: v.name, slug: v.slug, size: v.label, price: v.price, image: JSON.parse(v.images)[0] || null });
    }
    const subtotal = items.reduce((n, i) => n + i.price * i.qty, 0);
    const shipping = subtotal >= s.freeShippingOver ? 0 : s.flatShipping;
    const token = crypto.randomBytes(24).toString('base64url');
    const { id } = await one(`INSERT INTO orders (token, status, test, items, subtotal, shipping, total) VALUES (?, 'pending', ?, ?, ?, ?, ?) RETURNING id`,
      token, live ? 0 : 1, JSON.stringify(items), subtotal, shipping, subtotal + shipping);
    return { id, token, items, subtotal, shipping };
  });
  const done = `${config.siteUrl}/order/${order.token}`;

  if (!stripe) { // Local practice mode: no payment is taken.
    await run(`UPDATE orders SET status = 'paid', email = 'practice@example.com', name = 'Practice order' WHERE id = ?`, order.id);
    return { url: `/order/${order.token}` };
  }
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment', allowed_payment_method_types: ['card'], client_reference_id: String(order.id), metadata: { order: String(order.id) },
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: done, cancel_url: `${config.siteUrl}/?cart=open`,
      shipping_address_collection: { allowed_countries: config.shipCountries },
      automatic_tax: { enabled: config.stripeTax },
      shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: order.shipping ? 'Flat rate' : 'Free shipping', fixed_amount: { amount: order.shipping, currency: 'usd' } } }],
      line_items: order.items.map(i => ({ quantity: i.qty, price_data: { currency: 'usd', unit_amount: i.price,
        product_data: { name: i.name, description: i.size, ...(i.image?.startsWith('https') && { images: [i.image] }) } } })),
    });
    await run('UPDATE orders SET stripe_session = ? WHERE id = ?', session.id, order.id);
    return { url: session.url };
  } catch (err) {
    await release(order.id);
    console.error('Stripe:', err.message);
    throw new UserError('Checkout didn\'t open. You haven\'t been charged. Try again in a minute.', 502);
  }
}

async function release(id) {
  await tx(async () => {
    const o = await one(`SELECT * FROM orders WHERE id = ? AND status = 'pending' FOR UPDATE`, id);
    if (o) { await restock(o); await run(`UPDATE orders SET status = 'expired' WHERE id = ?`, id); }
  });
}

export async function markPaid(session) {
  const id = Number(session.metadata?.order);
  const paid = await tx(async () => {
    const o = await one('SELECT * FROM orders WHERE id = ? AND stripe_session = ? FOR UPDATE', id, session.id);
    if (!o || !['pending', 'expired'].includes(o.status)) return null; // already handled
    if (o.status === 'expired') for (const i of JSON.parse(o.items)) await run('UPDATE variants SET stock = GREATEST(0, stock - ?) WHERE id = ?', i.qty, i.variantId);
    const ship = session.collected_information?.shipping_details || session.shipping_details || {};
    const who = session.customer_details || {};
    await run(`UPDATE orders SET status = 'paid', email = ?, name = ?, address = ?, tax = ?, total = ?, payment_intent = ?, test = ? WHERE id = ?`,
      who.email ?? null, ship.name || who.name || null, JSON.stringify(ship.address || who.address || null), session.total_details?.amount_tax || 0,
      session.amount_total, typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null, session.livemode ? 0 : 1, id);
    return shape(await one('SELECT * FROM orders WHERE id = ?', id));
  });
  if (!paid) return;
  const lines = paid.items.map(i => `${i.qty} x ${i.name}, ${i.size}`).join('\n');
  const tag = paid.test ? '[TEST] ' : '';
  later(sendMail((await listTeam()).filter(t => t.role === 'owner').map(t => t.email), `${tag}New order ${paid.id}: ${money(paid.total)}`, `${lines}\n\n${config.siteUrl}/admin/orders`));
  if (paid.email) later(sendMail(paid.email, `${tag}Your VVSBOARDS order ${paid.id}`, `Thanks, we've got your order.\n\n${lines}\n\nTotal ${money(paid.total)}\n\nFollow it here: ${config.siteUrl}/order/${paid.token}`));
}

async function refresh(o) {
  if (!stripe || !o.stripe_session) { if (new Date(o.created_at) < Date.now() - 45 * 60000) await release(o.id); return; }
  const session = await stripe.checkout.sessions.retrieve(o.stripe_session);
  if (session.payment_status === 'paid') await markPaid(session);
  else if (session.status === 'expired') await release(o.id);
}
export async function publicOrder(token) {
  let o = await one('SELECT * FROM orders WHERE token = ?', String(token));
  if (!o) throw new UserError('We can\'t find that order.', 404);
  if (o.status === 'pending') { await refresh(o).catch(e => console.error('Stripe:', e.message)); o = await one('SELECT * FROM orders WHERE id = ?', o.id); }
  const { address, email, name, token: _, ...rest } = shape(o); // the link may be shared, so no personal details
  return rest;
}
// Catches anything the webhook missed, and gives held stock back.
export async function sweep() {
  for (const o of await all(`SELECT * FROM orders WHERE status = 'pending' AND created_at < now() - interval '35 minutes' LIMIT 20`))
    await refresh(o).catch(e => console.error('Stripe:', e.message));
}

export async function webhook(raw, signature) {
  const secrets = stripe ? await webhookSecrets() : [];
  if (!secrets.length) throw new UserError('Webhook is not set up.', 503);
  let event;
  for (const secret of secrets) { try { event = stripe.webhooks.constructEvent(raw, signature, secret); break; } catch { /* try the next one */ } }
  if (!event) throw new UserError('Bad signature.', 400);
  const o = event.data.object;
  if (event.type === 'checkout.session.completed' && o.payment_status === 'paid') await markPaid(o);
  if (event.type === 'checkout.session.expired') await release(Number(o.metadata?.order));
  if (event.type === 'charge.refunded' && o.refunded && o.payment_intent) await run(`UPDATE orders SET status = 'refunded' WHERE payment_intent = ?`, o.payment_intent);
}

export async function updateOrder(id, input) {
  const o = await one('SELECT * FROM orders WHERE id = ?', id);
  if (!o || !['paid', 'shipped'].includes(o.status)) throw new UserError('That order can\'t be changed.', 409);
  if (!['paid', 'shipped'].includes(input.status)) throw new UserError('Choose a status.');
  const tracking = String(input.tracking ?? '').trim().slice(0, 200);
  await run('UPDATE orders SET status = ?, tracking = ? WHERE id = ?', input.status, tracking, id);
  if (input.status === 'shipped' && o.status === 'paid' && o.email && stripe)
    later(sendMail(o.email, `Your VVSBOARDS order ${o.id} has shipped`, `It's on the way.${tracking ? `\n\nTracking: ${tracking}` : ''}\n\n${config.siteUrl}/order/${o.token}`));
  return shape(await one('SELECT * FROM orders WHERE id = ?', id));
}
