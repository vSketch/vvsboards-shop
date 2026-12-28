import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-'));
Object.assign(process.env, { DATA_DIR: dir, STRIPE_SECRET_KEY: '', NODE_ENV: 'test', VERCEL: '' });
const { one, close } = await import('../src/db.js');
await import('../src/store.js');
const { checkout } = await import('../src/orders.js');
test('twelve people racing for the last few boards never oversell', async () => {
  const a = await one(`SELECT id FROM variants WHERE label = '156'`), b = await one(`SELECT id FROM variants WHERE label = '148'`); // 6 of each
  const pick = i => i % 2 ? [a, b] : [b, a];
  const got = await Promise.allSettled([...Array(12).keys()].map(i => checkout({ items: pick(i).map(v => ({ variantId: v.id, qty: 1 })) })));
  assert.equal(got.filter(r => r.status === 'fulfilled').length, 6);
  assert.ok(got.filter(r => r.status === 'rejected').every(r => /sold out/.test(r.reason.message)));
  assert.equal((await one('SELECT stock FROM variants WHERE id = ?', a.id)).stock, 0);
  await close(); fs.rmSync(dir, { recursive: true, force: true });
});
