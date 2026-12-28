// A shop set up before the Born board gets it once, and later edits are left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-')), root = new URL('..', import.meta.url);
const shop = code => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `import { all, run, close } from './src/db.js'; import './src/store.js'; const out = await (async () => { ${code} })(); await close(); console.log(JSON.stringify(out ?? null));`],
  { cwd: root, env: { ...process.env, DATA_DIR: dir, DATABASE_URL: '', VERCEL: '', NODE_ENV: 'test' } }).toString().trim().split('\n').at(-1));
test('the marble sample becomes the Born board once', () => {
  shop(`await run("UPDATE products SET name = 'State of Mind', slug = 'state-of-mind', art = 'strata' WHERE slug = 'born'"); await run("DELETE FROM settings WHERE key = '_born'");`);
  const read = `return all("SELECT p.name, p.art, v.label, v.stock FROM products p JOIN variants v ON v.product_id = p.id WHERE p.slug = 'born'");`;
  assert.deepEqual(shop(read), [{ name: 'Born', art: 'born', label: '155', stock: 50 }]);
  shop(`await run("UPDATE products SET name = 'Mine' WHERE slug = 'born'");`);
  assert.equal(shop(read)[0].name, 'Mine');
  fs.rmSync(dir, { recursive: true, force: true });
});
