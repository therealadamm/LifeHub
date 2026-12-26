import * as c from './core.js';
import * as store from './store.js';
import * as phone from './phone.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const ICON = {
  line: 'M12 3v18M12 14c0-4 6-2 6-7M18 7V4', goals: 'M5 21V4M5 4h13l-3 4.5 3 4.5H5', projects: 'M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', check: 'm5 12 5 5 9-10', plus: 'M12 5v14M5 12h14',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0', down: 'm6 9 6 6 6-6', x: 'M6 6l12 12M18 6 6 18',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
};
const icon = (n, size = 24, w = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const btn = (act, label, cls = '', attr = '') => `<button class="${cls}" data-act="${act}" ${attr}>${label}</button>`;
const seg = (act, opts, now) => `<div class="seg">${opts.map(([v, l]) => btn(act, l, '', `data-v="${esc(v)}" aria-pressed="${v === now}"`)).join('')}</div>`;

let db;
let broken = false; // true when saved data couldn't be read: never write over it
let t = c.today();
const S = { tab: 'line', view: 'line', shown: 60, open: null, filter: 'All', sheet: null, j: null, locked: false, q: '', gh: { busy: false, err: '' }, backupErr: '' };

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
  return `<main class="scroll" id="scroll"><header class="top"><div><p class="mono">${c.beforeLine(t) ? `Starts in ${wait} ${wait === 1 ? 'day' : 'days'}` : `${live.filter(c.isDone).length} of ${live.length} done`}</p><h1>${c.quarter(t).slice(0, 4)} goals</h1></div>${btn('goalForm', icon('plus'), 'round', 'aria-label="Add a goal"')}</header>
    <p class="key"><i></i>${focus ? "Filled stops are what you're focusing on now" : `Tap a stop to focus on it. Pick up to ${c.FOCUS_MAX}`}</p>
    <div class="map" id="map">${areas}</div>
    ${pruned.length ? `<section><h2 class="part">Pruned</h2>${pruned.map((g) => btn('goalSheet', `<span class="grow soft">${esc(g.title)}</span><span class="mono">${c.shortDay(g.pruned.d)}</span>`, 'pruned', `data-id="${g.id}"`)).join('')}</section>` : ''}</main>`;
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
  const base = $('#base'), key = S.locked ? 'lock' : db.welcomed ? S.tab + S.view : 'hello', same = base.dataset.key === key, top = $('#scroll')?.scrollTop ?? 0;
  base.dataset.key = key;
  if (S.locked) base.innerHTML = `<main class="gate"><span class="seal">${icon('lock', 40)}</span><h1>LifeHub is locked</h1>${btn('unlock', 'Unlock', 'main')}${db.entries[t] ? '' : btn('write', 'Just write tonight', 'plain', `data-d="${t}"`)}</main>`;
  else if (!db.welcomed) base.innerHTML = `<main class="gate start"><svg viewBox="0 0 390 300" aria-hidden="true"><g fill="none" stroke-width="30"><path d="M-40 280C190 280 160 60 430 60" stroke="#F59A2E"/><path d="M-40 310C190 310 160 90 430 90" stroke="#B9471F"/><path d="M-40 340C190 340 160 120 430 120" stroke="#7A2F17"/></g></svg><h1>One line for your whole year</h1><p>Your journal, goals and projects, kept on this phone only.</p>${btn('begin', 'Start my line', 'main')}${btn('restore', 'I have a LifeHub file', 'plain')}</main>`;
  else base.innerHTML = `${{ line: lineScreen, goals: goalsScreen, projects: projectsScreen }[S.tab]()}<div class="fade ${S.tab === 'line' && S.view !== 'year' ? 'tall' : ''}"></div>
    <nav aria-label="Main">${TABS.map(([id, l]) => btn('tab', `${icon(id)}<span>${l}</span>`, '', `data-v="${id}" ${S.tab === id ? 'aria-current="page"' : ''}`)).join('')}</nav>`;
  if (same && $('#scroll')) $('#scroll').scrollTop = top;
  drawLine();
  drawMap();
  photos();
  renderOver();
}

// ---- The line itself, drawn from where the rows ended up on screen ----
function drawLine() {
  const box = $('#line');
  if (!box) return;
  $('svg.trace', box)?.remove();
  const X = 30, nodes = [...box.querySelectorAll('[data-node]')].map((el) => ({ el, kind: el.dataset.node, goal: el.dataset.goal, i: Number(el.dataset.i), y: el.offsetTop + (el.dataset.node === 'drift' ? 22 : 11) }));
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
      <p class="soft small">Without a key, tidying happens on this phone. With one, tonight's words are sent to Google, and on its free plan Google may use them to improve its products.</p>
      <h2 class="part">Backup</h2><p class="${S.backupErr ? 'hot' : 'soft'}">${S.backupErr ? `The last backup failed: ${esc(S.backupErr)}` : phone.isNative() ? `Saved to Documents/LifeHub on this phone after every change${at ? `. Last one ${ago(at)}` : ''}. Send a copy to Google Drive now and then, in case you lose the phone.` : 'Download a copy now and then.'}</p>
      ${btn('share', 'Send a backup', 'main')}${btn('restore', 'Restore from a file', 'plain')}<p class="soft small">To restore, pick the .json file and the photos together. Nothing already here is removed. Backup files aren't locked, so keep them somewhere private.</p>`;
  },
};

