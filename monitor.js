// The glowing timeline, drawn left to right, and the static on the movie screen. Drawing only, no data is changed here.
import { moving, run } from './motion.js';

const PX = 18, LABELS = 8, TINT = ['#F5B23C', '#FFD98A', '#F59A2E', '#9FE0CF', '#FFE9B8', '#FFC46B'];
const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const live = new Map(); // where each goal's threads are right now, so they glide to a new place instead of jumping
let heat = 0, scene = null;

// goals: { id, out: [{ a, b }] } with day numbers; b is null while the goal is still off the line.
// days: { entry, other, tick } for each day number. Returns the ids that have room for a label.
export function plan(goals) {
  const off = goals.filter((g) => g.out.at(-1)?.b === null).sort((x, y) => x.out.at(-1).a - y.out.at(-1).a), named = off.slice(0, LABELS), room = Math.min(84, 130 / Math.ceil(named.length / 2 || 1));
  const threads = goals.map((g, i) => {
    const tail = g.out.at(-1), open = tail?.b === null, k = off.indexOf(g), home = (i % 2 ? 1 : -1) * (44 + (i % 3) * 20);
    const lane = !open ? home : k < LABELS ? (k % 2 ? 1 : -1) * (Math.floor(k / 2) + 1) * room : (k % 2 ? 1 : -1) * (26 + (k * 37) % 96);
    let m = live.get(g.id);
    if (!m) live.set(g.id, m = { lane, shut: open ? 0 : 1, a: tail?.a, cut: 0 });
    else if (open && m.a !== tail.a) { m.lane = 0; m.shut = 0; }
    m.a = tail?.a;
    return { ...g, i, open, lane, home, m, cutting: false };
  });
  for (const id of live.keys()) if (!goals.some((g) => g.id === id)) live.delete(id);
  threads.unshift({ id: '', out: [], i: 0, open: false, lane: 0, home: 0, m: { lane: 0, shut: 1, cut: 0 } }); // the year itself, so the line is there with no goals at all
  return { threads, named: named.map((g) => g.id) };
}
// Prune: the threads break up and fade before the goal leaves the line.
export function dissolve(id) {
  const p = scene?.threads.find((x) => x.id === id);
  if (!p || !scene.canvas.isConnected || !moving()) return 0;
  p.cutting = true;
  return 700;
}

// canvas, scrub: the elements. from/today/start: day numbers. onDay: called with the day under the marker.
export function show(next, onDay) {
  scene = next;
  const { scrub, today } = next;
  scrub.firstElementChild.style.width = `${scrub.clientWidth + today * PX}px`;
  scrub.scrollLeft = next.day * PX;
  const near = () => Math.min(today, Math.max(0, Math.round(scrub.scrollLeft / PX)));
  scrub.onscroll = () => { const d = near(); if (d !== next.day) { next.day = d; onDay(d); } if (!moving()) paint(0, 1); };
  scrub.onscrollend = () => { const x = near() * PX; if (Math.abs(scrub.scrollLeft - x) > 1) scrub.scrollTo({ left: x, behavior: moving() ? 'smooth' : 'auto' }); };
  if (moving()) run('line', (time) => { if (!next.canvas.isConnected) return false; if (!next.still()) paint(time, 0.07); return true; });
  else { run('line', null); paint(0, 1); }
}
export const goTo = (d) => scene?.scrub.scrollTo({ left: d * PX, behavior: moving() && Math.abs(d - scene.day) < 60 ? 'smooth' : 'auto' });

