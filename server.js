import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './src/config.js';
import { later } from './src/later.js';
import { shell } from './src/shell.js';
import { UserError } from './src/errors.js';
import { start } from './src/db.js';
import * as auth from './src/auth.js';
import * as store from './src/store.js';
import * as orders from './src/orders.js';

const app = express();
const root = path.join(import.meta.dirname, 'public');
const uploads = path.join(config.dataDir, 'uploads');
app.disable('x-powered-by');
if (config.production) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob: https://*.public.blob.vercel-storage.com; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`,
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...(config.production && { 'Strict-Transport-Security': 'max-age=31536000' }),
  });
  next();
});
app.get('/healthz', (req, res) => res.send('ok'));

const api = express.Router();
api.post('/stripe/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  await orders.webhook(req.body, req.headers['stripe-signature']); res.json({ received: true });
});
// Block other websites from using a signed-in person's session.
api.use((req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin) {
    let host; try { host = new URL(req.headers.origin).host; } catch { /* invalid origin */ }
    if (host !== req.headers.host && host !== new URL(config.siteUrl).host) return next(new UserError('Request blocked.', 403));
  }
  res.set('Cache-Control', 'no-store'); next();
});
api.use(express.json({ limit: '200kb' }));

let swept = Date.now();
api.get('/store', async (req, res) => {
  if (Date.now() - swept > 5 * 60000) { swept = Date.now(); later(orders.sweep()); } // gives back stock from abandoned checkouts
  const [settings, products] = await Promise.all([store.getSettings(), store.publicProducts()]);
  res.json({ settings, products });
});
api.post('/checkout', async (req, res) => {
  if (!await auth.limit(`checkout:${req.ip}`, 20, 15)) throw new UserError('Too many tries. Wait a few minutes, then try again.', 429);
  res.json(await orders.checkout(req.body || {}));
});
api.get('/orders/:token', async (req, res) => res.json(await orders.publicOrder(req.params.token)));

api.post('/auth/request', async (req, res) => { await auth.requestCode(req.body?.email, req.ip); res.json({ ok: true }); });
api.post('/auth/verify', async (req, res) => res.json(await auth.verifyCode(req.body?.email, req.body?.code, req.ip, res)));
api.post('/auth/logout', async (req, res) => { await auth.signOut(req, res); res.json({ ok: true }); });
api.get('/auth/me', async (req, res) => res.json(await auth.currentUser(req)));

const admin = express.Router();
admin.use(auth.requireTeam);
admin.get('/summary', async (req, res) => { later(orders.connectWebhook()); res.json(await orders.summary()); });
admin.get('/products', async (req, res) => res.json(await store.listProducts()));
admin.post('/products', async (req, res) => res.json(await store.saveProduct(null, req.body || {}, req.user.email)));
admin.put('/products/:id', async (req, res) => res.json(await store.saveProduct(Number(req.params.id), req.body || {}, req.user.email)));
admin.delete('/products/:id', async (req, res) => { await store.deleteProduct(Number(req.params.id)); res.json({ ok: true }); });
admin.delete('/samples', async (req, res) => res.json({ removed: await store.deleteSamples() }));
admin.post('/uploads', express.raw({ type: 'image/*', limit: '4mb' }), async (req, res) => {
  const b = req.body;
  const ext = !Buffer.isBuffer(b) ? null
    : b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'jpg'
    : b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'png'
    : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : null;
  if (!ext) throw new UserError('Use a JPG, PNG or WebP photo.');
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  if (config.blob) {
    const { put } = await import('@vercel/blob');
    const { url } = await put(`products/${name}`, b, { access: 'public', contentType: { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext], cacheControlMaxAge: 31536000 });
    return res.json({ url });
  }
  if (config.onVercel) throw new UserError('Photo storage isn\'t connected yet. Add a Blob store to this project in Vercel.', 503);
  fs.mkdirSync(uploads, { recursive: true });
  fs.writeFileSync(path.join(uploads, name), b);
  res.json({ url: `/uploads/${name}` });
});
admin.get('/orders', async (req, res) => res.json(await orders.listOrders()));
admin.patch('/orders/:id', async (req, res) => res.json(await orders.updateOrder(Number(req.params.id), req.body || {})));
admin.get('/settings', auth.requireOwner, async (req, res) => res.json(await store.getSettings()));
admin.put('/settings', auth.requireOwner, async (req, res) => res.json(await store.saveSettings(req.body || {})));
admin.get('/team', auth.requireOwner, async (req, res) => res.json(await store.listTeam()));
admin.post('/team', auth.requireOwner, async (req, res) => { await store.addTeam(req.body || {}, req.user.email); res.json(await store.listTeam()); });
admin.delete('/team/:email', auth.requireOwner, async (req, res) => { await store.removeTeam(req.params.email, req.user.email); res.json(await store.listTeam()); });
api.use('/admin', admin);
api.use((req, res, next) => next(new UserError('Not found.', 404)));
app.use('/api', api);