function journalHtml() {
  const j = S.j, before = c.beforeLine(j.d);
  const head = `<div class="between jhead">${btn('closeJournal', 'Cancel', 'plaintext')}<span class="mono">${j.d === t ? '' : `${c.shortDay(j.d)}, `}${before ? 'Warm-up' : `day ${c.dayNo(j.d)}`}</span></div>`;
  if (j.quit) return `${head}<h1>Leave this entry?</h1><p>Your words are kept as a draft. If you don't come back to it, it's saved for this day as it is.</p><div class="push"></div>${btn('keepWriting', 'Keep writing', 'main')}${btn('leaveJournal', 'Leave', 'plain')}`;
  if (j.step === 'talk') return `${head}<h1>${esc(c.promptFor(j.d))}</h1><p class="heard" id="heard" aria-live="polite">${esc(j.heard) || '<span class="soft">Listening. Just start talking</span>'}</p>
    <div class="wave" id="wave" aria-hidden="true">${'<i></i>'.repeat(25)}</div><p class="mono clock" id="clock">0:00</p>${btn('doneTalking', j.busy ? 'Tidying up' : 'Done talking', 'main tall', j.busy ? 'disabled' : '')}${btn('typeInstead', 'Type instead', 'plaintext center', j.busy ? 'disabled' : '')}`;
  const spoke = j.raw && j.tidy && j.raw !== j.tidy, empty = !j.text.trim();
  return `${head}<h1>${spoke ? 'Tidied, still your words' : j.edit ? 'Edit this day' : esc(c.promptFor(j.d))}</h1>${j.note ? `<p class="soft" role="status">${esc(j.note)}</p>` : ''}
    ${spoke ? seg('version', [['tidy', 'Tidied'], ['raw', 'What I said']], j.mode) : ''}
    <div class="paper"><textarea id="text" aria-label="Journal entry" placeholder="One line is enough">${esc(j.text)}</textarea>${btn('keepTalking', icon('mic', 22), 'round', 'aria-label="Add more by talking"')}</div>
    ${j.photo ? `<div class="picked"><img src="${esc(j.photoUrl)}" alt="Your picture">${btn('noPhoto', icon('x', 20), 'round', 'aria-label="Remove picture"')}</div>` : `<div class="two">${btn('gallery', `${icon('photo', 20)}Add a picture`, 'plain')}${btn('camera', `${icon('camera', 20)}Take one`, 'plain')}</div>`}
    ${btn('saveEntry', j.edit ? 'Save changes' : before ? 'Save tonight' : `Save day ${c.dayNo(j.d)}`, 'main tall', empty ? 'disabled' : '')}`;
}

let overKey = '';
let backTo;
function renderOver() {
  const over = $('#over'), key = S.j ? `j${S.j.step}${!!S.j.quit}` : S.sheet && !S.locked ? S.sheet.kind + (S.sheet.id ?? S.sheet.d ?? '') + (S.sheet.sure ?? '') : '';
  const fresh = key !== overKey, top = $('.sheet', over)?.scrollTop ?? 0;
  if (!overKey && key) backTo = document.activeElement?.dataset?.act;
  over.innerHTML = S.j ? `<div class="journal ${fresh ? 'rise' : ''}" role="dialog" aria-modal="true" aria-label="Journal" tabindex="-1">${journalHtml()}</div>`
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
const keepDraft = () => S.j && !S.j.edit && localStorage.setItem('lh.draft', JSON.stringify({ d: S.j.d, text: S.j.text, raw: S.j.raw }));
const readDraft = () => { try { return JSON.parse(localStorage.getItem('lh.draft')); } catch { return null; } };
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
  const from = Date.now(), bars = [...document.querySelectorAll('#wave i')], loud = Array(25).fill(0.1);
  clearInterval(ticking);
  let level = 0;
  ticking = setInterval(() => {
    const s = Math.floor((Date.now() - from) / 1000);
    if ($('#clock')) $('#clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    loud.push(Math.max(0.08, level)); loud.shift();
    bars.forEach((b, i) => { b.style.transform = `scaleY(${loud[i].toFixed(2)})`; });
  }, 90);
  try {
    await phone.listen({
      lang: db.settings.lang,
      heard: (text) => {
        if (S.j !== j || j.step !== 'talk') return;
        j.heard = text;
        localStorage.setItem('lh.draft', JSON.stringify({ d: j.d, text: [j.before, text].filter(Boolean).join(' '), raw: [j.rawBefore, text].filter(Boolean).join(' ') }));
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
  await commit(j.edit ? 'Changes saved' : c.beforeLine(j.d) ? 'Tonight is written' : `Day ${c.dayNo(j.d)} is on the line`);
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
  closeJournal: () => {
    const j = S.j;
    if (j.step === 'talk') { clearInterval(ticking); phone.hush().catch(() => {}); Object.assign(j, { step: 'edit', text: [j.before, j.heard].filter(Boolean).join(' ') }); }
    if (j.text.trim() && !j.edit) { keepDraft(); j.quit = true; } else S.j = null;
    render();
  },
  keepWriting: () => { S.j.quit = false; renderOver(); },
  leaveJournal: () => { S.j = null; render(); },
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
  if (id === 'text') { S.j.text = value; keepDraft(); $('[data-act=saveEntry]').disabled = !value.trim(); }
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
  if (db.settings.lock && left && Date.now() - left > 60000 && !S.locked) { S.locked = true; S.sheet = null; if (S.j?.edit) S.j = null; render(); if (!S.j) unlock(); return; }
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
