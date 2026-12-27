// Everything that moves: the swaying line, the slow orbit and the 3D tree. Drawing only, no data is changed here.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let allowed = true;
export const setMotion = (on) => { allowed = on; };
export const moving = () => allowed && !calm.matches;

// One clock for the whole app. It runs only while something on screen needs it, and stops when the app is hidden.
const jobs = new Map();
let frame = 0, last = 0;
function tick(now) {
  frame = 0;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const [key, job] of jobs) if (job(now / 1000, dt) === false) jobs.delete(key);
  wake();
}
function wake() { if (!frame && jobs.size && !document.hidden) frame = requestAnimationFrame(tick); }
export function run(key, job) { if (job) jobs.set(key, job); else jobs.delete(key); last = performance.now(); wake(); }
document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });

// ---- The line: the bends between dots breathe left and right. The dots stay put. ----
export function lineD(ys, X, time) {
  let d = `M${X} ${ys[0]}`;
  for (let k = 1; k < ys.length; k += 1) {
    const a = ys[k - 1], b = ys[k], m = (b - a) / 2, rest = k % 2 ? 7 : -7;
    const s = time === null ? rest : rest * (0.35 + 0.65 * Math.cos(time * 0.9 + k * 0.7)) + 5 * Math.sin(time * 0.6 + k * 1.1);
    d += `C${(X + s).toFixed(1)} ${(a + m * 0.7).toFixed(1)} ${(X + s).toFixed(1)} ${(b - m * 0.7).toFixed(1)} ${X} ${b}`;
  }
  return d;
}
export function sway(path, ys, X, still) {
  if (!path || ys.length < 2 || !moving()) { run('line', null); return; }
  const scroll = path.closest('.scroll'), box = path.closest('.line');
  let skip = 0;
  run('line', (time) => {
    if (!path.isConnected) return false;
    if (still() || (skip = !skip)) return true; // 30 frames a second is plenty for this
    // Only the stretch on screen moves, however long the year gets.
    const top = scroll.scrollTop - box.offsetTop - 200, end = top + scroll.clientHeight + 400;
    let i = 0, j = ys.length - 1;
    while (i < j - 1 && ys[i + 1] < top) i += 1;
    while (j > i + 1 && ys[j - 1] > end) j -= 1;
    const all = lineParts(ys, X, time, i, j);
    path.setAttribute('d', all);
    return true;
  });
}
function lineParts(ys, X, time, i, j) {
  let d = `M${X} ${ys[0]}`;
  for (let k = 1; k < ys.length; k += 1) {
    const a = ys[k - 1], b = ys[k];
    if (k <= i || k > j) { d += `L${X} ${b}`; continue; } // off screen
    const m = (b - a) / 2, rest = k % 2 ? 7 : -7, s = rest * (0.35 + 0.65 * Math.cos(time * 0.9 + k * 0.7)) + 5 * Math.sin(time * 0.6 + k * 1.1);
    d += `C${(X + s).toFixed(1)} ${(a + m * 0.7).toFixed(1)} ${(X + s).toFixed(1)} ${(b - m * 0.7).toFixed(1)} ${X} ${b}`;
  }
  return d;
}

// ---- The orbit is CSS. This keeps it from jumping back whenever the screen is drawn again. ----
export const ORBIT = 160; // seconds for one turn
export const orbitDelay = () => `${-((performance.now() / 1000) % ORBIT).toFixed(2)}s`;

// ---- The tree, in 3D ----
const mix = (a, b, k) => a + (b - a) * k;
function bez(p0, p1, p2, p3, n, out) {
  for (let i = out.length ? 1 : 0; i <= n; i += 1) {
    const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1], a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2]]);
  }
}
// Roots spread below, everything meets in the trunk, and each year forms its own shell of lights further out.
export function grow(blessings, tint) {
  const years = [...new Set(blessings.map((b) => b.y))].sort((a, b) => a - b), out = [];
  years.forEach((y, yi) => {
    const mine = blessings.filter((b) => b.y === y).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)), R = years.length === 1 ? 140 : 70 + (105 * yi) / (years.length - 1);
    mine.forEach((b, j) => {
      const k = out.length, up = 0.12 + (0.86 * (j + 0.5)) / mine.length, flat = Math.sqrt(1 - up * up), az = k * 2.39996 + yi, r = R + 9 * Math.sin(k * 2.4);
      const cx = Math.cos(az), cz = Math.sin(az), tip = [r * flat * cx, r * 1.08 * up + 6, r * flat * cz], w = 6 + 9 * flat;
      const ra = az + 2.6, rr = 88 + 62 * ((k * 0.618) % 1), root = [rr * Math.cos(ra), -196 - 16 * ((k * 0.382) % 1) + rr * 0.1, rr * Math.sin(ra)];
      const waist = [w * 0.45 * Math.cos(az + 1.4), -128, w * 0.45 * Math.sin(az + 1.4)], neck = [w * 1.1 * cx, -72, w * 1.1 * cz], pts = [];
      bez(root, [root[0] * 0.45, root[1] + 14, root[2] * 0.45], [waist[0], -158, waist[2]], waist, 8, pts);
      bez(waist, [waist[0], -106, waist[2]], [neck[0], -96, neck[2]], neck, 5, pts);
      bez(neck, [neck[0], -28, neck[2]], [tip[0] * mix(0.45, 0.8, flat), tip[1] - 46 * up + 30 * flat, tip[2] * mix(0.45, 0.8, flat)], tip, 12, pts);
      out.push({ id: b.id, y, pts, tip, az, tint: tint(yi, years.length) });
    });
  });
  return out;
}