function paint(t, k) {
  const { canvas, scrub, threads, today, start, days } = scene, W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2.5), g = canvas.getContext('2d');
  if (!W) return;
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
  const goals = threads.length - 1, n = threads.length, still = k === 1;
  heat += ((goals ? threads.filter((p) => p.open && !p.cutting).length / goals : 0) - heat) * k;
  const glow = g.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H * 0.45, W * 0.8);
  glow.addColorStop(0, `rgba(${Math.round(70 + heat * 90)},${Math.round(40 - heat * 14)},18,${0.34 + heat * 0.4})`); glow.addColorStop(1, 'rgba(23,16,10,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  const mark = W * 0.6, pos = scrub.scrollLeft / PX, mid = (H - 40) / 2, X = (d) => mark + (d - pos) * PX, tipX = X(today) + 12;

  g.font = '13px "IBM Plex Mono", monospace'; g.textAlign = 'center'; g.lineWidth = 1;
  for (let d = Math.max(0, Math.floor(pos - mark / PX)); d <= today && X(d) < W + 30; d += 1) {
    const day = days(d), x = X(d);
    g.strokeStyle = day.tick ? 'rgba(245,232,207,.13)' : 'rgba(245,232,207,.05)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H - 34); g.stroke();
    g.fillStyle = day.entry ? '#F5E8CF' : day.other ? '#7CC4B0' : '#57432C'; g.beginPath(); g.arc(x, H - 30, day.entry ? 3.5 : day.other ? 2.8 : 2, 0, 7); g.fill();
    if (day.tick) { g.fillStyle = '#C9B595'; g.fillText(day.tick, x, H - 8); }
  }

  // The worse it gets, the more the threads shake.
  const amp = 1 + heat * 5, hz = 0.9 + heat * 1.6, per = n > 9 ? 2 : 3, gap = Math.min(4.5, 34 / n);
  const wob = (v, ph) => Math.sin(v * 0.021 + ph + t * hz) * amp + Math.sin(v * 0.05 + ph * 2.3 - t * hz * 1.4) * amp * 0.45 + (heat > 0.5 && !still ? (Math.random() - 0.5) * (heat - 0.5) * 5 : 0);
  const thread = (pts, color, cut) => {
    if (pts.length < 2) return;
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = color; g.setLineDash(cut ? [Math.max(0.1, 7 - cut * 7), 3 + cut * 16] : []);
    g.globalAlpha = 0.13 * (1 - cut); g.lineWidth = 8; g.stroke(); g.globalAlpha = 0.92 * (1 - cut); g.lineWidth = 1.7; g.stroke();
    g.globalAlpha = 1; g.setLineDash([]);
  };
  const parts = (pts) => { const out = []; pts.forEach((q, i) => { if (!i || q[0] - pts[i - 1][0] > 5) out.push([]); out.at(-1).push(q); }); return out; };
  g.globalCompositeOperation = 'lighter';
  for (const p of threads) {
    const { m } = p;
    if (p.open) m.lane += (p.lane - m.lane) * k;
    m.shut += ((p.open ? 0 : 1) - m.shut) * k;
    if (p.cutting) m.cut = Math.min(1, m.cut + (still ? 1 : 0.03));
    const rest = (threads.indexOf(p) - (n - 1) / 2) * gap, last = p.out.length - 1;
    for (let j = 0; j < per; j += 1) {
      const calm = [], red = [], back = [], base = rest + (j - 1) * 2.2;
      let end = null;
      for (let x = -6; x <= W + 6; x += 4) {
        const d = pos + (x - mark) / PX;
        let v = 0, kind = calm;
        for (let i = 0; i <= last; i += 1) {
          const q = p.out[i], stop = q.b ?? today, ramp = Math.max(1, Math.min(5, (stop - q.a) / 2));
          if (d <= q.a || (i < last && d >= stop)) continue;
          const up = ease((d - q.a) / ramp), down = ease((stop - d) / ramp), f = i === last ? up * (1 - m.shut * (1 - down)) : up * down;
          if (f > 0.001) { v = f * (i === last ? m.lane - (p.open ? rest : 0) : p.home); kind = i === last && m.shut < 0.5 ? red : back; }
        }
        if (kind === red && x > tipX) break;
        const loose = 1 + Math.min(4, Math.max(0, start - d) * 0.45), q = [x, mid + base * loose + v + wob(x + pos * PX, p.i * 1.7 + j * 0.8)];
        if (Math.abs(v) < 9) calm.push(q);
        if (Math.abs(v) > 3) kind.push(q);
        end = q;
      }
      parts(calm).forEach((q) => thread(q, TINT[(p.i + j * 2) % TINT.length], m.cut));
      parts(back).forEach((q) => thread(q, '#6FCBB3', m.cut));
      parts(red).forEach((q) => thread(q, j === 1 ? '#FFA07C' : '#F2502F', m.cut));
      if (j === 1 && p.open && end && end[0] < W) {
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1 - m.cut; g.fillStyle = '#FF6A45'; g.beginPath(); g.arc(end[0], end[1], 6, 0, 7); g.fill(); g.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
      }
    }
    const tip = p.open && scene.tips.get(p.id);
    if (tip) { tip.style.transform = `translateY(${(mid + m.lane - 18).toFixed(1)}px)`; tip.style.opacity = m.cut ? 1 - m.cut : ''; }
  }
  g.globalCompositeOperation = 'source-over'; g.strokeStyle = g.fillStyle = '#F5E8CF'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(mark, 0); g.lineTo(mark, H - 34); g.stroke(); g.beginPath(); g.arc(mark, H - 30, 6, 0, 7); g.fill();
}

// ---- Movies: half a second of static while the next tape loads ----
export function snow(canvas) {
  if (!canvas || !moving()) return;
  const g = canvas.getContext('2d'), img = g.createImageData(canvas.width, canvas.height), from = performance.now() / 1000;
  canvas.style.opacity = 1;
  run('snow', (time) => {
    const p = (time - from) / 0.48;
    if (!canvas.isConnected) return false;
    if (p >= 1) { canvas.style.opacity = 0; return false; }
    const bar = Math.floor(((Math.max(0, p) * 2.3) % 1) * canvas.height);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 190 + (Math.abs(Math.floor(i / 4 / canvas.width) - bar) < 7 ? 65 : 0);
      img.data[i] = v; img.data[i + 1] = v * 0.72; img.data[i + 2] = v * 0.38; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    canvas.style.opacity = p < 0.6 ? 1 : (1 - p) / 0.4;
    return true;
  });
}
