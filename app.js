import * as c from './core.js';
import * as store from './store.js';
import * as phone from './phone.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const ICON = {
  line: 'M12 3v18M12 14c0-4 6-2 6-7M18 7V4', goals: 'M5 21V4M5 4h13l-3 4.5 3 4.5H5', projects: 'M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', check: 'm5 12 5 5 9-10', plus: 'M12 5v14M5 12h14',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0', down: 'm6 9 6 6 6-6', x: 'M6 6l12 12M18 6 6 18', next: 'm9 6 6 6-6 6',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
};
const icon = (n, size = 24, w = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const btn = (act, label, cls = '', attr = '') => `<button class="${cls}" data-act="${act}" ${attr}>${label}</button>`;
const seg = (act, opts, now) => `<div class="seg">${opts.map(([v, l]) => btn(act, l, '', `data-v="${esc(v)}" aria-pressed="${v === now}"`)).join('')}</div>`;

let db;
let broken = false; // true when saved data couldn't be read: never write over it
let t = c.today();
const S = { tab: 'line', view: 'line', goals: 'map', look: null, shown: 60, open: null, filter: 'All', sheet: null, j: null, locked: false, q: '', gh: { busy: false, err: '' }, backupErr: '' };

// ---- Saving ----
let backupTimer;
async function commit(message, undo) {
  c.countJournal(db);
  try {
    await store.save(db);
  } catch (e) {
    toast(`Not saved: ${e?.message ?? 'the phone refused'}. Check your free space`);
    throw e;
  }
  phone.updateWidget(db);
  phone.schedule(db).catch(() => {});
  clearTimeout(backupTimer);
  backupTimer = setTimeout(backupNow, 1500);
  render();
  if (message) toast(message, undo);
}
async function backupNow() {
  try { await store.backup(db); S.backupErr = ''; if (phone.isNative()) localStorage.setItem('lh.backupAt', new Date().toISOString()); } catch (e) { S.backupErr = e?.message ?? 'unknown problem'; }
  if (S.sheet?.kind === 'settings') renderOver();
}
let toastTimer;
let undoing;
function toast(text, undo) {
  undoing = undo;
  $('#toast').innerHTML = `<div class="toast"><span>${esc(text)}</span>${undo ? btn('undo', 'Undo') : ''}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; undoing = null; }, undo ? 6000 : 3500);
}
// Change data, save, and offer to put it back.
function change(message, fn) {
  const before = structuredClone(db);
  fn();
  return commit(message, () => { db = before; commit('Undone'); });
}

// ---- Screens ----
const urls = new Map(); // photos already opened this session
const goal = (id) => db.goals.find((g) => g.id === id);
const progress = (g) => (g.target ? `${c.count(g)} of ${g.target} ${g.unit}` : g.logs.at(-1)?.n ? g.logs.at(-1).n : g.logs.length ? `${g.logs.length} ${g.logs.length === 1 ? 'time' : 'times'}` : 'Not started');
const photoTag = (id, cls, alt) => `<img class="${cls}" data-photo="${esc(id)}" ${urls.has(id) ? `src="${urls.get(id)}"` : ''} alt="${alt}">`;

function rowHtml(r) {
  const label = (s, cls = '') => `<span class="mono ${cls}">${s}</span>`;
  const day = label(c.shortDay(r.d) + (c.yearOf(r.d) !== c.yearOf(t) ? ` ${c.yearOf(r.d)}` : ''));
  switch (r.kind) {
    case 'today': if (db.entries[t]) return btn('entrySheet', `<span class="grow">${label(c.beforeLine(t) ? 'Tonight, warming up' : 'Tonight')}<span class="clip">${esc(db.entries[t].text)}</span></span>${db.entries[t].photo ? photoTag(db.entries[t].photo, 'thumb', 'Photo from tonight') : ''}`, 'row wide', `data-node="today" data-d="${t}"`);
      return `<div class="row" data-node="today">${label(c.beforeLine(t) ? 'Tonight, warming up' : 'Tonight')}<b>Not written yet</b></div>`;
    case 'check': return `<div class="row" data-node="check"><button class="drift check" data-act="startCheck"><span class="grow">${label(`${c.monthName(c.monthOf(t))} check-in`)}<b>How is life going overall?</b><span class="soft">${readCheck() ? 'You were partway through. Carry on' : '7 taps. Goes away after a week'}</span></span>${icon('next', 20, 2.5)}</button></div>`;
    case 'drift': return `<div class="row" data-node="drift" data-goal="${r.g.id}"><button class="drift" data-act="driftSheet" data-id="${r.g.id}">${label('Branching off', 'hot')}<b>${esc(r.g.title)}</b><span class="soft">Quiet for ${r.drift.quiet} days. Log it or prune it</span></button></div>`;
    case 'plan': return btn('goalSheet', `${label('Planned', 'teal')}<b>${esc(r.g.title)}</b><span class="soft">${r.g.plan === t ? 'Today' : c.fmt(r.g.plan, { weekday: 'long', day: 'numeric', month: 'long' })}</span>`, 'row', `data-node="plan" data-id="${r.g.id}"`);
    case 'late': return btn('write', `${label('Yesterday, still open')}<b>Write ${c.fmt(r.d, { weekday: 'long' })}, one day late</b>`, 'row', `data-node="late" data-d="${r.d}"`);
    case 'entry': return btn('entrySheet', `<span class="grow">${day}<span class="clip">${esc(r.e.text)}</span></span>${r.e.photo ? photoTag(r.e.photo, 'thumb', 'Photo from this day') : ''}`, 'row wide', `data-node="entry" data-d="${r.d}"`);
    case 'release': return btn('toProject', `${day}<b>${esc(r.name)} ${esc(r.v)} released</b>`, 'row', `data-node="release" data-name="${esc(r.name)}"`);
    case 'log': return btn('goalSheet', `${day}<b>${esc(r.g.title)}</b><span class="soft">${r.note ? esc(r.note) : r.g.target ? `${r.n} of ${r.g.target} ${esc(r.g.unit)}` : 'Logged'}</span>`, 'row', `data-node="log" data-id="${r.g.id}" data-goal="${r.g.id}" data-i="${r.i}"`);
    case 'pruned': return btn('goalSheet', `${day}<span class="soft">Pruned ${esc(r.g.title)}</span>`, 'row', `data-node="pruned" data-id="${r.g.id}" data-goal="${r.g.id}"`);
    case 'done': return btn('goalSheet', `${day}<b class="teal">${esc(r.g.title)} is done</b>`, 'row', `data-node="done" data-id="${r.g.id}"`);
    default: return `<div class="row" data-node="start">${day}<b>2027 starts here</b></div>`;
  }
}

function lineScreen() {
  const written = !!db.entries[t], st = c.streak(db.entries, t);
  const rows = S.view === 'line' ? c.timeline(db, t) : [];
  const bar = written
    ? `<span class="grow"><b>${st.n > 1 ? `${st.n} nights in a row` : 'Tonight is written'}</b><span>Tap to read tonight's entry</span></span><i>${icon('check', 26)}</i>`
    : `<span class="grow"><b>How was today?</b><span>${st.n > 1 ? (st.late ? `Write yesterday too and keep your ${st.n} nights` : `${st.n} nights in a row. Keep it going`) : 'One minute of talking is enough'}</span></span><i>${icon('mic', 26)}</i>`;
  return `<main class="scroll" id="scroll" ${S.view !== 'year' ? 'style="padding-bottom:calc(var(--bottom) + 212px)"' : ''}>
    <header class="top"><div><p class="mono">${c.dayLabel(t)}</p><h1 class="date">${c.fmt(t, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}</h1></div>${btn('settings', icon('gear'), 'round', 'aria-label="Settings"')}</header>
    ${seg('view', [['line', 'Line'], ['journal', 'Journal'], ['year', 'Year']], S.view)}
    ${S.view === 'line' ? `<div class="line" id="line">${rows.slice(0, S.shown).map(rowHtml).join('')}${rows.length > S.shown ? btn('older', 'Show older', 'link pad') : ''}</div>` : S.view === 'journal' ? journalPage() : yearHtml()}
  </main>
  ${S.view !== 'year' ? btn(written ? 'entrySheet' : 'write', bar, `tonight ${written ? 'quiet' : ''}`, `data-d="${t}"`) : ''}`;
}

function yearHtml() {
  const y = Math.max(c.yearOf(t), c.yearOf(c.LINE_START)), s = c.yearStats(db.entries, y, t);
  const months = Array.from({ length: 12 }, (_, m) => {
    const first = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    let dots = '', n = 0;
    for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = c.addDays(d, 1)) { dots += `<i class="${dayState(d, s.first)}"></i>`; if (db.entries[d]) n += 1; }
    return btn('month', `<span class="mono">${c.fmt(first, { month: 'short' }).slice(0, 3)}</span>${dots}`, 'month', `data-m="${first}" aria-label="${c.fmt(first, { month: 'long' })}, ${n} days written"`);
  }).join('');
  return `<div class="year"><p class="big">${s.written}</p><p class="soft">${s.written === 1 ? 'day' : 'days'} written, ${s.missed} missed, ${s.left} to go</p>
    <div class="months">${months}</div>
    <p class="legend"><span><i class="on"></i>Written</span><span><i class="miss"></i>Missed</span><span><i></i>Ahead</span></p></div>`;
}
// Every entry in full, newest first. Search filters the same list.
function journalPage() {
  return Object.keys(db.entries).length ? `<label class="field search">Search your journal<input id="q" type="search" value="${esc(S.q)}" placeholder="A word, a name, a place" autocomplete="off"></label><div id="found">${foundHtml()}</div>`
    : '<p class="empty">Everything you write shows up here, so you can read it back any time.</p>';
}
const dayState = (d, first) => (db.entries[d] ? 'on' : d === t ? 'now' : first && d > first && d < c.addDays(t, -1) ? 'miss' : '');
function foundHtml() {
  const hits = S.q.trim() ? c.search(db.entries, S.q) : Object.entries(db.entries).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  if (!hits.length) return `<p class="empty">Nothing with "${esc(S.q)}" yet</p>`;
  let month = '';
  return hits.slice(0, S.shown).map(([d, e]) => {
    const head = d.slice(0, 7) === month ? '' : `<h2 class="part">${c.fmt(d, { month: 'long', year: 'numeric' })}</h2>`;
    month = d.slice(0, 7);
    return `${head}${btn('entrySheet', `<span class="mono">${c.fmt(d, { weekday: 'long', day: 'numeric' })}${c.beforeLine(d) ? '' : `, day ${c.dayNo(d)}`}</span>${e.photo ? photoTag(e.photo, 'full', 'Photo from this day') : ''}<span class="clip long">${esc(e.text)}</span>`, 'hit', `data-d="${d}"`)}`;
  }).join('') + (hits.length > S.shown ? btn('older', 'Show older', 'link') : '');
}

