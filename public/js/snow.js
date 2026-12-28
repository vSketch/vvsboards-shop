// The snow field: a board follows the pointer with some weight to it and cuts a real-looking track.
export function snow(section) {
  const canvas = section.querySelector('canvas'), ctx = canvas.getContext('2d');
  const rider = section.querySelector('.rider');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, frame = 0, visible = false, target = null, idle = 0, auto = 0, specks = [];
  const b = { x: 0, y: 0, vx: 0, vy: 0, a: Math.PI / 2 };

  function size() {
    const nw = section.clientWidth, nh = section.clientHeight;
    if (nw === w && nh === h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = nw; h = nh; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    reset();
  }
  function reset() {
    ctx.fillStyle = '#fafafa'; ctx.fillRect(0, 0, w, h); specks = []; auto = 0; target = null;
    b.x = path(0).x; b.y = -40; b.vx = 0; b.vy = 3; b.a = Math.PI / 2;
    if (still) for (let i = 0; i < 900 && b.y < h + 40; i++) step(path(i));
  }
  const path = t => ({ x: w * (w > 900 ? .37 : .5) + Math.sin(t / 34) * Math.min(w * .3, 190), y: -40 + t * 2.4 });

  function step(goal) {
    const ox = b.x, oy = b.y;
    b.vx = (b.vx + (goal.x - b.x) * .018) * .86; b.vy = (b.vy + (goal.y - b.y) * .018) * .86;
    const v = Math.hypot(b.vx, b.vy);
    if (v < .15) return;
    b.x += b.vx; b.y += b.vy;
    const want = Math.atan2(b.vy, b.vx), turn = Math.atan2(Math.sin(want - b.a), Math.cos(want - b.a));
    b.a += turn * .25;
    track(ox, oy, b.x, b.y, turn, v);
  }
  function track(x0, y0, x1, y1, turn, v) {
    const nx = -Math.sin(b.a), ny = Math.cos(b.a), edge = turn > 0 ? 1 : -1, lean = Math.min(1, Math.abs(turn) * 3);
    const seg = (off, width, color) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x0 + nx * off, y0 + ny * off); ctx.lineTo(x1 + nx * off, y1 + ny * off); ctx.stroke(); };
    const grey = (from, to) => { const g = Math.round(from + (to - from) * lean); return `rgb(${g},${g + 2},${g - 3})`; };
    // Solid colours, drawn slightly back over the last step, so the joins never show.
    x0 -= Math.cos(b.a) * 3; y0 -= Math.sin(b.a) * 3;
    ctx.lineCap = 'butt'; seg(0, 27, '#e3e5e0');
    seg(edge * 6, 13, grey(218, 178)); seg(edge * 9.5, 6, grey(206, 150)); seg(edge * 12.6, 1.6, grey(180, 70)); seg(-edge * 14, 2, '#fff');
    if (lean > .12 && v > 2) for (let i = 0; i < lean * 5; i++) {
      const d = 14 + Math.random() ** 2 * 60 * lean, along = (Math.random() - .5) * 12;
      const px = x1 - nx * edge * -d + Math.cos(b.a) * along, py = y1 - ny * edge * -d + Math.sin(b.a) * along;
      ctx.fillStyle = `rgba(120,125,118,${.1 + Math.random() * .3})`; ctx.fillRect(px, py, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }
  function loop() {
    frame = 0; if (!visible) return;
    if (target && Date.now() - idle < 2500) step(target);
    else if (b.y < h + 60 && auto >= 0) { target = null; step(path(auto)); auto += 1.6; }
    rider.style.transform = `translate(${b.x}px, ${b.y}px) rotate(${b.a - Math.PI / 2}rad)`;
    frame = requestAnimationFrame(loop);
  }
  const wake = () => { if (!frame && visible && !still) frame = requestAnimationFrame(loop); };
  function move(e) { const r = section.getBoundingClientRect(); target = { x: e.clientX - r.left, y: e.clientY - r.top }; idle = Date.now(); auto = -1; if (still) step(target); }
  section.addEventListener('pointermove', move);
  section.addEventListener('pointerdown', move);
  section.querySelector('button').addEventListener('click', reset);
  const ro = new ResizeObserver(size); ro.observe(section);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }, { threshold: .15 }); io.observe(section);
  size();
  return () => { ro.disconnect(); io.disconnect(); cancelAnimationFrame(frame); visible = false; };
}
