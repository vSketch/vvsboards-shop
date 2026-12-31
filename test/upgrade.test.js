// A shop set up before the Born board gets it once, and later edits are left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-')), root = new URL('..', import.meta.url);
const dir2 = { v: '' };
const shop = code => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `import { all, run, close } from './src/db.js'; import './src/store.js'; const out = await (async () => { ${code} })(); await close(); console.log(JSON.stringify(out ?? null));`],
  { cwd: root, env: { ...process.env, DATA_DIR: dir2.v || dir, DATABASE_URL: '', VERCEL: '', NODE_ENV: 'test' } }).toString().trim().split('\n').at(-1));
test('the marble sample becomes the Born board once', () => {
  shop(`await run("UPDATE products SET name = 'State of Mind', slug = 'state-of-mind', art = 'strata' WHERE slug = 'born'"); await run("DELETE FROM settings WHERE key = '_born'");`);
  const read = `return all("SELECT p.name, p.art, v.label, v.stock FROM products p JOIN variants v ON v.product_id = p.id WHERE p.slug = 'born'");`;
  assert.deepEqual(shop(read), [{ name: 'Born', art: 'born', label: '155', stock: 50 }]);
  shop(`await run("UPDATE products SET name = 'Mine' WHERE slug = 'born'");`);
  assert.equal(shop(read)[0].name, 'Mine');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the four photo boards arrive once, and stay gone if the owner deletes them', () => {
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-')), run2 = code => { const old = dir2.v; dir2.v = d2; try { return shop(code); } finally { dir2.v = old; } };
  const arts = "'firstlight','longnight','blackice','wireframe'", count = `return all("SELECT art FROM products WHERE art IN (${arts}) ORDER BY id");`;
  assert.equal(run2(count).length, 4);
  run2(`await run("DELETE FROM products WHERE art IN (${arts})"); await run("DELETE FROM settings WHERE key = '_photoboards'");`);
  assert.deepEqual(run2(count).map(r => r.art), ['firstlight', 'longnight', 'blackice', 'wireframe']);
  run2(`await run("DELETE FROM products WHERE art = 'blackice'");`);
  assert.equal(run2(count).length, 3);
  fs.rmSync(d2, { recursive: true, force: true });
});

test('the Beyond set arrives once', () => {
  dir2.v = fs.mkdtempSync(path.join(os.tmpdir(), 'vvs-'));
  shop(`await run("DELETE FROM products WHERE art LIKE 'beyond-%'"); await run("DELETE FROM settings WHERE key LIKE '_beyond%'");`);
  const read = `return all("SELECT p.slug, COUNT(v.id)::int AS sizes FROM products p JOIN variants v ON v.product_id = p.id WHERE p.art LIKE 'beyond-%' GROUP BY p.id ORDER BY p.id");`;
  for (let i = 0; i < 2; i++) assert.deepEqual(shop(read), [{ slug: 'beyond-jacket', sizes: 4 }, { slug: 'beyond-pants', sizes: 4 }, { slug: 'beyond-jacket-grey', sizes: 4 }, { slug: 'beyond-pants-grey', sizes: 4 }]);
  const words = `return all("SELECT description FROM products WHERE slug = 'beyond-pants'");`;
  const redo = d => { shop(`await run("UPDATE products SET description = ? WHERE slug = 'beyond-pants'", ${JSON.stringify(d)}); await run("DELETE FROM settings WHERE key = '_beyondgrey'");`); return shop(words)[0].description; };
  assert.match(redo('The crest runs down the outside of both legs.'), /left leg/);
  assert.equal(redo('My own words.'), 'My own words.');
  assert.equal(shop(read).length, 4);
  shop(`await run("DELETE FROM products WHERE art = 'glove'"); await run("DELETE FROM settings WHERE key = '_ridge'"); await run("UPDATE products SET description = 'One crest winds around the left leg.', sample = 1 WHERE slug = 'beyond-pants'");`);
  assert.match(shop(words)[0].description, /steep angle/);
  const gloves = `return all("SELECT slug FROM products WHERE art = 'glove'");`;
  assert.deepEqual(shop(gloves), [{ slug: 'ridge-glove' }]);
  shop(`await run("DELETE FROM products WHERE art = 'glove'");`);
  assert.equal(shop(gloves).length, 0);
  shop(`await run("UPDATE products SET description = 'A high-contrast lens for grey days.' WHERE art = 'goggle'"); await run("DELETE FROM settings WHERE key = '_purple'");`);
  assert.match(shop(`return all("SELECT description FROM products WHERE art = 'goggle'");`)[0].description, /purple mirror/);
  shop(`await run("DELETE FROM products WHERE art = 'boot-trail'"); await run("DELETE FROM settings WHERE key = '_switchback'");`);
  assert.deepEqual(shop(`return all("SELECT slug FROM products WHERE art = 'boot-trail'");`), [{ slug: 'switchback-boot' }]);
  shop(`await run("UPDATE products SET description = 'A boot with black rope laces with purple flecks.' WHERE art = 'boot-trail'"); await run("DELETE FROM settings WHERE key = '_dials'");`);
  assert.match(shop(`return all("SELECT description FROM products WHERE art = 'boot-trail'");`)[0].description, /Two dials/);
  // The old step-in rows go, one the owner made their own keeps its name and gets the new picture.
  shop(`await run("UPDATE products SET art = 'step', name = 'Quickstep Binding', slug = 'quickstep-binding' WHERE art = 'drop'"); await run("UPDATE products SET art = 'step-white', name = 'Mine', slug = 'mine', sample = 0 WHERE art = 'drop-white'"); await run("DELETE FROM settings WHERE key = '_dropback'");`);
  assert.deepEqual(shop(`return all("SELECT slug, art FROM products WHERE art LIKE 'drop%' OR art LIKE 'step%' ORDER BY art");`), [{ slug: 'dropback-binding', art: 'drop' }, { slug: 'mine', art: 'drop-white' }]);
  fs.rmSync(dir2.v, { recursive: true, force: true }); dir2.v = '';
});