const RANK = ['', '1st', '2nd', '3rd', '4th'];
const openGoals = (area) => db.goals.filter((g) => g.area === area && !g.pruned && !c.isDone(g)).sort((a, b) => (a.rank || 9) - (b.rank || 9));
const inFocus = (g) => !g.pruned && !c.isDone(g) && g.quest === c.quarter(t);
const reached = (g) => g.target > 0 && c.count(g) >= g.target;
const status = (g) => { const d = c.drift(g, t); return g.pruned ? `Pruned ${c.shortDay(g.pruned.d)}` : c.isDone(g) ? 'Done' : d ? `Quiet for ${d.quiet} days` : g.plan && g.plan >= t ? `Planned ${c.fmt(g.plan, { weekday: 'short' })}` : g.target ? `${c.count(g)} of ${g.target}` : g.logs.length ? progress(g) : ''; };

// ---- Goals: a line map. Each category branches off the year; its most important goal is the first stop. ----
function stopHtml(g) {
  const done = c.isDone(g), d = c.drift(g, t), r = [16, 23, 20, 18, 16][g.rank || 0], len = 2 * Math.PI * r, part = done ? 1 : d ? 0.5 : g.target ? c.count(g) / g.target : 0;
  const say = status(g);
  return btn('goalSheet', `<svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true"><circle cx="28" cy="28" r="${r}" class="ring ${inFocus(g) ? 'focus' : ''} ${done ? 'full' : ''}"/>${part ? `<circle cx="28" cy="28" r="${r}" class="arc" stroke-dasharray="${(len * part).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 28 28)"/>` : ''}${done ? '<path d="m21 28 5 5 9-10" class="tickmark"/>' : ''}</svg><span class="stopname">${esc(g.title)}</span>${say ? `<span class="stopsay">${esc(say)}</span>` : ''}`,
    `stop r${g.rank || 0} ${d ? 'late' : ''}`, `data-id="${g.id}" aria-label="${esc([g.title, g.rank && `${RANK[g.rank]} in ${g.area}`, inFocus(g) && 'in focus', say || 'not started'].filter(Boolean).join(', '))}"`);
}
function goalsScreen() {
  const live = db.goals.filter((g) => !g.pruned), pruned = db.goals.filter((g) => g.pruned), wait = c.daysBetween(t, c.LINE_START), focus = live.filter(inFocus).length;
  const areas = c.byArea(live).map(({ area, goals }) => {
    let tracks = '';
    for (let i = 0; i < goals.length; i += 4) tracks += `<div class="track">${goals.slice(i, i + 4).map(stopHtml).join('')}</div>`; // more than four goals: a second branch
    return `<section class="area"><h2>${esc(area)}</h2>${tracks || `<div class="track none">${btn('goalForm', `<svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true"><circle cx="28" cy="28" r="18" class="ring"/><path d="M28 21v14M21 28h14" class="add"/></svg><span class="stopname soft">Add one</span>`, 'stop', `data-area="${esc(area)}" aria-label="Add a goal to ${esc(area)}"`)}</div>`}</section>`;
  }).join('');
  const wheel = S.goals === 'wheel';
  return `<main class="scroll" id="scroll"><header class="top"><div><p class="mono">${c.beforeLine(t) ? `Starts in ${wait} ${wait === 1 ? 'day' : 'days'}` : `${live.filter(c.isDone).length} of ${live.length} done`}</p><h1>${c.quarter(t).slice(0, 4)} goals</h1></div>${btn('goalForm', icon('plus'), 'round', 'aria-label="Add a goal"')}</header>
    ${seg('goalsView', [['map', 'Map'], ['wheel', 'Wheel']], S.goals)}
    ${wheel ? wheelPage() : `<p class="key"><i></i>${focus ? "Filled stops are what you're focusing on now" : `Tap a stop to focus on it. Pick up to ${c.FOCUS_MAX}`}</p>
    <div class="map" id="map">${areas}</div>
    ${pruned.length ? `<section><h2 class="part">Pruned</h2>${pruned.map((g) => btn('goalSheet', `<span class="grow soft">${esc(g.title)}</span><span class="mono">${c.shortDay(g.pruned.d)}</span>`, 'pruned', `data-id="${g.id}"`)).join('')}</section>` : ''}`}</main>`;
}