app.use('/uploads', express.static(uploads, { index: false, maxAge: '1y', immutable: true }));
app.use(express.static(root, { index: false, maxAge: config.production ? '1h' : 0 }));

// Every page is the same app; the server fills in the title and share preview.
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pages = { '/': 'VVSBOARDS', '/shop': 'Shop everything', '/policies': 'Policies', ...Object.fromEntries(store.CATEGORIES.map(c => [`/${c}`, c[0].toUpperCase() + c.slice(1)])) };
app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /admin\nDisallow: /order/\nSitemap: ${config.siteUrl}/sitemap.xml\n`));
app.get('/sitemap.xml', async (req, res) => res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${
  [...Object.keys(pages), ...(await store.publicProducts()).map(p => `/product/${p.slug}`)].map(u => `<url><loc>${esc(config.siteUrl + u)}</loc></url>`).join('')}</urlset>`));
app.get('/{*any}', async (req, res) => {
  const url = req.path.replace(/(.)\/$/, '$1');
  let title = pages[url], desc = 'Independent snow equipment for independent lines.', image = '/images/hero.jpg', robots = '', status = 200;
  if (url.startsWith('/product/')) {
    const p = (await store.publicProducts().catch(() => [])).find(p => `/product/${p.slug}` === url);
    if (p) { title = p.name; desc = p.description.slice(0, 200) || desc; image = p.images[0] || (p.category === 'snowboards' && p.art ? `/boards/${p.art}-scene.jpg` : image); }
  }
  if (/^\/(admin|order)(\/|$)/.test(url)) { title = url.startsWith('/admin') ? 'Admin' : 'Your order'; robots = '<meta name="robots" content="noindex">'; res.set('Referrer-Policy', 'no-referrer'); }
  if (!title) { title = 'Page not found'; status = 404; }
  const full = title === 'VVSBOARDS' ? title : `${title} | VVSBOARDS`;
  res.status(status).set('Cache-Control', 'no-cache').type('html').send(shell.replace('<title>VVSBOARDS</title>', () =>
    `<title>${esc(full)}</title><meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(image.startsWith('http') ? image : config.siteUrl + image)}">${robots}`));
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500 && !(err instanceof UserError)) console.error(err);
  const message = err instanceof UserError ? err.message : status === 413 ? 'That file is too big. Keep photos under 4 MB.' : status < 500 ? 'That request wasn\'t understood.' : 'Something broke on our side. Try again.';
  res.status(status).json({ error: message });
});

// Vercel runs the exported app itself. Everywhere else, listen on a port.
export default app;
if (!config.onVercel) await start();
export const server = config.onVercel ? null : app.listen(config.port, () => {
  console.log(`VVSBOARDS is running at ${config.siteUrl} (port ${config.port}). Payments: ${orders.paymentMode()}.`);
  if (!config.owners.length) console.warn('No ADMIN_EMAILS set, so nobody can sign in to /admin.');
});
