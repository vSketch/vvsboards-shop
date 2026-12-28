// Builds the offline preview into preview/dist from the real site's files.
import fs from 'node:fs';
import { shell } from '../src/shell.js';
const root = new URL('..', import.meta.url), out = new URL('dist/', import.meta.url), r = p => new URL(p, root), o = p => new URL(p, out);
fs.rmSync(out, { recursive: true, force: true });
for (const d of ['js', 'css', 'fonts', 'images', 'boards', 'gear']) fs.cpSync(r(`public/${d}`), o(d), { recursive: true, filter: f => !f.endsWith('.mp4') });
fs.copyFileSync(r('preview/preview-api.js'), o('js/preview-api.js'));
fs.writeFileSync(o('js/samples.js'), `export const samples = ${fs.readFileSync(r('src/samples.json'), 'utf8')};\n`);
fs.writeFileSync(o('index.html'), shell
  .replace('<html lang="en">', '<html lang="en" data-preview>')
  .replace('<title>VVSBOARDS</title>', '<title>VVSBOARDS shop preview</title>\n<meta name="claude:search" content="A clickable preview of the VVSBOARDS snowboard shop. Browse boards, bindings, boots and clothing, carve a line in the snow, fill a cart, place a practice order, and open the admin panel to add and edit products. Black, white and snow grey, with a full-screen riding photo and a huge wordmark.">')
  .replaceAll(/(href|src)="\/(css|js|fonts|images|boards|gear)\//g, '$1="$2/'));