// ---- Goals: the wheel. Five short tracks for each part of life, lit from the middle out. ----
const RINGS = [42, 58, 74, 90, 106], WEDGE = 360 / c.AREAS.length;
const polar = (r, deg, x, y) => { const a = deg * Math.PI / 180; return `${(x + r * Math.sin(a)).toFixed(2)} ${(y - r * Math.cos(a)).toFixed(2)}`; };
const curve = (r, i, gap) => { const pad = gap / r * 180 / Math.PI; return `M${polar(r, i * WEDGE - WEDGE / 2 + pad, 186, 158)}A${r} ${r} 0 0 1 ${polar(r, i * WEDGE + WEDGE / 2 - pad, 186, 158)}`; };
// score: null leaves a gap (skipped), 0 shows empty tracks (not answered yet)
const tracks = (score, low = []) => c.AREAS.map((a, i) => (score(a) == null ? '' : RINGS.map((r, k) => `<path d="${curve(r, i, 8.5)}" stroke="${k >= score(a) ? '#33261A' : low.includes(a) ? '#E8603C' : '#F59A2E'}"/>`).join(''))).join('');
// Parts that share the lowest score are marked, unless that is every part there is.
const marked = (k) => { const low = c.lowest(k); return low.length > 1 && low.length === Object.keys(k.s).length ? [] : low; };
const step = (n) => (n > 0 ? `, up ${n}` : n < 0 ? `, down ${-n}` : '');
function wheelSvg(k, last, lastName) {
  const move = (a) => (k ? c.moved(k, last, a) : 0), any = c.AREAS.some(move);
  const labels = c.AREAS.map((a, i) => {
    const [x, y] = polar(121, i * WEDGE, 186, 158).split(' ').map(Number), side = Math.round(x) - 186, top = side ? y - 2 : y < 158 ? y - 19 : y + 14, n = move(a);
    const put = (dy, cls, text) => `<text x="${x}" y="${top + dy}" text-anchor="${side ? (side > 0 ? 'start' : 'end') : 'middle'}" class="${cls}">${text}</text>`;
    return put(k ? 0 : 6, 'name', esc(a)) + (k ? put(17, n > 0 ? 'up' : n < 0 ? 'down' : '', k.s[a] ? `${k.s[a]} of 5${step(n)}` : 'Skipped') : '');
  }).join('');
  const was = any ? `<g stroke="#F5E8CF" stroke-width="3"><path d="M2 12H22"/>${c.AREAS.map((a, i) => (move(a) ? `<path d="${curve(RINGS[last.s[a] - 1] + 8, i, 5)}"/>` : '')).join('')}</g><text x="30" y="17">${lastName}</text>` : '';
  const say = k ? [...c.AREAS.map((a) => `${a} ${k.s[a] ? `${k.s[a]} of 5${step(move(a))}` : 'skipped'}`), `joy ${k.joy ? `${k.joy} of 5` : 'skipped'}`].join('. ') : 'An empty wheel';
  return `<svg class="wheel" viewBox="0 0 372 320" role="img" aria-label="${esc(say)}"><g stroke-width="11">${tracks((a) => (k ? k.s[a] : 0), k ? marked(k) : [])}</g>${was}${labels}<text x="186" y="${k ? 153 : 163}" text-anchor="middle">Joy</text>${k ? `<text x="186" y="174" text-anchor="middle" class="${k.joy ? 'joy' : ''}">${k.joy || 'Skipped'}</text>` : ''}</svg>`;
}
const mini = (k) => `<svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="28" fill="#241A11"/>${c.AREAS.map((a, i) => { const r = 3 + k.s[a] * 5; return k.s[a] ? `<path d="M30 30L${polar(r, (i - 0.5) * WEDGE, 30, 30)}A${r} ${r} 0 0 1 ${polar(r, (i + 0.5) * WEDGE, 30, 30)}Z" fill="${marked(k).includes(a) ? '#E8603C' : '#F59A2E'}" stroke="#17100A" stroke-width="1.5"/>` : ''; }).join('')}</svg>`;
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
function checkSay(k, last, lastName) {
  const low = c.lowest(k), n = Object.keys(k.s).length, moves = c.AREAS.filter((a) => c.moved(k, last, a)), up = moves.filter((a) => c.moved(k, last, a) > 0).length;
  const first = !n ? 'You skipped every part this time, so only joy has a score.' : !low.length ? `${n < c.AREAS.length ? 'Everything you scored' : 'Everything'} is right where you want it.`
    : low.length === n && n > 1 ? `Everything you scored is level, at ${k.s[low[0]]} of 5.` : low.length > 1 ? `${and(low)} are level, and furthest from where you want them.` : `${low[0]} is furthest from where you want it.`;
  const then = !last ? '' : !moves.length ? ` Nothing moved since ${lastName}.` : moves.length > 2 ? ` ${[up && `${up} went up`, moves.length - up && `${moves.length - up} went down`].filter(Boolean).join(' and ')} since ${lastName}.`
    : ` ${moves.map((a) => `${a} went ${c.moved(k, last, a) > 0 ? 'up' : 'down'} ${Math.abs(c.moved(k, last, a))}`).join(', ')}.`;
  return first + then;
}
function wheelPage() {
  const months = c.checkMonths(db), now = c.monthOf(t), draft = readCheck();
  const start = btn('startCheck', draft ? 'Carry on with your check-in' : months.length ? `Start the ${c.monthName(now)} check-in` : 'Start my first check-in', 'main');
  if (!months.length) return `${wheelSvg()}<p class="wsay">Seven quick questions about how life is going, one tap each. Your answers fill in the wheel.</p>${start}`;
  const m = db.checks[S.look] ? S.look : months.at(-1), k = db.checks[m], before = c.checkBefore(db, m), last = db.checks[before], latest = m === months.at(-1);
  const low = c.lowest(k), busy = db.goals.filter((g) => marked(k).includes(g.area) && inFocus(g)), name = c.monthName(m, c.yearOf(m) === c.yearOf(t) ? undefined : { month: 'long', year: 'numeric' });
  const pick = !low.length ? '' : btn('pickSheet', busy.length ? 'Pick something else' : low.length > 1 ? 'Pick one thing to work on' : `Pick one thing for ${esc(low[0])}`, busy.length ? 'plain' : 'main');
  return `${wheelSvg(k, last, before && c.monthName(before))}<h2>${name} check-in</h2><p class="wsay">${esc(checkSay(k, last, before && c.monthName(before)))}${latest && busy.length ? ` You're focusing on ${esc(and(busy.map((g) => g.title)))}.` : ''}</p>
    ${k.note ? `<p class="wnote">${esc(k.note)}</p>` : ''}
    ${!latest ? '' : m === now && !draft ? pick : start}
    <div class="months-row">${months.map((x) => btn('look', `${mini(db.checks[x])}<span>${c.monthName(x, { month: 'short' }).slice(0, 3)}${c.yearOf(x) === c.yearOf(t) ? '' : ` ${c.yearOf(x)}`}</span>`, '', `data-m="${x}" aria-pressed="${x === m}" aria-label="${c.monthName(x, { month: 'long', year: 'numeric' })}"`)).join('')}${months.length > 1 && months.length < 4 ? '<p class="soft small">Tap a month to look back</p>' : ''}</div>
    ${m === now && !draft ? btn('redoSheet', `Do ${c.monthName(now)} again`, 'link') : ''}`;
}
function drawMap() {
  const map = $('#map');
  if (!map) return;
  $('svg.trace', map)?.remove();
  let d = '', dots = '', end = 0;
  for (const track of map.querySelectorAll('.track')) {
    const y = track.offsetTop + 28, last = track.lastElementChild, from = Math.max(0, y - 70);
    const path = `M26 ${from}C26 ${y - 20} 34 ${y} 62 ${y}H${last.offsetLeft + last.offsetWidth / 2}`;
    if (track.classList.contains('none')) dots += path; else d += path;
    end = from;
  }
  map.insertAdjacentHTML('afterbegin', `<svg class="trace" width="${map.offsetWidth}" height="${map.offsetHeight}" fill="none" stroke-width="6" stroke-linecap="round" aria-hidden="true"><path d="${dots}" stroke="#6B563C" stroke-dasharray="1 12"/><path d="M26 0V${end}${d}" stroke="#F59A2E"/></svg>`);
}

const ago = (iso) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!iso || Number.isNaN(min)) return '';
  const say = (n, w) => `${n} ${w}${n === 1 ? '' : 's'} ago`;
  if (min < 2) return 'just now';
  if (min < 60) return say(min, 'min').replace('mins', 'min');
  if (min < 1440) return say(Math.round(min / 60), 'hour');
  const d = Math.round(min / 1440);
  return d < 14 ? say(d, 'day') : d < 60 ? say(Math.round(d / 7), 'week') : say(Math.round(d / 30), 'month');
};
function projectsScreen() {
  const at = localStorage.getItem('lh.ghAt'), list = db.projects.filter((p) => S.filter === 'All' || p.status === S.filter);
  return `<main class="scroll" id="scroll"><header class="top"><div><p class="mono ${S.gh.err ? 'hot' : ''}">${S.gh.busy ? 'Reading GitHub' : S.gh.err ? esc(S.gh.err) : at ? `Read from GitHub ${ago(at)}` : 'Not read from GitHub yet'}</p><h1>Projects</h1></div><div class="pair">${btn('readGithub', icon('refresh'), `round ${S.gh.busy ? 'busy' : ''}`, 'aria-label="Read GitHub again"')}${btn('projectForm', icon('plus'), 'round', 'aria-label="Add a project"')}</div></header>
    <div class="chips">${['All', 'Live', 'Building', 'Paused'].map((f) => btn('filter', f, 'chip', `data-v="${f}" aria-pressed="${S.filter === f}"`)).join('')}</div>
    ${list.map((p) => {
      const open = S.open === p.id;
      return `<article class="project"><button data-act="project" data-id="${p.id}" aria-expanded="${open}"><i class="dot ${p.status}"></i><span class="grow"><b>${esc(p.name)}</b><span class="soft">${p.status}${p.updated ? `, updated ${ago(p.updated)}` : ''}</span></span><span class="mono v">${esc(p.v)}</span><span class="turn ${open ? 'up' : ''}">${icon('down', 18)}</span></button>
      ${open ? `<div class="inside">${p.err ? `<p class="hot">${esc(p.err)}</p>` : ''}<p>${p.next ? `<b class="amber">Next</b> ${esc(p.next)}` : '<span class="soft">Nothing planned next</span>'}</p>${p.log.map((l) => `<div class="log"><span class="mono">${l.d ? c.fmt(l.d, { day: 'numeric', month: 'short' }) : ''}</span><span>${esc(l.t)}</span></div>`).join('')}${btn('projectForm', 'Edit', 'link', `data-id="${p.id}"`)}</div>` : ''}</article>`;
    }).join('') || `<p class="empty">Nothing is ${S.filter === 'All' ? 'here yet' : S.filter.toLowerCase()} right now</p>`}</main>`;
}

const TABS = [['line', 'Timeline'], ['goals', 'Goals'], ['projects', 'Projects']];
function render() {
  if (broken) return;
  const base = $('#base'), key = S.locked ? 'lock' : db.welcomed ? S.tab + S.view + S.goals : 'hello', same = base.dataset.key === key, top = $('#scroll')?.scrollTop ?? 0;
  base.dataset.key = key;
  if (S.locked) base.innerHTML = `<main class="gate"><span class="seal">${icon('lock', 40)}</span><h1>LifeHub is locked</h1>${btn('unlock', 'Unlock', 'main')}${db.entries[t] ? '' : btn('write', 'Just write tonight', 'plain', `data-d="${t}"`)}</main>`;
  else if (!db.welcomed) base.innerHTML = `<main class="gate start"><svg viewBox="0 0 390 300" aria-hidden="true"><g fill="none" stroke-width="30"><path d="M-40 280C190 280 160 60 430 60" stroke="#F59A2E"/><path d="M-40 310C190 310 160 90 430 90" stroke="#B9471F"/><path d="M-40 340C190 340 160 120 430 120" stroke="#7A2F17"/></g></svg><h1>One line for your whole year</h1><p>Your journal, goals and projects, kept on this phone only.</p>${btn('begin', 'Start my line', 'main')}${btn('restore', 'I have a LifeHub file', 'plain')}</main>`;
  else base.innerHTML = `${{ line: lineScreen, goals: goalsScreen, projects: projectsScreen }[S.tab]()}<div class="fade ${S.tab === 'line' && S.view !== 'year' ? 'tall' : ''}"></div>
    <nav aria-label="Main">${TABS.map(([id, l]) => btn('tab', `${icon(id)}<span>${l}</span>`, '', `data-v="${id}" ${S.tab === id ? 'aria-current="page"' : ''}`)).join('')}</nav>`;
  if (same && $('#scroll')) $('#scroll').scrollTop = top;
  drawLine();
  drawMap();
  $('.months-row [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  photos();
  renderOver();
}

// ---- The line itself, drawn from where the rows ended up on screen ----
function drawLine() {
  const box = $('#line');
  if (!box) return;
  $('svg.trace', box)?.remove();
  const X = 30, nodes = [...box.querySelectorAll('[data-node]')].map((el) => ({ el, kind: el.dataset.node, goal: el.dataset.goal, i: Number(el.dataset.i), y: el.offsetTop + (['drift', 'check'].includes(el.dataset.node) ? 22 : 11) }));
  const H = box.offsetHeight, wave = (x, a, b, k) => { const m = (b - a) / 2, s = k % 2 ? 7 : -7; return `C${x + s} ${a + m * 0.7} ${x + s} ${b - m * 0.7} ${x} ${b}`; };
  const lane = {}, out = [], dots = [];
  const main = nodes.filter((n) => n.kind !== 'drift' && n.kind !== 'pruned' && n.kind !== 'plan');
  // A branch leaves the line at the goal's last log and climbs to where it is now.
  const branch = (from, x, to, color, home) => {
    const bend = Math.min(56, Math.max(20, (from - to) / 2));
    let d = `M${X} ${from}C${X} ${from - bend * 0.6} ${x} ${from - bend * 0.4} ${x} ${from - bend}`;
    d += home ? `L${x} ${to + bend}C${x} ${to + bend * 0.4} ${X} ${to + bend * 0.6} ${X} ${to}` : `L${x} ${to}`;
    out.push(`<path d="${d}" stroke="${color}" stroke-width="3"/>`);
  };
  const lastLog = (id) => nodes.find((n) => n.kind === 'log' && n.goal === id)?.y ?? nodes.find((n) => n.kind === 'start')?.y ?? H;
  nodes.filter((n) => n.kind === 'drift').forEach((n, k) => {
    const x = (lane[n.goal] = 50 + Math.min(k, 2) * 10);
    branch(lastLog(n.goal), x, n.y, '#E8603C');
    dots.push(`<circle cx="${x}" cy="${n.y}" r="7" fill="#E8603C"/>`);
  });
  for (const g of db.goals) {
    const logs = nodes.filter((n) => n.kind === 'log' && n.goal === g.id);
    // Times it drifted and came back stay visible as a loop.
    for (let k = 0; g.rhythm && k + 1 < logs.length; k += 1) if (c.daysBetween(g.logs[logs[k + 1].i].d, g.logs[logs[k].i].d) >= g.rhythm) branch(logs[k + 1].y, 58, logs[k].y, '#7CC4B0', true);
    const cut = nodes.find((n) => n.kind === 'pruned' && n.goal === g.id);
    if (cut) { branch(Math.max(cut.y + 40, lastLog(g.id)), 58, cut.y, '#A08B6C'); dots.push(`<path d="M50 ${cut.y + 3}l16-6" stroke="#A08B6C" stroke-width="3"/>`); }
  }
  let d = '';
  main.forEach((n, k) => { d += k ? wave(X, main[k - 1].y, n.y, k) : `M${X} ${n.y}`; });
  const dia = (y, f) => `<path d="m${X} ${y - 9} 9 9-9 9-9-9z" fill="${f}"/>`;
  for (const n of nodes) {
    if (n.kind === 'today') dots.push(`<circle cx="${X}" cy="${n.y}" r="10" fill="${db.entries[t] ? '#F59A2E' : '#17100A'}" stroke="#F59A2E" stroke-width="4"/>`);
    else if (n.kind === 'check') dots.push(`<circle cx="${X}" cy="${n.y}" r="12" fill="#F5E8CF"/><path d="M${X} ${n.y - 10}v20M${X - 8.7} ${n.y - 5}l17.4 10M${X - 8.7} ${n.y + 5}l17.4-10" stroke-width="2"/>`);
    else if (n.kind === 'late') dots.push(`<circle cx="${X}" cy="${n.y}" r="7" fill="#17100A" stroke="#E8603C" stroke-width="3"/>`);
    else if (n.kind === 'release') dots.push(`<path d="m${X} ${n.y - 11} 10 5.5v11l-10 5.5-10-5.5v-11z" fill="#F59A2E"/>`);
    else if (n.kind === 'log' || n.kind === 'done') dots.push(dia(n.y, '#7CC4B0'));
    else if (n.kind === 'plan') dots.push(`<path d="m${X} ${n.y - 8} 8 8-8 8-8-8z" fill="#17100A" stroke="#7CC4B0" stroke-width="3"/>`);
    else if (n.kind === 'entry' || n.kind === 'start') dots.push(`<circle cx="${X}" cy="${n.y}" r="8" fill="#F5E8CF"/>`);
  }
  box.insertAdjacentHTML('afterbegin', `<svg class="trace" width="84" height="${H}" fill="none" stroke-linecap="round" aria-hidden="true"><path d="M${X} ${nodes[0].y}V-14" stroke="#6B563C" stroke-width="3" stroke-dasharray="3 6"/>${out.join('')}<path d="${d}" stroke="#F59A2E" stroke-width="5"/><g stroke="#17100A" stroke-width="3">${dots.join('')}</g></svg>`);
}

// Photos load only when their row comes near the screen.
const near = new IntersectionObserver((seen) => seen.forEach(async ({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  near.unobserve(target);
  const id = target.dataset.photo;
  if (!urls.has(id)) { const blob = await store.getPhoto(id).catch(() => null); if (blob) urls.set(id, URL.createObjectURL(blob)); }
  if (urls.has(id)) { target.onload = () => target.closest('.sheet') || drawLine(); target.src = urls.get(id); } else target.remove();
}), { rootMargin: '400px' });
const photos = () => document.querySelectorAll('img[data-photo]:not([src])').forEach((el) => near.observe(el));

// ---- Sheets ----
const sheetBody = {
  entry({ d, raw, sure }) {
    const e = db.entries[d];
    return `<p class="mono">${c.shortDay(d)} ${c.yearOf(d)}${c.beforeLine(d) ? '' : `, day ${c.dayNo(d)}`}</p>${e.photo ? photoTag(e.photo, 'full', 'Photo from this day') : ''}<p class="read">${esc(raw ? e.raw : e.text)}</p>
      ${e.raw && e.raw !== e.text ? btn('sheet', raw ? 'Show the tidy version' : 'Show what I said', 'link', `data-k="raw" data-v="${raw ? '' : 1}"`) : ''}
      ${sure ? `<p>Delete this day? Its photo goes too.</p><div class="two">${btn('sheet', 'Keep it', 'plain', 'data-k="sure" data-v=""')}${btn('deleteEntry', 'Delete', 'danger', `data-d="${d}"`)}</div>` : `<div class="two">${btn('editEntry', 'Edit', 'plain', `data-d="${d}"`)}${btn('sheet', 'Delete', 'plain', 'data-k="sure" data-v="1"')}</div>`}`;
  },
  month({ m }) {
    const pad = (new Date(m + 'T00:00:00Z').getUTCDay() + 6) % 7, first = c.yearStats(db.entries, c.yearOf(m), t).first;
    let days = '<span></span>'.repeat(pad);
    for (let d = m; d.slice(0, 7) === m.slice(0, 7); d = c.addDays(d, 1)) {
      const s = dayState(d, first), n = Number(d.slice(8)), can = c.canWrite(db.entries, d, t);
      days += s === 'on' || can ? btn(s === 'on' ? 'entrySheet' : 'write', n, s, `data-d="${d}" aria-label="${n}, ${s === 'on' ? 'read' : 'write'}"`) : `<span class="${s}">${n}</span>`;
    }
    return `<h2>${c.fmt(m, { month: 'long', year: 'numeric' })}</h2><div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => `<span class="mono">${x}</span>`).join('')}${days}</div>`;
  },
  drift({ id }) {
    const g = goal(id), d = c.drift(g, t) ?? { quiet: 0 }, sat = c.nextSaturday(t);
    return `<p class="mono">${d.moved ? `Last moved ${c.fmt(d.since, { day: 'numeric', month: 'short' })}` : 'Not started yet'}</p><h2>${esc(g.title)} is drifting</h2>
      <p>It has been quiet for ${d.quiet} days, and you asked for a warning after ${c.rhythmName(g.rhythm)}. Put it back on the line, or drop it on purpose.</p>
      ${btn('log', 'I did it today', 'main', `data-id="${id}"`)}${btn('plan', `Plan it for ${c.fmt(sat, { weekday: 'long' })}`, 'plain', `data-id="${id}" data-d="${sat}"`)}${btn('pruneSheet', 'Prune it', 'danger', `data-id="${id}"`)}${btn('close', 'Decide later', 'link')}`;
  },
  prune: ({ id }) => `<h2>Prune ${esc(goal(id).title)}?</h2><p>You're dropping it on purpose. Its history stays, and you can bring it back any time.</p><label class="field">Why? (for you, later)<textarea id="why" rows="3" maxlength="500"></textarea></label>${btn('prune', 'Prune it', 'danger', `data-id="${id}"`)}${btn('close', 'Keep it', 'plain')}`,
  goal({ id, sure }) {
    const g = goal(id), done = c.isDone(g), on = inFocus(g);
    if (sure) return `<h2>Delete ${esc(g.title)}?</h2><p>This removes it and all ${g.logs.length} logs from the line. Pruning keeps the history.</p>${btn('deleteGoal', 'Delete it', 'danger', `data-id="${id}"`)}${btn('sheet', 'Keep it', 'plain', 'data-k="sure" data-v=""')}`;
    const place = [g.rank && `${RANK[g.rank]} in ${g.area || 'Other'}`, !g.rank && g.area].filter(Boolean)[0];
    return `${place ? `<p class="place r${g.rank || 0}">${esc(place)}</p>` : ''}<h2>${esc(g.title)}</h2><p>${esc(g.pruned ? g.pruned.why || 'Pruned' : done ? 'Done' : progress(g))}${on ? `. In focus until ${c.fmt(c.quarterEnd(g.quest), { day: 'numeric', month: 'long' })}` : ''}</p>
      ${g.pruned ? btn('revive', 'Bring it back', 'main', `data-id="${id}"`) : done ? '' : g.auto ? '<p class="soft">Goes up by itself each night you write, from 1 January.</p>' : `<label class="field">Note (optional)<input id="note" maxlength="500" autocomplete="off"></label>${btn('log', 'I did something for this today', 'main', `data-id="${id}"`)}`}
      ${g.pruned || reached(g) ? '' : `<div class="two">${done ? '' : btn('focus', on ? 'Stop focusing' : 'Focus on it', 'plain', `data-id="${id}"`)}${btn('tick', done ? 'Not done yet' : "It's done", 'plain', `data-id="${id}"`)}</div>`}
      <div class="two">${btn('goalForm', 'Edit', 'plain', `data-id="${id}"`)}${g.pruned || done ? btn('sheet', 'Delete', 'plain', 'data-k="sure" data-v="1"') : btn('pruneSheet', 'Prune', 'plain', `data-id="${id}"`)}</div>
      ${g.logs.length ? `<div class="logs">${g.logs.map((l, i) => ({ ...l, i })).reverse().slice(0, 30).map((l) => `<div class="log"><span class="mono">${c.fmt(l.d, { day: 'numeric', month: 'short' })}</span><span class="grow">${esc(l.n) || 'Did something for it'}</span>${btn('unlog', icon('x', 16), 'mini', `data-id="${id}" data-i="${l.i}" aria-label="Remove this log"`)}</div>`).join('')}</div>` : ''}`;
  },
  redo: () => `<h2>Do ${c.monthName(c.monthOf(t))} again?</h2><p>You already did a check-in this month. When you save the new one, it replaces those answers.</p>${btn('redo', 'Do it again', 'main')}${btn('close', 'Keep what I have', 'plain')}`,
  // One low part of life to one goal in focus: which part (if level), which goal, a new goal, or which one to swap out.
  pick({ step: at, areas, area, g, out, f }) {
    const radio = (act, id, title, say, now) => btn(act, `<i></i><span class="grow"><b>${esc(title)}</b>${say ? `<span>${esc(say)}</span>` : ''}</span>`, 'pickrow', `data-v="${esc(id)}" aria-pressed="${id === now}"`);
    if (at === 'area') return `<h2>Which one first?</h2><p>These are level, so it's up to you.</p>${areas.map((a) => btn('pickArea', esc(a), 'plain', `data-v="${esc(a)}"`)).join('')}${btn('close', 'Leave it for now', 'plaintext center')}`;
    if (at === 'new') return `<h2>What's one thing you want for ${esc(area)}?</h2><label class="field">Your goal<input data-f="title" value="${esc(f.title)}" maxlength="120" autocomplete="off"></label>${f.err ? `<p class="hot" role="alert">${esc(f.err)}</p>` : ''}<p class="soft small">It joins ${esc(area)} on your map. You'll get a warning if it's quiet for 2 weeks, and you can change that there.</p>${btn('pickGo', 'Add and focus on it', 'main')}${btn('close', 'Leave it for now', 'plaintext center')}`;
    if (at === 'swap') return `<h2>You already have ${c.FOCUS_MAX} in focus. Swap which one?</h2><p>It stays on your map, just not in focus.</p>${db.goals.filter(inFocus).map((x) => radio('pickOut', x.id, x.title, x.area, out)).join('')}${btn('pickGo', 'Swap them', 'main', out ? '' : 'disabled')}${btn('close', 'Leave it for now', 'plaintext center')}`;
    return `<h2>What would move ${esc(area)} up by one?</h2><p>Pick one. It becomes a filled stop on your map until ${c.fmt(c.quarterEnd(c.quarter(t)), { day: 'numeric', month: 'long' })}.</p>
      ${openGoals(area).map((x) => radio('pickGoal', x.id, x.title, inFocus(x) ? 'Already in focus' : status(x) || 'Not started', g)).join('')}${radio('pickGoal', 'new', 'Add something new', `It joins ${area} on your map`, g)}
      ${btn('pickGo', g === 'new' ? 'Next' : 'Focus on this', 'main', g ? '' : 'disabled')}${btn('close', 'Leave it for now', 'plaintext center')}`;
  },
  goalForm({ f }) {
    const areas = [...new Set([...c.AREAS, ...db.goals.map((g) => g.area).filter(Boolean)])], now = Number(f.rhythm);
    const rhythms = c.RHYTHMS.some(([, n]) => n === now) ? c.RHYTHMS : [...c.RHYTHMS, [`${now} days`, now, '']];
    const chip = (act, l, v, on, cls = '') => btn(act, esc(l), `chip ${cls}`, `data-v="${esc(v)}" aria-pressed="${on}"`);
    return `<label class="field ask">${f.id ? 'Your goal' : 'What do you want in 2027?'}<input data-f="title" value="${esc(f.title)}" maxlength="120" placeholder="Learn freestyle swimming" autocomplete="off"></label>
      ${f.err ? `<p class="hot" role="alert">${esc(f.err)}</p>` : ''}
      <p class="q">Where does it belong?</p><div class="chips">${areas.map((a) => chip('area', a, a, f.area === a)).join('')}</div>
      <p class="q">How much does it matter there?</p><div class="chips">${[1, 2, 3, 4].map((n) => chip('rank', n === 1 ? 'Most' : RANK[n], n, f.rank === n, `r${n}`)).join('')}</div>
      ${f.auto ? '' : `<p class="q">Warn me if I forget it for</p><div class="chips">${rhythms.map(([l, n]) => chip('rhythm', l, n, now === n)).join('')}</div><p class="soft small">${rhythms.find(([, n]) => n === now)[2]}</p>`}
      ${btn('toggleQuest', `<span class="grow"><b>Focus on it now</b><span>Fills its stop until ${c.fmt(c.quarterEnd(c.quarter(t)), { day: 'numeric', month: 'long' })}. ${c.FOCUS_MAX} goals at most</span></span><i class="switch ${f.quest ? 'on' : ''}"></i>`, `focusrow ${f.quest ? 'on' : ''}`, `role="switch" aria-checked="${!!f.quest}"`)}
      ${f.auto ? '' : f.counting ? `<div class="two"><label class="field">How many<input data-f="target" value="${f.target || ''}" inputmode="numeric" maxlength="4" placeholder="52"></label><label class="field">Of what<input data-f="unit" value="${esc(f.unit)}" maxlength="30" placeholder="posts" autocapitalize="off" autocomplete="off"></label></div>${btn('counting', "Don't count it", 'link')}` : btn('counting', 'Count it, like 52 posts', 'link')}
      ${btn('saveGoal', f.id ? 'Save changes' : 'Add goal', 'main')}`;
  },
  projectForm: ({ f, sure }) => (sure ? `<h2>Remove ${esc(f.name)}?</h2><p>It leaves this list. The GitHub repo isn't touched.</p>${btn('deleteProject', 'Remove it', 'danger', `data-id="${f.id}"`)}${btn('sheet', 'Keep it', 'plain', 'data-k="sure" data-v=""')}`
    : `<h2>${f.id ? 'Edit project' : 'New project'}</h2><label class="field">Name<input data-f="name" value="${esc(f.name)}" maxlength="60" autocomplete="off"></label>
      <p class="label">Where is it now?</p><div class="chips">${['Live', 'Building', 'Paused'].map((s) => btn('status', s, 'chip', `data-v="${s}" aria-pressed="${f.status === s}"`)).join('')}</div>
      <label class="field">What's next<input data-f="next" value="${esc(f.next)}" maxlength="300" autocomplete="off"></label>
      <label class="field">GitHub repo name (public ones only)<input data-f="repo" value="${esc(f.repo)}" maxlength="100" placeholder="Finance-Hub" autocapitalize="off" autocomplete="off" spellcheck="false"></label>
      ${f.repo ? '' : `<label class="field">Version<input data-f="v" value="${esc(f.v)}" maxlength="30" autocomplete="off"></label>`}
      ${f.err ? `<p class="hot" role="alert">${esc(f.err)}</p>` : ''}${btn('saveProject', 'Save project', 'main')}${f.id ? btn('sheet', 'Remove project', 'link', 'data-k="sure" data-v="1"') : ''}`),
  settings() {
    const s = db.settings, at = localStorage.getItem('lh.backupAt');
    return `<h2>Settings</h2>
      ${btn('toggleRemind', `<span class="grow">Nightly reminder</span><i class="switch ${s.remind ? 'on' : ''}"></i>`, 'option', `role="switch" aria-checked="${s.remind}"`)}
      ${s.remind ? `<label class="field">Remind me at<input id="time" type="time" value="${esc(s.time)}"></label>` : ''}
      ${btn('toggleLock', `<span class="grow">Lock with fingerprint<span class="soft">Writing tonight still works without it</span></span><i class="switch ${s.lock ? 'on' : ''}"></i>`, 'option', `role="switch" aria-checked="${s.lock}"`)}
      <p class="label">I talk in</p><div class="chips">${[['en-US', 'English'], ['ms-MY', 'Malay']].map(([v, l]) => btn('lang', l, 'chip', `data-v="${v}" aria-pressed="${s.lang === v}"`)).join('')}</div>
      <label class="field">Gemini key for a better tidy-up (optional)<input id="key" type="password" value="${esc(phone.aiKey())}" autocomplete="off" spellcheck="false"></label>
      <p class="soft small">Without a key, tidying happens on this phone. With one, what you say in the journal and check-ins is sent to Google, and on its free plan Google may use them to improve its products.</p>
      <h2 class="part">Backup</h2><p class="${S.backupErr ? 'hot' : 'soft'}">${S.backupErr ? `The last backup failed: ${esc(S.backupErr)}` : phone.isNative() ? `Saved to Documents/LifeHub on this phone after every change${at ? `. Last one ${ago(at)}` : ''}. Send a copy to Google Drive now and then, in case you lose the phone.` : 'Download a copy now and then.'}</p>
      ${btn('share', 'Send a backup', 'main')}${btn('restore', 'Restore from a file', 'plain')}<p class="soft small">To restore, pick the .json file and the photos together. Nothing already here is removed. Backup files aren't locked, so keep them somewhere private.</p>`;
  },
};

