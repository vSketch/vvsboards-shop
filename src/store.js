// Products, stock, settings and team.
import { config } from './config.js';
import { all, one, onFirstRun, onUpgrade, run, tx } from './db.js';
import { UserError } from './errors.js';
import { cleanEmail, validEmail } from './auth.js';
import samples from './samples.json' with { type: 'json' };

export const CATEGORIES = ['snowboards', 'bindings', 'boots', 'accessories', 'clothing'];
const STATUSES = ['active', 'draft', 'archived'];

export const DEFAULTS = {
  announcement: 'Free shipping on orders over $150',
  contactEmail: 'nineadvise@gmail.com',
  freeShippingOver: 15000,
  flatShipping: 1500,
  shippingPolicy: 'Orders over $150 ship free. Smaller orders pay one flat rate, shown at checkout before you pay. We ship within the USA.',
  returnsPolicy: 'Email nineadvise@gmail.com with your order number and we will sort it out with you.',
  privacyPolicy: 'We keep your name, email, address and order so we can ship it to you. Card details go straight to Stripe, our payment provider. We never see or store them.',
};

export async function getSettings() {
  const saved = Object.fromEntries((await all('SELECT key, value FROM settings')).filter(r => r.key in DEFAULTS).map(r => [r.key, JSON.parse(r.value)]));
  return { ...DEFAULTS, ...saved };
}
export async function saveSettings(input) {
  const out = {};
  for (const [k, def] of Object.entries(DEFAULTS)) {
    if (!(k in input)) continue;
    out[k] = typeof def === 'number' ? cents(input[k], 'Shipping amounts') : text(input[k], 5000);
  }
  if (out.contactEmail !== undefined && !validEmail(out.contactEmail)) throw new UserError('Enter a full contact email address.');
  await tx(async () => { for (const [k, v] of Object.entries(out)) await run('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v)); });
  return getSettings();
}

const text = (v, max) => String(v ?? '').trim().slice(0, max);
function cents(v, what) {
  if (!Number.isInteger(v) || v < 0 || v > 5000000) throw new UserError(`${what} must be between $0 and $50,000.`);
  return v;
}
const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'product';

const shape = (p, variants) => ({
  id: p.id, slug: p.slug, name: p.name, category: p.category, price: p.price, description: p.description,
  specs: JSON.parse(p.specs), images: JSON.parse(p.images), art: p.art, status: p.status, sample: !!p.sample, variants,
});
async function load(where = '', ...args) {
  const [ps, vs] = await Promise.all([all(`SELECT * FROM products ${where} ORDER BY id`, ...args), all('SELECT id, product_id, label, stock FROM variants ORDER BY position, id')]);
  return ps.map(p => shape(p, vs.filter(v => v.product_id === p.id).map(({ product_id, ...v }) => v)));
}
export const listProducts = () => load();
export const publicProducts = async () => (await load(`WHERE status = 'active'`)).map(({ status, ...p }) => p);
export async function getProduct(id) {
  const [p] = Number.isInteger(id) ? await load('WHERE id = ?', id) : [];
  if (!p) throw new UserError('That product no longer exists.', 404);
  return p;
}

// Our own uploads only: Vercel Blob when deployed, the local folder otherwise.
const PHOTO = /^(\/uploads\/|https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/products\/)[a-f0-9]{32}\.(jpg|png|webp)$/;

export async function saveProduct(id, input, by, sample = false) {
  const name = text(input.name, 120);
  if (!name) throw new UserError('Give the product a name.');
  if (!CATEGORIES.includes(input.category)) throw new UserError('Choose a category.');
  if (!STATUSES.includes(input.status)) throw new UserError('Choose a status.');
  const price = cents(input.price, 'Price');
  if (input.status === 'active' && price < 50) throw new UserError('Set a price of at least $0.50 before you put it on sale.');
  const images = (Array.isArray(input.images) ? input.images : []).filter(u => PHOTO.test(u)).slice(0, 10);
  const specs = (Array.isArray(input.specs) ? input.specs : []).map(s => [text(s?.[0], 60), text(s?.[1], 200)]).filter(s => s[0] && s[1]).slice(0, 30);
  const variants = (Array.isArray(input.variants) ? input.variants : []).slice(0, 50).map(v => {
    if (!Number.isInteger(v?.stock) || v.stock < 0 || v.stock > 100000) throw new UserError('Stock must be a whole number, 0 or more.');
    return { id: Number(v.id) || null, label: text(v.label, 40) || 'One size', stock: v.stock, was: Number.isInteger(v.was) ? v.was : v.stock };
  });
  if (!variants.length) throw new UserError('Add at least one size. Use "One size" if it only comes in one.');
  if (new Set(variants.map(v => v.label.toLowerCase())).size !== variants.length) throw new UserError('Two sizes have the same name.');

  const vals = [name, input.category, price, text(input.description, 5000), JSON.stringify(specs), JSON.stringify(images), text(input.art, 30), input.status, by];
  const pid = await tx(async () => {
    if (id) {
      if (!(await run(`UPDATE products SET name=?, category=?, price=?, description=?, specs=?, images=?, art=?, status=?, updated_by=?, sample=0, updated_at=now() WHERE id=?`, ...vals, id)).changes) throw new UserError('That product no longer exists.', 404);
    } else {
      const base = slugify(name); let slug = base, n = 2;
      while (await one('SELECT 1 AS x FROM products WHERE slug = ?', slug)) slug = `${base}-${n++}`;
      id = (await one(`INSERT INTO products (name, category, price, description, specs, images, art, status, updated_by, slug, sample) VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING id`, ...vals, slug, sample ? 1 : 0)).id;
    }
    const existing = new Map((await all('SELECT id, stock FROM variants WHERE product_id = ? FOR UPDATE', id)).map(v => [v.id, v.stock]));
    for (const [i, v] of variants.entries()) {
      if (existing.has(v.id)) {
        // Apply the change, not the number, so a sale made while the form was open still counts.
        const stock = Math.max(0, existing.get(v.id) + v.stock - v.was);
        await run('UPDATE variants SET label = ?, stock = ?, position = ? WHERE id = ?', v.label, stock, i, v.id);
        existing.delete(v.id);
      } else await run('INSERT INTO variants (product_id, label, stock, position) VALUES (?, ?, ?, ?)', id, v.label, v.stock, i);
    }
    for (const gone of existing.keys()) await run('DELETE FROM variants WHERE id = ?', gone);
    return id;
  });
  return getProduct(pid);
}
export async function deleteProduct(id) { await getProduct(id); await run('DELETE FROM products WHERE id = ?', id); }
export const deleteSamples = async () => (await run('DELETE FROM products WHERE sample = 1')).changes;

// Samples added later, for shops set up before them.
const addSamples = arts => async () => {
  for (const p of samples.filter(p => arts.includes(p.art))) if (!await one('SELECT 1 AS x FROM products WHERE art = ?', p.art)) await saveProduct(null, { ...p, status: 'active' }, 'sample', true);
};
onUpgrade('_photoboards', addSamples(['firstlight', 'longnight', 'blackice', 'wireframe']));
onUpgrade('_beyond', addSamples(['beyond-jacket', 'beyond-pants']));
// The pants got new art and a grey version. Wording the owner has already changed is left alone.
onUpgrade('_beyondgrey', async () => {
  const p = samples.find(p => p.art === 'beyond-pants');
  await run("UPDATE products SET description = ?, specs = ?, updated_at = now() WHERE art = 'beyond-pants' AND sample = 1 AND description LIKE '%down the outside of both legs%'", p.description, JSON.stringify(p.specs));
  await addSamples(['beyond-jacket-grey', 'beyond-pants-grey'])();
});
onUpgrade('_ridge', async () => {
  for (const art of ['beyond-pants', 'beyond-pants-grey']) await run("UPDATE products SET description = ?, updated_at = now() WHERE art = ? AND sample = 1 AND description LIKE '%One crest winds around the left leg%'", samples.find(p => p.art === art).description, art);
  await addSamples(['glove'])();
});
onUpgrade('_purple', async () => {
  for (const [art, was] of [['glove', 'A five-finger glove with a long cuff%'], ['goggle', 'A high-contrast lens%']]) {
    const p = samples.find(p => p.art === art);
    await run('UPDATE products SET description = ?, specs = ?, updated_at = now() WHERE art = ? AND sample = 1 AND description LIKE ?', p.description, JSON.stringify(p.specs), art, was);
  }
});
onUpgrade('_switchback', async () => {
  await run("UPDATE products SET description = ?, updated_at = now() WHERE art = 'goggle' AND sample = 1 AND description LIKE '%The crest is on the strap.'", samples.find(p => p.art === 'goggle').description);
  await addSamples(['boot-trail'])();
});
onUpgrade('_dials', async () => {
  for (const [art, was] of [['boot-trail', '%black rope laces with purple flecks.'], ['goggle', '%The crest fills the strap from edge to edge.']]) {
    const p = samples.find(p => p.art === art);
    await run('UPDATE products SET description = ?, specs = ?, updated_at = now() WHERE art = ? AND sample = 1 AND description LIKE ?', p.description, JSON.stringify(p.specs), art, was);
  }
});
onUpgrade('_quickstep', addSamples(['step', 'step-white']));
onUpgrade('_slipon', async () => {
  for (const art of ['step', 'step-white']) {
    const p = samples.find(p => p.art === art);
    await run("UPDATE products SET description = ?, specs = ?, updated_at = now() WHERE art = ? AND sample = 1 AND description LIKE '%pull the purple loop%'", p.description, JSON.stringify(p.specs), art);
  }
});
onFirstRun(async () => {
  if (await one(`SELECT 1 AS x FROM settings WHERE key = '_seeded'`)) return;
  for (const p of samples) await saveProduct(null, { ...p, status: 'active' }, 'sample', true);
  await run(`INSERT INTO settings VALUES ('_seeded', '1')`);
});

export const listTeam = async () => [
  ...config.owners.map(email => ({ email, role: 'owner', fixed: true })),
  ...(await all('SELECT email, role, added_by AS "addedBy" FROM team ORDER BY created_at')).filter(t => !config.owners.includes(t.email)),
];
export async function addTeam(input, by) {
  const email = cleanEmail(input.email);
  if (!validEmail(email)) throw new UserError('Enter a full email address.');
  if (!['owner', 'seller'].includes(input.role)) throw new UserError('Choose owner or seller.');
  if (config.owners.includes(email)) throw new UserError('That email already has owner access.');
  await run('INSERT INTO team (email, role, added_by) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET role = excluded.role', email, input.role, by);
}
export async function removeTeam(rawEmail, by) {
  const email = cleanEmail(rawEmail);
  if (config.owners.includes(email)) throw new UserError('This owner is set in the server settings (ADMIN_EMAILS). Remove them there.');
  if (email === by) throw new UserError('You can\'t remove yourself. Ask another owner.');
  await tx(async () => { await run('DELETE FROM team WHERE email = ?', email); await run('DELETE FROM sessions WHERE email = ?', email); await run('DELETE FROM login_codes WHERE email = ?', email); });
}
