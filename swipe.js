// Swipe left or right to open the tab beside this one. The same file is in LifeHub, FinanceHub and FitnessHub.
// Needs `touch-action: pan-y pinch-zoom` on the page, or the browser takes the sideways drag for itself.

// Where a drag of `dx` pixels ends up: 1 is the next tab, -1 the one before, 0 stays. `speed` is pixels per ms.
export const turn = (dx, speed, width) => {
  const far = Math.abs(dx) > width * 0.25, flick = Math.abs(dx) > 30 && Math.abs(speed) > 0.35 && speed * dx > 0;
  return far || flick ? -Math.sign(dx) : 0;
};

// page: a touch must start inside this. skip: things that use a sideways drag themselves.
// parts: the elements that slide, looked up each time because the apps redraw. still: true when motion is off.
export function swipe({ page, skip, parts, still = () => false }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), EASE = 'cubic-bezier(.2,.8,.2,1)';
  let d = null, busy = false;
  const beside = (way) => { const now = document.querySelector('nav [aria-current="page"]'); return way > 0 ? now?.nextElementSibling : now?.previousElementSibling; };
  const place = (x) => { for (const el of parts()) el.style.transform = x ? `translateX(${x}px)` : ''; };
  const slide = (from, to, ms, easing) => { if (!still() && !calm.matches) for (const el of parts()) el.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: ms, easing }); };
  const back = () => { if (d?.x) { place(0); slide(d.x, 0, 220, EASE); } d = null; };

  document.addEventListener('touchstart', (e) => {
    if (d) { back(); return; } // a second finger calls it off
    const el = e.target;
    if (busy || e.touches.length > 1 || !el.closest?.(page) || el.closest(skip)) return;
    const { clientX: x0, clientY: y0 } = e.touches[0];
    d = { x0, y0, x: 0, on: false, lastX: x0, lastT: e.timeStamp, speed: 0 };
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!d) return;
    const { clientX, clientY } = e.touches[0], dx = clientX - d.x0, dy = clientY - d.y0;
    if (!d.on) {
      if (Math.hypot(dx, dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) { d = null; return; } // that's a scroll
      d.on = true;
    }
    const ms = e.timeStamp - d.lastT;
    if (ms > 0) { d.speed = (clientX - d.lastX) / ms; d.lastX = clientX; d.lastT = e.timeStamp; }
    d.x = beside(-Math.sign(dx)) ? dx : dx * 0.2; // the first and last tabs pull back
    place(d.x);
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (!d) return;
    const W = innerWidth, way = d.on ? turn(e.changedTouches[0].clientX - d.x0, e.timeStamp - d.lastT > 80 ? 0 : d.speed, W) : 0, next = way && beside(way);
    if (!next) { back(); return; }
    const from = d.x, quick = still() || calm.matches;
    d = null; busy = true;
    place(-way * W);
    slide(from, -way * W, 110, 'ease-out');
    setTimeout(() => {
      busy = false;
      place(0);
      beside(way)?.click(); // the tab's own button, so a swipe does exactly what a tap does
      slide(way * W * 0.6, 0, 240, EASE);
    }, quick ? 0 : 110);
  }, { passive: true });
  document.addEventListener('touchcancel', back, { passive: true });
}