// The check-in uses the same screen, voice and drafts as the journal.
function checkHtml(j) {
  const x = btn('closeJournal', icon('x', 20), 'round', 'aria-label="Close check-in"'), draw = `<svg class="wheel small" viewBox="70 42 232 232" aria-hidden="true"><g stroke-width="11">${tracks((a) => { const i = c.AREAS.indexOf(a); return i < j.q && !j.s[i] ? null : j.s[i]; })}</g>${j.s.at(-1) ? `<text x="186" y="165" text-anchor="middle" class="joy">${j.s.at(-1)}</text>` : ''}</svg>`;
  const head = `<div class="between jhead">${j.q ? btn('checkBack', 'Back', 'plaintext') : '<span></span>'}<span class="mono">${j.step === 'ask' ? `${j.q + 1} of ${c.QUESTIONS.length}` : `${c.monthName(j.check)} check-in`}</span>${x}</div>`;
  if (j.step === 'ask') {
    const { q, hint, area } = c.QUESTIONS[j.q], had = j.s[j.q], words = area === 'Joy' ? c.JOY_WORDS : c.CHECK_WORDS;
    return `${head}${draw}<div class="asking"><h1>${esc(q)}</h1><p class="soft">${esc(hint)}</p></div><div class="answers">${[5, 4, 3, 2, 1].map((n) => btn('answer', `<span>${words[n - 1]}</span><span class="mono">${n}</span>`, '', `data-v="${n}" aria-pressed="${had === n}"`)).join('')}</div>
      <div class="${had ? 'two' : ''}">${btn('answer', 'Skip this one', 'plaintext center', 'data-v="0"')}${had ? btn('answer', 'Next', 'plain', `data-v="${had}"`) : ''}</div>`;
  }
  const spoke = j.raw && j.tidy && j.raw !== j.tidy, none = !j.s.some(Boolean);
  return `${head}<h1>What's behind it?</h1><p class="soft">Talk for a few seconds if you like, or leave this empty.</p>${draw}${j.note ? `<p class="soft" role="status">${esc(j.note)}</p>` : ''}${spoke ? seg('version', [['tidy', 'Tidied'], ['raw', 'What I said']], j.mode) : ''}
    <div class="paper"><textarea id="text" aria-label="What's behind it" placeholder="Tap the mic, or type here" maxlength="5000">${esc(j.text)}</textarea>${btn('keepTalking', icon('mic', 22), 'round', 'aria-label="Talk"')}</div>
    ${none ? '<p class="soft">You skipped everything, so there is nothing to save yet. Go back and answer at least one.</p>' : ''}${btn('saveCheck', 'Save check-in', 'main tall', none ? 'disabled' : '')}`;
}
function journalHtml() {
  const j = S.j;
  if (j.check && j.step !== 'talk') return checkHtml(j);
  const before = !j.check && c.beforeLine(j.d);
  const head = `<div class="between jhead">${btn('closeJournal', 'Cancel', 'plaintext')}<span class="mono">${j.check ? `${c.monthName(j.check)} check-in` : `${j.d === t ? '' : `${c.shortDay(j.d)}, `}${before ? 'Warm-up' : `day ${c.dayNo(j.d)}`}`}</span></div>`;
  const days = [t, c.addDays(t, -1)]; // today unless I say otherwise; yesterday only while it's still empty
  const pick = !j.check && !j.edit && days.includes(j.d) && days.every((d) => c.canWrite(db.entries, d, t)) ? seg('writeFor', [[days[0], 'Today'], [days[1], 'Yesterday']], j.d) : '';
  if (j.quit) return `${head}<h1>Leave this entry?</h1><p>Your words are kept as a draft. If you don't come back to it, it's saved for this day as it is.</p><div class="push"></div>${btn('keepWriting', 'Keep writing', 'main')}${btn('leaveJournal', 'Leave', 'plain')}`;
  if (j.step === 'talk') return `${head}${pick}<h1>${j.check ? "What's behind it?" : esc(c.promptFor(j.d))}</h1><p class="heard" id="heard" aria-live="polite">${esc(j.heard) || '<span class="soft">Listening. Just start talking</span>'}</p>
    <div class="wave" id="wave" aria-hidden="true">${'<i></i>'.repeat(25)}</div><p class="mono clock" id="clock">0:00</p>${btn('doneTalking', j.busy ? 'Tidying up' : 'Done talking', 'main tall', j.busy ? 'disabled' : '')}${btn('typeInstead', 'Type instead', 'plaintext center', j.busy ? 'disabled' : '')}`;
  const spoke = j.raw && j.tidy && j.raw !== j.tidy, empty = !j.text.trim();
  return `${head}${pick}<h1>${spoke ? 'Tidied, still your words' : j.edit ? 'Edit this day' : esc(c.promptFor(j.d))}</h1>${j.note ? `<p class="soft" role="status">${esc(j.note)}</p>` : ''}
    ${spoke ? seg('version', [['tidy', 'Tidied'], ['raw', 'What I said']], j.mode) : ''}
    <div class="paper"><textarea id="text" aria-label="Journal entry" placeholder="One line is enough">${esc(j.text)}</textarea>${btn('keepTalking', icon('mic', 22), 'round', 'aria-label="Add more by talking"')}</div>
    ${j.photo ? `<div class="picked"><img src="${esc(j.photoUrl)}" alt="Your picture">${btn('noPhoto', icon('x', 20), 'round', 'aria-label="Remove picture"')}</div>` : `<div class="two">${btn('gallery', `${icon('photo', 20)}Add a picture`, 'plain')}${btn('camera', `${icon('camera', 20)}Take one`, 'plain')}</div>`}
    ${btn('saveEntry', j.edit ? 'Save changes' : j.d !== t ? `Save for ${c.fmt(j.d, { weekday: 'long' })}` : before ? 'Save tonight' : `Save day ${c.dayNo(j.d)}`, 'main tall', empty ? 'disabled' : '')}`;
}

