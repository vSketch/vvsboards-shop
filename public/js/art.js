// Product pictures used until a product has photos. Boards are 3D renders in /boards, everything else is drawn here.
import { asset } from './api.js';
export const ARTS = {
  snowboards: { carve: 'Sunset ridges', strata: 'Liquid marble', pillow: 'Night pillows', static: 'Topo line', wordmark: 'House logo' },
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

const K = '#111', W = '#fafafa', G = '#a9ada6';
const line = (d, w = 4, c = W) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const solid = (d, c = K) => `<path d="${d}" fill="${c}"/>`;
const GEAR = {
  binding: tall => `
    ${solid(`M250 306L${tall ? 306 : 298} ${tall ? 52 : 98}Q${tall ? 312 : 304} ${tall ? 34 : 80} 326 ${tall ? 38 : 84}Q346 ${tall ? 42 : 88} 344 ${tall ? 66 : 112}L322 306Z`)}
    ${line(`M${tall ? 316 : 311} ${tall ? 84 : 128}L292 258M${tall ? 330 : 326} ${tall ? 86 : 130}L308 258`, 7, '#cdd0c9')}
    ${solid('M52 312Q50 296 68 294L318 290Q340 290 338 312L334 336Q332 346 320 346L72 346Q58 346 56 336Z')}
    ${line('M74 320H316', 4, G)}
    ${line('M318 250Q240 176 158 262L150 296', 30, K)}${line('M300 238Q236 190 176 250', 4, W)}
    ${line('M150 292Q104 214 66 296', 24, K)}${line('M140 270Q104 228 78 278', 4, W)}
    <rect x="206" y="196" width="46" height="26" rx="5" fill="${W}" stroke="${K}" stroke-width="5" transform="rotate(-6 229 209)"/>
    <rect x="86" y="232" width="34" height="20" rx="4" fill="${W}" stroke="${K}" stroke-width="5"/>`,
  boot: () => `
    ${solid('M150 48Q206 34 262 46Q270 50 268 62L262 210Q264 232 246 244Q176 258 110 276Q74 288 70 320L70 326L284 326L288 200L284 62Q284 44 262 46Z')}
    ${solid('M150 48L144 150Q138 214 108 240Q62 262 58 326H292Q300 200 284 60Q276 42 262 46Q206 34 150 48Z')}
    ${solid('M50 324H296Q300 350 292 356H262L254 348L240 356H214L206 348L192 356H166L158 348L144 356H64Q48 350 50 324Z', '#3a3c39')}
    ${line('M56 326H294', 4, W)}
    ${[84, 116, 148, 180, 210].map((y, i) => line(`M${150 - i * 4} ${y}L${196 - i * 6} ${y + 14}`, 5)).join('')}
    ${line('M198 62Q196 170 176 226Q160 250 112 268', 3, G)}${line('M236 78L232 296M150 66Q210 56 270 66', 3, G)}
    <rect x="222" y="120" width="50" height="22" rx="3" fill="${W}"/>`,
  goggle: () => `
    ${line('M20 168Q40 206 78 210M380 168Q360 206 322 210', 38, K)}${line('M24 170Q44 200 74 206M376 170Q356 200 326 206', 3, G)}
    ${solid('M86 116Q200 84 314 116Q346 126 344 180Q342 262 288 274Q244 282 222 254Q200 228 178 254Q156 282 112 274Q58 262 56 180Q54 126 86 116Z')}
    ${solid('M100 134Q200 106 300 134Q324 142 322 182Q320 244 284 252Q254 258 236 236Q200 200 164 236Q146 258 116 252Q80 244 78 182Q76 142 100 134Z', '#cdd0c9')}
    ${line('M108 232L196 122M132 240L172 190M232 206L296 134', 9, W)}`,
  mitt: () => `
    ${solid('M126 366L132 246Q104 214 88 176Q78 146 102 140Q122 136 138 170L150 190L146 100Q150 38 208 34Q270 34 276 104L280 200Q280 230 268 250L276 366Q200 382 126 366Z')}
    ${solid('M150 190L146 118Q190 104 277 118L279 190Q214 204 150 190Z', '#3a3c39')}
    ${line('M132 252Q200 266 268 252M130 292Q200 306 272 292', 4)}${line('M148 118Q200 104 276 118M150 190Q214 204 279 190', 3, G)}
    ${line('M272 340Q318 336 320 300Q318 274 300 280', 6, K)}
    <rect x="176" y="268" width="50" height="16" fill="${W}"/>`,
  shell: () => `
    ${solid('M152 74Q160 28 200 28Q240 28 248 74L302 98Q322 108 330 136L366 304Q368 318 354 322L322 328L290 196L292 356Q200 372 108 356L110 196L78 328L46 322Q32 318 34 304L70 136Q78 108 98 98Z')}
    ${solid('M168 82Q166 48 200 46Q234 48 232 82Q200 108 168 82Z', '#3a3c39')}
    ${line('M200 100V360', 4)}${line('M152 74Q200 122 248 74M110 196Q112 150 124 118M290 196Q288 150 276 118', 3, G)}
    ${line('M136 250L164 300M264 250L236 300', 5)}${line('M224 146H262', 5)}${line('M50 296L80 304M350 296L320 304M110 336Q200 350 290 336', 3, G)}`,
  tee: () => `
    ${solid('M146 62Q200 92 254 62L306 82Q320 88 326 102L362 184L306 210L290 178L292 352Q200 364 108 352L110 178L94 210L38 184L74 102Q80 88 94 82Z')}
    ${line('M146 62Q200 112 254 62', 4, G)}${line('M52 178L98 200M348 178L302 200', 2.5, G)}
    <use href="#wm" x="128" y="150" width="144" height="13.5" fill="${W}"/>`,
};
export function gear(art) {
  const [kind, tall] = String(art).split('-');
  return `<svg viewBox="0 0 400 400" aria-hidden="true">${(GEAR[kind] || GEAR.tee)(!!tall)}</svg>`;
}
export const isBoard = p => p.category === 'snowboards' && !p.images.length;
