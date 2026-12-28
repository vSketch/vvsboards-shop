import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-'));
Object.assign(process.env, { DATA_DIR: dir, RESEND_API_KEY: 'k', MAIL_FROM: 'VVSBOARDS <shop@vvsboards.com>' });
test('mail goes out through Resend from the shop address, with replies to the main email', async () => {
  let got; globalThis.fetch = async (url, o) => { got = { url, ...o }; return { ok: true }; };
  const { sendMail } = await import('../src/mail.js');
  await sendMail(['a@b.co', 'c@d.co'], { subject: 'Hi', text: 'Text', html: '<p>Text</p>' });
  assert.equal(got.url, 'https://api.resend.com/emails');
  assert.equal(got.headers.authorization, 'Bearer k');
  const b = JSON.parse(got.body);
  assert.deepEqual([b.from, b.to, b.reply_to], ['VVSBOARDS <shop@vvsboards.com>', ['a@b.co', 'c@d.co'], 'nineadvise@gmail.com']);
  assert.deepEqual([b.subject, b.text, b.html], ['Hi', 'Text', '<p>Text</p>']);
  await sendMail('a@b.co', { subject: 'Hi', text: 'Text' }, 'rider@b.co'); assert.equal(JSON.parse(got.body).reply_to, 'rider@b.co');
  const said = []; console.error = x => said.push(x); globalThis.fetch = async () => ({ ok: false, status: 403, text: async () => 'not verified' });
  await sendMail('a@b.co', { subject: '123456 is your code', text: 'Text' }); assert.match(said[0], /403 not verified[^]*123456/);
  await (await import('../src/db.js')).close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const order = { id: 7, token: 'tok', status: 'paid', test: false, email: 'sam@example.com', name: 'Sam <b>Rider</b>', address: { line1: '12 Ridge Rd', line2: null, city: 'Truckee', state: 'CA', postal_code: '96161', country: 'US' },
  items: [{ qty: 2, name: 'Whiteout <img src=x>', size: '155', price: 54900, art: 'static' }], subtotal: 109800, shipping: 0, tax: 900, total: 110700, tracking: '', createdAt: '2026-12-28 03:00:00' };
test('order emails carry the full order, and customer text cannot add HTML', async () => {
  const { confirmation, newOrder, shipped, trackingLink } = await import('../src/emails.js');
  const c = confirmation(order);
  assert.equal(c.subject, 'Order confirmed: VVS-1007');
  for (const part of [c.text, c.html]) for (const want of ['VVS-1007', 'December 27, 2026', '$1,098.00', '$9.00', '$1,107.00', '12 Ridge Rd', 'Truckee, CA 96161', '/order/tok']) assert.ok(part.includes(want), want);
  for (const m of [c, newOrder(order), shipped(order)]) { assert.ok(!/<b>Rider|<img src=x/.test(m.html)); assert.ok(!/undefined|null|NaN/.test(m.html + m.text + m.subject)); }
  assert.equal(confirmation({ ...order, test: true }).subject, '[TEST] Order confirmed: VVS-1007');
  assert.ok(newOrder({ ...order, name: null, address: null }).html.includes('New order'));
  assert.match(trackingLink('1Z999AA10123456784'), /^https:\/\/www\.ups\.com/); assert.equal(trackingLink('javascript:alert(1)'), ''); assert.equal(trackingLink('7712 3456'), '');
  assert.ok(shipped({ ...order, tracking: '1Z999AA10123456784' }).html.includes('Track your package'));
});
