// Product pictures used until a product has photos. They are 3D renders, in /boards and /gear.
import { asset } from './api.js';
export const ARTS = {
  snowboards: { born: 'Born', firstlight: 'First Light', longnight: 'Long Night', blackice: 'Black Ice', wireframe: 'Wireframe', carve: 'Sunset ridges', pillow: 'Night pillows', static: 'Topo line', wordmark: 'House logo' },
  bindings: { drop: 'Rear entry, black', 'drop-white': 'Rear entry, white', binding: 'Binding', 'binding-stiff': 'Binding, tall' },
  boots: { 'boot-trail': 'Trail boot', boot: 'Boot' },
  accessories: { goggle: 'Goggle', mitt: 'Mitt', glove: 'Glove' },
  clothing: { 'beyond-jacket': 'Beyond Jacket', 'beyond-pants': 'Beyond Pants', 'beyond-jacket-grey': 'Beyond Jacket, grey', 'beyond-pants-grey': 'Beyond Pants, grey', shell: 'Jacket', tee: 'Tee' },
};
const known = art => ARTS.snowboards[art] ? art : 'carve';
export function board(art, side = 'top', big = false) {
  const f = s => asset(`/boards/${known(art)}-${side}-${s}.webp`);
  return `<img class="bd" src="${f(200)}" srcset="${f(200)} 200w, ${f(400)} 400w" sizes="${big ? '172px' : '132px'}" width="200" height="1000" alt="" draggable="false" decoding="async"${big ? '' : ' loading="lazy"'}>`;
}
const SQUARE = ['firstlight', 'longnight', 'blackice', 'wireframe'];
export const scenes = art => [...(art === 'wireframe' ? [['wireframe-glow', false]] : []), [`${known(art)}-scene`, SQUARE.includes(art)]].map(([f, square]) => ({ src: asset(`/boards/${f}.jpg`), square }));
// Photographed products first, then the drawn boards in the order above.
const ORDER = Object.keys(ARTS.snowboards);
export const byDesign = (a, b) => (a.images.length ? -1 : ORDER.indexOf(a.art)) - (b.images.length ? -1 : ORDER.indexOf(b.art));

const GEAR = ['bindings', 'boots', 'accessories', 'clothing'].flatMap(c => Object.keys(ARTS[c]));
// These have a back worth seeing: small pictures show both sides together, the product page turns.
const TURNS = ['beyond-jacket', 'beyond-pants', 'beyond-jacket-grey', 'beyond-pants-grey'];
// The same piece in another color is its own product, linked by the end of its picture name.
const TONES = { '': 'Black', '-grey': 'Grey', '-white': 'White' };
const tone = art => art.match(/-(grey|white)$/)?.[0] || '';
export const colorOf = p => TURNS.includes(p.art) || /^drop(-white)?$/.test(p.art) ? TONES[tone(p.art)] : '';
export const colors = (p, all) => !colorOf(p) ? [] : Object.keys(TONES).map(c => { const art = p.art.slice(0, p.art.length - tone(p.art).length) + c; return p.art === art ? p : all.find(x => x.art === art); }).filter(Boolean);
export const turns = p => TURNS.includes(p.art) && !p.images.length;
export function gear(art, big = false, side = 'pair') {
  const f = s => asset(`/gear/${GEAR.includes(art) ? art : 'tee'}${TURNS.includes(art) ? '-' + side : ''}-${s}.webp`);
  return `<img class="gr" src="${f(500)}" srcset="${f(500)} 500w, ${f(1000)} 1000w" sizes="${big ? '(max-width: 900px) 90vw, 680px' : '(max-width: 900px) 50vw, 400px'}" width="500" height="500" alt="" draggable="false" decoding="async"${big ? '' : ' loading="lazy"'}>`;
}
// A second picture for products that need explaining.
export const extra = p => /^drop(-white)?$/.test(p.art) && !p.images.length ? { src: asset(`/gear/${p.art}-open.jpg`), alt: 'The binding with its back folded down', note: 'Open, with the heel pedal raised. Slide in from behind and step down. Rendered picture.' } : null;
export const isBoard = p => p.category === 'snowboards' && !p.images.length;