let overKey = '';
let backTo;
function renderOver() {
  const over = $('#over'), key = S.j ? `j${S.j.step}${!!S.j.quit}${S.j.q ?? ''}` : S.sheet && !S.locked ? S.sheet.kind + (S.sheet.step ?? '') + (S.sheet.id ?? S.sheet.d ?? '') + (S.sheet.sure ?? '') : '';
  const fresh = key !== overKey, top = $('.sheet', over)?.scrollTop ?? 0;
  if (!overKey && key) backTo = document.activeElement?.dataset?.act;
  over.innerHTML = S.j ? `<div class="journal ${S.j.check ? 'checkin' : ''} ${fresh && !S.j.q ? 'rise' : ''}" role="dialog" aria-modal="true" aria-label="${S.j.check ? 'Check-in' : 'Journal'}" tabindex="-1">${journalHtml()}</div>`
    : key ? `<button class="scrim" data-act="close" aria-label="Close"></button><div class="sheet ${fresh ? 'rise' : ''}" role="dialog" aria-modal="true" tabindex="-1"><span class="grab"></span>${sheetBody[S.sheet.kind](S.sheet)}</div>` : '';
  $('#base').inert = !!key;
  if (fresh && key) $('[role=dialog]', over).focus({ preventScroll: true });
  else if (key && $('.sheet', over)) $('.sheet', over).scrollTop = top;
  if (!key && overKey && backTo) $(`[data-act="${backTo}"]`)?.focus({ preventScroll: true });
  overKey = key;
  photos();
}
const show = (kind, o = {}) => { S.sheet = { kind, ...o }; renderOver(); };

