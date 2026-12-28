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
  await sendMail(['a@b.co', 'c@d.co'], 'Hi', 'Text');
  assert.equal(got.url, 'https://api.resend.com/emails');
  assert.equal(got.headers.authorization, 'Bearer k');
  const b = JSON.parse(got.body);
  assert.deepEqual([b.from, b.to, b.reply_to], ['VVSBOARDS <shop@vvsboards.com>', ['a@b.co', 'c@d.co'], 'nineadvise@gmail.com']);
  await (await import('../src/db.js')).close();
  fs.rmSync(dir, { recursive: true, force: true });
});