const view = { yaw: 0.4, pitch: 0.12, zoom: 1, x: 0, y: 0, vy: 0, vp: 0, goal: null, quiet: 0 }; // shared, so opening the tree carries on from the same angle
export function resetView() { Object.assign(view, { zoom: 1, x: 0, y: 0, pitch: 0.12, vy: 0, vp: 0, goal: null }); }

export function tree(canvas, threads, { lit, year, full, onPick, onOpen, still }) {
  const g = canvas.getContext('2d'), near = new Map();
  let W = 0, H = 0, unit = 1, tips = [], dirty = true, chosen = lit, only = year;
  const size = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    unit = Math.min(W / 392, H / 424);
    dirty = true;
  };
  const seen = new ResizeObserver(size);
  seen.observe(canvas);
  size();

  function draw(time) {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch), far = 760, k = unit * (full ? view.zoom : 1), ox = W / 2 + (full ? view.x : 0), oy = H / 2 + (full ? view.y : 0);
    const put = ([x, y, z]) => { const a = x * cy + z * sy, b = z * cy - x * sy, yy = y + 10, h = yy * cp - b * sp, d = b * cp + yy * sp, s = (far / (far - d)) * k; return [ox + a * s, oy - h * s, d, s / k]; };
    g.clearRect(0, 0, W, H);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const flat = threads.map((t) => ({ t, p: t.pts.map(put) }));
    flat.sort((a, b) => a.p.at(-1)[2] - b.p.at(-1)[2]); // far ones first
    tips = [];
    for (const { t, p } of flat) {
      const end = p.at(-1), depth = Math.max(0, Math.min(1, (end[2] + 180) / 360)), dim = only && t.y !== only, on = t.id === chosen;
      tips.push({ id: t.id, x: end[0], y: end[1], z: end[2], dim });
      if (on) continue;
      g.globalAlpha = dim ? 0.1 : mix(0.3, 0.95, depth);
      g.strokeStyle = g.fillStyle = t.tint;
      g.lineWidth = mix(0.9, 2, depth) * Math.sqrt(k);
      g.beginPath(); g.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i += 1) g.lineTo(p[i][0], p[i][1]);
      g.stroke();
      g.beginPath(); g.arc(end[0], end[1], mix(2.4, 5, depth) * end[3] * Math.sqrt(k), 0, 7); g.fill();
    }
    const sel = flat.find((f) => f.t.id === chosen);
    if (sel) {
      const { p } = sel, end = p.at(-1);
      g.globalAlpha = 1; g.strokeStyle = g.fillStyle = '#FFF6E0'; g.lineWidth = 3.4 * Math.sqrt(k);
      g.beginPath(); g.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i += 1) g.lineTo(p[i][0], p[i][1]);
      g.stroke();
      const beat = moving() ? (Math.sin(time * 2.2) + 1) / 2 : 0;
      g.globalAlpha = 0.22; g.beginPath(); g.arc(end[0], end[1], (13 + 5 * beat) * Math.sqrt(k), 0, 7); g.fill();
      g.globalAlpha = 1; g.beginPath(); g.arc(end[0], end[1], 8 * Math.sqrt(k), 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }

  const key = full ? 'tree-full' : 'tree';
  run(key, (time, dt) => {
    if (!canvas.isConnected) { seen.disconnect(); return false; }
    if (still?.() && !dirty) return true;
    const go = moving();
    if (view.goal !== null) { // turn a chosen light round to the front
      const d = view.goal - view.yaw;
      view.yaw += go ? d * Math.min(1, dt * 5) : d;
      const e = go ? Math.min(1, dt * 5) : 1; // and level the view, so it lands above the words and not behind them
      view.pitch += (0.15 - view.pitch) * e; view.x -= view.x * e; view.y -= view.y * e; view.zoom += (Math.min(view.zoom, 1.5) - view.zoom) * e;
      if (Math.abs(d) < 0.004 && Math.abs(view.x) + Math.abs(view.y) < 1) view.goal = null;
      dirty = true;
    } else if (!near.size) {
      if (Math.abs(view.vy) + Math.abs(view.vp) > 0.01) {
        view.yaw += view.vy * dt; view.pitch += view.vp * dt; dirty = true;
        const f = Math.exp(-dt * 2.6); view.vy *= f; view.vp *= f;
      }
      view.quiet += dt;
      if (go && (!full || view.quiet > 5)) { view.yaw += dt * 0.14; dirty = true; }
    }
    view.pitch = Math.max(-0.5, Math.min(1.25, view.pitch));
    if (dirty || (go && chosen)) draw(time);
    dirty = false;
    return true;
  });

  let far = 0, start = null, gap = 0, mid = null, tapped = 0;
  const spot = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.onpointerdown = (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    near.set(e.pointerId, spot(e)); view.vy = view.vp = 0; view.goal = null; view.quiet = 0;
    if (near.size === 1) { far = 0; start = performance.now(); } else { far = 99; gap = 0; }
  };
  canvas.onpointermove = (e) => {
    const was = near.get(e.pointerId);
    if (!was) return;
    const now = spot(e), dx = now.x - was.x, dy = now.y - was.y;
    near.set(e.pointerId, now); view.quiet = 0; dirty = true;
    if (near.size === 1) {
      far += Math.hypot(dx, dy);
      if (far < 6) return;
      const sp = 0.0075 / Math.sqrt(full ? view.zoom : 1);
      view.yaw += dx * sp; view.vy = mix(view.vy, dx * sp * 60, 0.4);
      if (full) { view.pitch += dy * sp * 0.8; view.vp = mix(view.vp, dy * sp * 48, 0.4); }
    } else if (full && near.size === 2) {
      const [a, b] = [...near.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (gap) { view.x += m.x - mid.x; view.y += m.y - mid.y; zoomAt(d / gap, m); }
      gap = d; mid = m;
    }
  };
  function zoomAt(by, m) {
    const z = Math.max(0.7, Math.min(5, view.zoom * by)), r = z / view.zoom;
    view.x = (view.x - (m.x - W / 2)) * r + (m.x - W / 2); view.y = (view.y - (m.y - H / 2)) * r + (m.y - H / 2);
    view.zoom = z;
    const lx = W * 0.5 * z, ly = H * 0.5 * z; view.x = Math.max(-lx, Math.min(lx, view.x)); view.y = Math.max(-ly, Math.min(ly, view.y));
    dirty = true;
  }
  const up = (e) => {
    const at = near.get(e.pointerId);
    if (!at) return;
    near.delete(e.pointerId); gap = 0;
    if (e.type === 'pointercancel' || near.size || far >= 6 || performance.now() - start > 500) return;
    if (!full) { onOpen(); return; }
    const hit = tips.filter((t) => !t.dim).map((t) => ({ t, d: Math.hypot(t.x - at.x, t.y - at.y) - t.z * 0.02 })).sort((a, b) => a.d - b.d)[0];
    if (hit && hit.d < 30) { tapped = 0; onPick(hit.t.id); return; }
    if (performance.now() - tapped < 350) { if (view.zoom > 1.3) resetView(); else zoomAt(2.2, at); tapped = 0; } else tapped = performance.now();
    dirty = true;
  };
  canvas.onpointerup = canvas.onpointercancel = up;
  if (full) canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.quiet = 0; zoomAt(Math.exp(-e.deltaY * 0.0016), spot(e)); }, { passive: false });
  canvas.onkeydown = (e) => {
    const s = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
    if (!full && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(); return; }
    if (full && (e.key === '+' || e.key === '=' || e.key === '-')) { zoomAt(e.key === '-' ? 0.8 : 1.25, { x: W / 2, y: H / 2 }); return; }
    if (s) { e.preventDefault(); view.yaw += s[0]; view.pitch += s[1]; view.quiet = 0; dirty = true; }
  };
  return {
    pick(id) {
      chosen = id; dirty = true; view.quiet = 0;
      const t = threads.find((x) => x.id === id);
      if (!t || !full) return;
      const want = t.az - Math.PI / 2, turn = 2 * Math.PI; // the shortest way round
      view.goal = view.yaw + ((((want - view.yaw) % turn) + turn * 1.5) % turn) - turn / 2;
      view.vy = view.vp = 0;
    },
    year(y) { only = y; dirty = true; },
    zoom(by) { view.quiet = 0; zoomAt(by, { x: W / 2, y: H / 2 }); },
    reset() { resetView(); dirty = true; },
  };
}
