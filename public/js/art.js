// Product pictures used until a product has photos. They are 3D renders, in /boards and /gear.
import { asset } from './api.js';
export const ARTS = {
  snowboards: { carve: 'Sunset ridges', born: 'Born', pillow: 'Night pillows', static: 'Topo line', wordmark: 'House logo' },
  bindings: { binding: 'Binding', 'binding-stiff': 'Binding, tall' },
  boots: { boot: 'Boot' },
  accessories: { goggle: 'Goggle', mitt: 'Mitt' },
  clothing: { shell: 'Jacket', tee: 'Tee' },
};
const known = art => ARTS.snowboards[art] ? art : 'carve';
export function board(art, side = 'top', big = false) {
  const f = s => asset(`/boards/${known(art)}-${side}-${s}.webp`);
  return `<img class="bd" src="${f(200)}" srcset="${f(200)} 200w, ${f(400)} 400w" sizes="${big ? '172px' : '132px'}" width="200" height="1000" alt="" draggable="false" decoding="async"${big ? '' : ' loading="lazy"'}>`;
}
export const scene = art => `/boards/${known(art)}-scene.jpg`;

const GEAR = ['bindings', 'boots', 'accessories', 'clothing'].flatMap(c => Object.keys(ARTS[c]));
export function gear(art, big = false) {
  const f = s => asset(`/gear/${GEAR.includes(art) ? art : 'tee'}-${s}.webp`);
  return `<img class="gr" src="${f(500)}" srcset="${f(500)} 500w, ${f(1000)} 1000w" sizes="${big ? '(max-width: 900px) 90vw, 680px' : '(max-width: 900px) 50vw, 400px'}" width="500" height="500" alt="" draggable="false" decoding="async"${big ? '' : ' loading="lazy"'}>`;
}
export const isBoard = p => p.category === 'snowboards' && !p.images.length;