// ---- Journal: talk, tidy, save. A draft is kept at every step so nothing said is ever lost. ----
const keepDraft = () => S.j?.check ? keepCheck(S.j, S.j.text) : S.j && !S.j.edit && localStorage.setItem('lh.draft', JSON.stringify({ d: S.j.d, text: S.j.text, raw: S.j.raw }));
const readDraft = () => { try { return JSON.parse(localStorage.getItem('lh.draft')); } catch { return null; } };
// A half-done check-in waits here until its month ends, apart from the journal's draft.
const keepCheck = (j, text) => localStorage.setItem('lh.check', JSON.stringify({ m: j.check, q: j.q, s: j.s, text }));
function readCheck() {
  try {
    const k = JSON.parse(localStorage.getItem('lh.check'));
    return k.m === c.monthOf(t) && Array.isArray(k.s) && k.s.length === c.QUESTIONS.length && k.q >= 0 && k.q <= k.s.length ? k : null;
  } catch { return null; }
}
function openCheck() {
  t = c.today();
  const k = readCheck();
  S.sheet = null;
  S.j = { check: c.monthOf(t), d: t, q: k?.q ?? 0, s: k?.s ?? c.QUESTIONS.map(() => 0), text: k?.text ?? '', raw: '', tidy: '', mode: 'tidy', heard: '' };
  S.j.step = S.j.q < c.QUESTIONS.length ? 'ask' : 'edit';
  renderOver();
}
async function saveCheck() {
  const j = S.j, before = structuredClone(db), had = db.checks[j.check];
  const k = c.cleanCheck({ d: t, s: Object.fromEntries(c.AREAS.map((a, i) => [a, j.s[i]])), joy: j.s.at(-1), note: j.text.trim(), at: Date.now() });
  if (!k || j.saving) return;
  j.saving = true;
  try {
    db.checks[j.check] = k;
    await store.save(db); // like the journal: the answers stay on screen until the save has really worked
  } catch (e) {
    db = before; j.saving = false; j.note = `Not saved: ${e?.message ?? 'the phone refused'}. Your answers are still here.`;
    renderOver();
    return;
  }
  localStorage.removeItem('lh.check');
  S.j = null;
  Object.assign(S, { tab: 'goals', goals: 'wheel', look: null });
  await commit(`${c.monthName(j.check)} check-in ${had ? 'replaced' : 'saved'}`, had && (() => { db.checks[j.check] = had; commit('Undone'); }));
  $('#scroll').scrollTop = 0;
}
// An unfinished entry becomes that day's entry instead of being overwritten by the next one.
function rescueDraft() {
  const { d, text, raw } = readDraft();
  localStorage.removeItem('lh.draft');
  if (!c.isDay(d) || !text?.trim() || db.entries[d]) return;
  db.entries[d] = { text: text.trim(), raw: raw ?? '', photo: null, at: Date.now() };
  commit(`Saved your unfinished entry from ${c.fmt(d, { weekday: 'long' })}`);
}
let ticking;
function openJournal(d) {
  t = c.today();
  if (!c.canWrite(db.entries, d, t)) { if (S.locked) return; if (db.entries[d]) show('entry', { d }); return; }
  if (S.j?.check && S.j.step === 'talk') { clearInterval(ticking); phone.hush().catch(() => {}); }
  S.sheet = null;
  const draft = readDraft();
  if (draft && draft.d !== d) rescueDraft();
  S.j = { d, step: 'edit', raw: '', tidy: '', text: '', mode: 'tidy', heard: '', photo: null };
  if (draft?.d === d && draft.text?.trim()) { Object.assign(S.j, { text: draft.text, raw: draft.raw ?? '', note: 'Picked up where you left off' }); renderOver(); } else talk();
}
async function talk() {
  const j = S.j;
  Object.assign(j, { step: 'talk', before: j.text, rawBefore: j.raw, heard: '', busy: false, note: '' });
  renderOver();
  const from = Date.now(), loud = Array(25).fill(0.1);
  clearInterval(ticking);
  let level = 0;
  ticking = setInterval(() => {
    const s = Math.floor((Date.now() - from) / 1000);
    if ($('#clock')) $('#clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    loud.push(Math.max(0.08, level)); loud.shift();
    document.querySelectorAll('#wave i').forEach((b, i) => { b.style.transform = `scaleY(${loud[i].toFixed(2)})`; });
  }, 90);
  try {
    await phone.listen({
      lang: db.settings.lang,
      heard: (text) => {
        if (S.j !== j || j.step !== 'talk') return;
        j.heard = text;
        if (j.check) keepCheck(j, [j.before, text].filter(Boolean).join(' '));
        else localStorage.setItem('lh.draft', JSON.stringify({ d: j.d, text: [j.before, text].filter(Boolean).join(' '), raw: [j.rawBefore, text].filter(Boolean).join(' ') }));
        if ($('#heard') && text) { $('#heard').textContent = text; $('#heard').scrollTop = 1e6; }
      },
      level: (v) => { level = v; },
      deaf: ({ network }) => { if (S.j === j && j.step === 'talk') finishTalk(network ? 'Voice typing lost its connection, so listening stopped.' : 'Voice typing stopped working, so listening stopped.'); },
    });
    if (S.j !== j || j.step !== 'talk') phone.hush();
  } catch (e) {
    if (S.j === j) { clearInterval(ticking); Object.assign(j, { step: 'edit', note: e.message }); renderOver(); }
  }
}
async function finishTalk(problem) {
  const j = S.j;
  if (!j || j.busy) return;
  j.busy = true;
  clearInterval(ticking);
  $('[data-act=doneTalking]')?.setAttribute('disabled', '');
  if ($('[data-act=doneTalking]')) $('[data-act=doneTalking]').textContent = 'Tidying up';
  const said = (await phone.hush().catch(() => '')) || j.heard;
  if (S.j !== j) return;
  if (!said.trim()) { Object.assign(j, { step: 'edit', busy: false, note: problem ?? "Didn't catch anything. Try the mic again, or type it." }); renderOver(); return; }
  let neat = c.tidy(said), note = problem ?? '';
  if (phone.aiKey()) try { neat = await phone.aiTidy(said); } catch { note = 'Gemini didn\'t answer, so this was tidied on your phone.'; }
  if (S.j !== j) return;
  j.raw = [j.rawBefore || j.before, said].filter(Boolean).join(' ');
  j.tidy = [j.before, neat].filter(Boolean).join(' ');
  Object.assign(j, { step: 'edit', busy: false, mode: 'tidy', text: j.tidy, note });
  keepDraft();
  renderOver();
}
async function pickPhoto(file) {
  if (!file || !S.j) return;
  const j = S.j;
  try {
    const blob = await store.shrink(file);
    if (S.j !== j) return;
    Object.assign(j, { photo: 'new', blob, photoUrl: URL.createObjectURL(blob) });
  } catch { j.note = "That picture couldn't be opened. Try another one."; }
  renderOver();
}
async function saveEntry() {
  const j = S.j, old = db.entries[j.d], before = structuredClone(db);
  if (!j.text.trim() || j.saving) return;
  j.saving = true;
  let { photo } = j;
  try {
    if (photo === 'new') { photo = `${j.d}-${c.uid()}`; await store.putPhoto(photo, j.blob); }
    db.entries[j.d] = { text: j.text.trim(), raw: j.raw, photo, at: Date.now() };
    await store.save(db); // the draft and this screen stay until the save has really worked
  } catch (e) {
    db = before; j.saving = false; j.note = `Not saved: ${e?.message ?? 'the phone refused'}. Your words are still here.`;
    renderOver();
    return;
  }
  if (old?.photo && old.photo !== photo) store.dropPhoto(old.photo).catch(() => {});
  localStorage.removeItem('lh.draft');
  S.j = null;
  if (!j.edit) Object.assign(S, { tab: 'line', view: 'line' });
  db.welcomed = true;
  await commit(j.edit ? 'Changes saved' : c.beforeLine(j.d) ? (j.d === t ? 'Tonight is written' : `${c.fmt(j.d, { weekday: 'long' })} is written`) : `Day ${c.dayNo(j.d)} is on the line`);
  if (!j.edit && !localStorage.getItem('lh.asked')) { localStorage.setItem('lh.asked', '1'); if (await phone.askToNotify()) phone.schedule(db); }
}

// ---- GitHub ----
async function readGithub(force) {
  const last = Date.parse(localStorage.getItem('lh.ghAt') ?? 0) || 0;
  if (S.gh.busy || (!force && Date.now() - last < 30 * 60000)) return;
  S.gh = { busy: true, err: '' };
  if (S.tab === 'projects') render();
  const withRepo = db.projects.filter((p) => p.repo).map((p) => [p.id, p.repo]);
  const got = await Promise.allSettled(withRepo.map(([, repo]) => phone.readRepo(repo)));
  got.forEach((r, i) => {
    const p = db.projects.find((x) => x.id === withRepo[i][0]); // it may have been edited or removed meanwhile
    if (!p || p.repo !== withRepo[i][1]) return;
    if (r.status === 'rejected') { p.err = r.reason.message === 'Failed to fetch' ? "Couldn't reach GitHub" : r.reason.message; return; }
    Object.assign(p, { err: '', v: r.value.v || p.v, updated: r.value.updated, log: r.value.log });
    c.addReleases(db.events, p.id, p.name, r.value.releases);
  });
  const failed = got.length > 0 && got.every((r) => r.status === 'rejected');
  S.gh = { busy: false, err: failed ? "Couldn't reach GitHub. Showing the last copy" : '' };
  if (!failed) localStorage.setItem('lh.ghAt', new Date().toISOString());
  if (S.sheet || S.j) await store.save(db); else await commit(); // don't redraw under an open form
}

// ---- What buttons do ----
const form = () => S.sheet.f;
function focusFull(id) {
  const full = db.goals.filter((g) => g.id !== id && inFocus(g)).length >= c.FOCUS_MAX;
  if (full) toast(`You already have ${c.FOCUS_MAX} in focus. Stop focusing on one first`);
  return full;
}
const on = {
  tab: ({ v }) => { S.tab = v; render(); $('#scroll').scrollTop = 0; if (v === 'projects') readGithub(); },
  view: ({ v }) => { S.view = v; S.shown = 60; render(); },
  goalsView: ({ v }) => { S.goals = v; S.look = null; render(); $('#scroll').scrollTop = 0; },
  older: () => { S.shown += 120; render(); },
  settings: () => show('settings'),
  close: () => { S.sheet = null; renderOver(); },
  sheet: ({ k, v }) => { S.sheet[k] = v; renderOver(); },
  undo: () => { const f = undoing; $('#toast').innerHTML = ''; f?.(); },
  begin: async () => { db.welcomed = true; await commit(); },
  unlock,
  write: ({ d }) => openJournal(d),
  entrySheet: ({ d }) => show('entry', { d }),
  month: ({ m }) => show('month', { m, d: m }),
  editEntry: async ({ d }) => {
    const e = db.entries[d];
    S.j = { d, edit: true, step: 'edit', raw: e.raw ?? '', tidy: '', text: e.text, mode: 'tidy', heard: '', photo: e.photo };
    if (e.photo) { const b = await store.getPhoto(e.photo); if (b) S.j.photoUrl = URL.createObjectURL(b); else S.j.photo = null; }
    S.sheet = null;
    renderOver();
  },
  deleteEntry: async ({ d }) => { const { photo } = db.entries[d]; delete db.entries[d]; S.sheet = null; await commit('Deleted'); if (photo) store.dropPhoto(photo).catch(() => {}); },
  // Journal
  doneTalking: () => finishTalk(),
  typeInstead: () => { clearInterval(ticking); const j = S.j; phone.hush().catch(() => {}); Object.assign(j, { step: 'edit', text: [j.before, j.heard].filter(Boolean).join(' '), raw: [j.rawBefore, j.heard].filter(Boolean).join(' ') }); keepDraft(); renderOver(); $('#text').focus(); },
  keepTalking: talk,
  version: ({ v }) => { const j = S.j; if (j.mode === v) return; j[j.mode] = j.text; j.mode = v; j.text = j[v]; renderOver(); },
  gallery: () => $('#gallery').click(),
  camera: () => $('#camera').click(),
  noPhoto: () => { S.j.photo = null; renderOver(); },
  saveEntry,
  writeFor: ({ v }) => { S.j.d = v; if (S.j.text.trim()) keepDraft(); renderOver(); },
  closeJournal: () => {
    const j = S.j;
    if (j.check) {
      if (j.step === 'talk') { on.typeInstead(); document.activeElement.blur(); return; } // stops listening and goes back to the note
      const some = j.s.some(Boolean) || j.text.trim();
      if (some) keepDraft(); else localStorage.removeItem('lh.check');
      S.j = null; render();
      if (some) toast(`Kept until ${c.monthName(j.check)} ends. Carry on from Goals, Wheel`);
      return;
    }
    if (j.step === 'talk') { clearInterval(ticking); phone.hush().catch(() => {}); Object.assign(j, { step: 'edit', text: [j.before, j.heard].filter(Boolean).join(' ') }); }
    if (j.text.trim() && !j.edit) { keepDraft(); j.quit = true; } else S.j = null;
    render();
  },
  keepWriting: () => { S.j.quit = false; renderOver(); },
  leaveJournal: () => { S.j = null; render(); },
  // Check-in and wheel
  startCheck: openCheck,
  answer: ({ v }) => {
    const j = S.j;
    if (j.going) return;
    j.going = true;
    j.s[j.q] = Number(v);
    renderOver();
    setTimeout(() => { j.going = false; if (S.j !== j) return; j.q += 1; if (j.q === j.s.length) j.step = 'edit'; keepDraft(); renderOver(); }, 220); // long enough to see what you picked
  },
  checkBack: () => { const j = S.j; if (j.going) return; j.q -= 1; j.step = 'ask'; keepDraft(); renderOver(); },
  saveCheck,
  look: ({ m }) => { S.look = m; render(); },
  redoSheet: () => show('redo'),
  redo: openCheck,
  pickSheet: () => { const areas = c.lowest(db.checks[c.checkMonths(db).at(-1)]); show('pick', { areas, step: 'area', f: { title: '' } }); if (areas.length === 1) on.pickArea({ v: areas[0] }); },
  pickArea: ({ v }) => { const open = openGoals(v); Object.assign(S.sheet, { area: v, step: open.length ? 'goal' : 'new', g: open.length ? open.find((g) => !inFocus(g))?.id : 'new' }); renderOver(); },
  pickGoal: ({ v }) => { S.sheet.g = v; renderOver(); },
  pickOut: ({ v }) => { S.sheet.out = v; renderOver(); },
  pickGo: () => {
    const p = S.sheet, title = p.f.title.trim();
    if (p.g === 'new' && p.step === 'goal') { p.step = 'new'; renderOver(); return; }
    if (p.g === 'new' && !title) { p.f.err = 'Give the goal a name first'; renderOver(); return; }
    const old = goal(p.g), already = old && inFocus(old);
    if (!already && !p.out && db.goals.filter(inFocus).length >= c.FOCUS_MAX) { p.step = 'swap'; renderOver(); return; }
    const id = old?.id ?? c.uid(), quest = c.quarter(t);
    S.sheet = null;
    Object.assign(S, { tab: 'goals', goals: 'map' });
    const seen = () => $(`.stop[data-id="${id}"]`)?.scrollIntoView({ block: 'center' });
    if (already) { render(); seen(); toast(`${old.title} is already in focus`); return; }
    change(`Focusing on ${old?.title ?? title}`, () => {
      if (p.out) goal(p.out).quest = null;
      if (old) goal(id).quest = quest; else db.goals.push(c.cleanGoal({ id, title, area: p.area, rank: openGoals(p.area).length ? 0 : 1, rhythm: 14, start: t, logs: [], quest }));
    }).then(seen);
  },
  // Goals
  goalSheet: ({ id }) => show('goal', { id }),
  driftSheet: ({ id }) => show('drift', { id }),
  pruneSheet: ({ id }) => show('prune', { id }),
  log: ({ id }) => {
    const n = $('#note')?.value.trim() ?? '';
    S.sheet = null;
    change(`${goal(id).title} logged`, () => { const g = goal(id); g.logs.push({ d: t, n }); g.plan = null; if (g.target && g.logs.length >= g.target) g.done = t; });
  },
  unlog: ({ id, i }) => change('Log removed', () => { const g = goal(id); g.logs.splice(Number(i), 1); if (g.target && g.logs.length < g.target) g.done = null; }),
  tick: ({ id }) => { const was = c.isDone(goal(id)); if (was && !goal(id).done) return show('goal', { id }); S.sheet = null; return change(was ? 'Back on the map' : `${goal(id).title} is done`, () => { goal(id).done = was ? null : t; }); },
  plan: ({ id, d }) => { S.sheet = null; change(`Planned for ${c.fmt(d, { weekday: 'long' })}`, () => { goal(id).plan = d; }); },
  prune: ({ id }) => { const why = $('#why').value.trim(); S.sheet = null; change('Pruned', () => { Object.assign(goal(id), { pruned: { d: t, why }, plan: null }); }); },
  revive: ({ id }) => { S.sheet = null; change('Back on the line', () => { Object.assign(goal(id), { pruned: null, revived: t }); }); },
  deleteGoal: ({ id }) => { S.sheet = null; change('Goal deleted', () => { db.goals = db.goals.filter((g) => g.id !== id); }); },
  goalForm: ({ id, area = '' }) => {
    const g = id && goal(id);
    show('goalForm', { f: g ? { ...g, quest: g.quest === c.quarter(t), counting: g.target > 0 } : { title: '', area: area === 'Other' ? '' : area, rank: area ? 1 : 0, target: '', unit: '', rhythm: 14, quest: false, counting: false } });
  },
  focus: ({ id }) => {
    const g = goal(id), on = inFocus(g);
    if (!on && focusFull(id)) return;
    S.sheet = null;
    change(on ? 'Out of focus' : `Focusing on ${g.title}`, () => { goal(id).quest = on ? null : c.quarter(t); });
  },
  counting: () => { const f = form(); f.counting = !f.counting; if (!f.counting) f.target = ''; renderOver(); },
  rhythm: ({ v }) => { form().rhythm = v; renderOver(); },
  area: ({ v }) => { form().area = form().area === v ? '' : v; renderOver(); },
  rank: ({ v }) => { form().rank = form().rank === Number(v) ? 0 : Number(v); renderOver(); },
  toggleQuest: () => { if (!form().quest && focusFull(form().id)) return; form().quest = !form().quest; renderOver(); },
  saveGoal: () => {
    const f = form(), n = (v) => Number.parseInt(v, 10) || 0;
    if (!f.title.trim()) { f.err = 'Give the goal a name first'; renderOver(); return; }
    const old = f.id && goal(f.id), next = { title: f.title.trim(), area: f.area ?? '', rank: f.rank ?? 0, target: f.counting ? n(f.target) : f.auto ? f.target : 0, unit: f.unit.trim() || 'times', rhythm: n(f.rhythm), quest: f.quest ? c.quarter(t) : old && old.quest !== c.quarter(t) ? old.quest : null };
    S.sheet = null;
    change('Goal saved', () => { if (old) Object.assign(goal(f.id), next); else db.goals.push(c.cleanGoal({ id: c.uid(), start: t, logs: [], ...next })); });
  },
  // Projects
  filter: ({ v }) => { S.filter = v; render(); },
  project: ({ id }) => { S.open = S.open === id ? null : id; render(); },
  toProject: ({ name }) => { Object.assign(S, { tab: 'projects', filter: 'All', open: db.projects.find((p) => p.name === name)?.id ?? null }); render(); },
  readGithub: () => readGithub(true),
  projectForm: ({ id }) => show('projectForm', { f: id ? { ...db.projects.find((p) => p.id === id) } : { name: '', repo: '', status: 'Building', next: '', v: '' } }),
  status: ({ v }) => { form().status = v; renderOver(); },
  saveProject: async () => {
    const f = form(), repo = f.repo.trim().replace(/^https?:\/\/github\.com\/[^/]+\//i, '').replace(/\/$/, '');
    if (!f.name.trim()) f.err = 'Give the project a name first';
    else if (repo && !/^[\w.-]{1,100}$/.test(repo)) f.err = 'Use just the repo name, like Finance-Hub';
    else f.err = '';
    if (f.err) { renderOver(); return; }
    const old = db.projects.find((p) => p.id === f.id);
    S.sheet = null;
    await change('Project saved', () => { const next = { ...f, name: f.name.trim(), next: f.next.trim(), repo }; if (old) Object.assign(db.projects.find((p) => p.id === f.id), next); else db.projects.push(c.cleanProject(next)); });
    if (repo && repo !== old?.repo) readGithub(true);
  },
  deleteProject: ({ id }) => { S.sheet = null; change('Project removed', () => { db.projects = db.projects.filter((p) => p.id !== id); }); },
  // Settings
  toggleRemind: async () => {
    const want = !db.settings.remind;
    if (want && !(await phone.askToNotify())) { toast("Notifications are off for LifeHub. Turn them on in the phone's app settings"); return; }
    db.settings.remind = want; await commit();
  },
  toggleLock: async () => {
    if (!db.settings.lock && !(await phone.canLock())) { toast('Set a screen lock on the phone first'); return; }
    try { await phone.unlock(); } catch { return; }
    db.settings.lock = !db.settings.lock; await commit(db.settings.lock ? 'LifeHub locks when you leave it' : 'Lock is off');
  },
  lang: async ({ v }) => { db.settings.lang = v; await commit(); },
  share: async () => { try { await store.shareBackup(db); } catch (e) { if (!/cancel/i.test(e?.message ?? '')) toast(`Couldn't make the backup: ${e?.message}`); } },
  restore: () => $('#restore').click(),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) on[el.dataset.act]?.({ ...el.dataset });
});
document.addEventListener('input', (e) => {
  const { id, value } = e.target, f = e.target.dataset.f;
  if (f) { form()[f] = value; }
  if (id === 'text') { S.j.text = value; keepDraft(); if (!S.j.check) $('[data-act=saveEntry]').disabled = !value.trim(); }
  if (id === 'q') { S.q = value; $('#found').innerHTML = foundHtml(); photos(); }
});
document.addEventListener('change', async (e) => {
  const { id, value, files } = e.target;
  if (id === 'time' && value) { db.settings.time = value; await commit(`Reminder set for ${value}`); }
  if (id === 'key') { phone.setAiKey(value); toast(value.trim() ? 'Gemini tidy is on' : 'Tidying stays on this phone'); }
  if (id === 'gallery' || id === 'camera') { const [file] = files; e.target.value = ''; pickPhoto(file); }
  if (id === 'restore') { const all = [...files]; e.target.value = ''; restore(all); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') back(); });
addEventListener('resize', () => { drawLine(); drawMap(); });

async function restore(files) {
  const file = files.find((f) => /json/i.test(f.type) || /\.json$/i.test(f.name));
  if (!file) { if (files.length) toast('Pick the .json file too'); return; }
  try {
    const next = c.merge(db, JSON.parse(await file.text()));
    let n = 0;
    const wanted = new Set(Object.values(next.entries).map((e) => e.photo).filter(Boolean));
    for (const f of files) { const id = f.name.replace(/\.jpe?g$/i, ''); if (wanted.has(id)) { await store.putPhoto(id, f.slice(0, f.size, 'image/jpeg')); n += 1; } }
    db = next;
    S.sheet = null;
    await commit(`Restored. ${Object.keys(db.entries).length} days, ${db.goals.length} goals${n ? `, ${n} photos` : ''}`);
  } catch (e) { toast(e instanceof SyntaxError ? "That file isn't a LifeHub backup" : e.message); }
}

function back() {
  if (S.j?.check && S.j.step !== 'talk' && S.j.q) { on.checkBack(); return true; }
  if (S.j) { if (S.j.quit) on.keepWriting(); else on.closeJournal(); return true; }
  if (S.sheet) { on.close(); return true; }
  if (!S.locked && S.tab !== 'line') { on.tab({ v: 'line' }); return true; }
  return false;
}
async function unlock() {
  try { await phone.unlock(); S.locked = false; render(); } catch { /* stays locked; the button is still there */ }
}

// ---- Coming back to the app ----
let left = 0;
document.addEventListener('visibilitychange', () => {
  if (!db || broken) return;
  if (document.hidden) { left = Date.now(); return; }
  t = c.today();
  if (db.settings.lock && left && Date.now() - left > 60000 && !S.locked) { S.locked = true; S.sheet = null; if (S.j?.check) { if (S.j.step === 'talk') on.closeJournal(); S.j = null; } if (S.j?.edit) S.j = null; render(); if (!S.j) unlock(); return; }
  if (!S.j && !S.sheet) render();
  phone.schedule(db).catch(() => {});
  readGithub();
});

try {
  db = await store.load();
  S.locked = db.settings.lock;
  const draft = readDraft();
  if (draft?.d < c.addDays(t, -1)) rescueDraft();
  render();
  document.fonts?.ready.then(() => { drawLine(); drawMap(); });
  phone.onOpen((what) => { if (what === 'talk') openJournal(c.today()); });
  phone.native('App')?.addListener('backButton', () => { if (!back()) phone.native('App').minimizeApp(); });
  phone.setUpReminders(async (action, extra) => {
    if (action === 'later') { const when = await phone.snooze(); toast(`I'll ask again at ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`); setTimeout(() => phone.native('App').minimizeApp(), 900); } else if (extra.kind === 'night') openJournal(c.today());
  }).then(() => phone.schedule(db)).catch(() => {});
  phone.updateWidget(db);
  if ((await phone.launchedFor()) === 'talk') openJournal(t);
  else if (S.locked && !S.j) unlock();
  readGithub();
} catch (e) {
  broken = true;
  $('#base').innerHTML = `<main class="gate"><h1>LifeHub couldn't open your data</h1><p>Nothing has been changed. Close the app and open it again. If this keeps happening, your last copy is in Documents/LifeHub.</p><p class="soft">${esc(e?.message)}</p></main>`;
}
