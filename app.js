import * as c from './core.js';
import * as store from './store.js';
import * as phone from './phone.js';
import * as move from './motion.js';
import * as monitor from './monitor.js';
import { swipe } from './swipe.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const ICON = {
  line: 'M12 3v18M12 14c0-4 6-2 6-7M18 7V4', goals: 'M5 21V4M5 4h13l-3 4.5 3 4.5H5', projects: 'M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4',
  movies: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4',
  people: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20.5 9A9 9 0 1 0 21 12M18.5 7a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3', bless: 'M12 21V5M12 15c0-5-7-4-7-9M12 15c0-5 7-4 7-9M12 18c0 2-3 3-6 3M12 18c0 2 3 3 6 3', prev: 'm15 6-6 6 6 6',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', check: 'm5 12 5 5 9-10', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0', down: 'm6 9 6 6 6-6', x: 'M6 6l12 12M18 6 6 18', next: 'm9 6 6 6-6 6',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
};
const icon = (n, size = 24, w = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const btn = (act, label, cls = '', attr = '') => `<button class="${cls}" data-act="${act}" ${attr}>${label}</button>`;
const seg = (act, opts, now) => `<div class="seg">${opts.map(([v, l]) => btn(act, l, '', `data-v="${esc(v)}" aria-pressed="${v === now}"`)).join('')}</div>`;

let db;
let broken = false; // true when saved data couldn't be read: never write over it
let t = c.today();
const S = { tab: 'line', view: 'line', goals: 'log', day: null, movie: null, shelf: 'all', dial: 0, look: null, who: null, year: 0, bless: null, shown: 60, file: null, filed: false, filter: 'All', sheet: null, j: null, locked: false, q: '', gh: { busy: false, err: '' }, backupErr: '' };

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

const dated = (d, o = { weekday: 'long' }) => `${c.fmt(d, o)}<span>${c.fmt(d, { day: 'numeric', month: 'short', ...(c.yearOf(d) === c.yearOf(t) ? {} : { year: 'numeric' }) })}</span>`;
const prose = (text, cls = '') => `<div class="prose ${cls}">${c.paragraphs(text).map((p) => `<p>${esc(p)}</p>`).join('')}</div>`;
const quiet = (x) => (x.moved ? `Quiet for ${x.quiet} days` : `Not started in ${x.quiet} days`);
const dayShown = () => (S.day && S.day < t ? S.day : t);

// What today asks for. Each card goes away once it's answered.
function cardHtml(r) {
  const label = (s, cls = '') => `<span class="mono ${cls}">${s}</span>`;
  switch (r.kind) {
    case 'check': return `<button class="drift check" data-act="startCheck"><span class="grow">${label(`${c.monthName(c.monthOf(t))} check-in`)}<b>How is life going overall?</b><span class="soft">${readCheck() ? 'You were partway through. Carry on' : '7 taps. Goes away after a week'}</span></span>${icon('next', 20, 2.5)}</button>`;
    case 'nudge': { const s = c.seen(db, r.p.id, t); return `<div class="drift nudge"><div class="ask1">${face(r.p, 'ok')}<div class="grow"><b>Meet up with ${esc(r.p.name)}?</b><span class="soft">${s.gap ? `You usually meet every ${every(s.gap)}. It's been ${every(s.since)}` : s.last ? `It's been ${every(s.since)}` : "You haven't logged a meetup yet"}</span></div></div><div class="two">${btn('planMeet', 'Plan it', 'light', `data-id="${r.p.id}"`)}${btn('notNow', 'Not now', 'plain', `data-id="${r.p.id}"`)}</div></div>`; }
    case 'due': { const { g, s } = r, say = g.every === 'day' ? '' : `${g.times > 1 ? `${s.n} of ${g.times}, ` : ''}${s.left ? `${s.left} ${s.left === 1 ? 'day' : 'days'} left` : 'last day'}`; return btn('tickDay', `<span class="box">${icon('check', 18, 3)}</span><span class="grow"><b>${esc(g.title)}</b>${say && !s.today ? ` <span class="soft">${say}</span>` : ''}</span>`, `tick ${s.today ? 'on' : ''}`, `data-id="${g.id}" aria-pressed="${s.today}"`); }
    case 'bless': return btn('toBless', `<span class="amber">Sunday's good thing, from ${r.b.y}</span><span>${esc(r.b.text)}</span>`, 'good', `data-id="${r.b.id}"`);
    case 'meetplan': return btn('friend', `${label(r.p.plan < t ? 'Did you meet?' : 'Planned', 'teal')}<b>Meet ${esc(r.p.name)}</b><span class="soft">${r.p.plan === t ? 'Today' : c.fmt(r.p.plan, { weekday: 'long', day: 'numeric', month: 'long' })}</span>`, 'extra stack', `data-id="${r.p.id}"`);
    case 'plan': return btn('goalSheet', `${label('Planned', 'teal')}<b>${esc(r.g.title)}</b><span class="soft">${r.g.plan === t ? 'Today' : c.fmt(r.g.plan, { weekday: 'long', day: 'numeric', month: 'long' })}</span>`, 'extra stack', `data-id="${r.g.id}"`);
    default: return btn('write', `Write ${c.fmt(r.d, { weekday: 'long' })}, one day late`, 'link', `data-d="${r.d}"`);
  }
}
const entryHtml = (d) => { const e = db.entries[d]; return btn('entrySheet', `${e.photo ? photoTag(e.photo, 'full', 'Photo from this day') : ''}<span class="clip just">${esc(e.text)}</span>`, 'open', `data-d="${d}" aria-label="Read ${c.fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}"`); };
function dayCard() {
  const d = dayShown(), x = c.dayOf(db, d), now = d === t, st = c.streak(db.entries, t);
  const hop = (act, n, ok, say) => btn('hop', icon(act), 'round', `data-n="${n}" aria-label="${say}" ${ok ? '' : 'disabled'}`);
  const happened = `${x.done.map((g) => btn('goalSheet', `<b class="teal">${esc(g.title)} is done</b>`, 'extra stack', `data-id="${g.id}"`)).join('')}${x.noted.map((l) => btn('goalSheet', `<b>${esc(l.g.title)}</b><span class="soft">${esc(l.note)}</span>`, 'extra stack', `data-id="${l.g.id}"`)).join('')}
    ${x.meets.map((m) => btn('meetView', `${face(c.person(db, m.who[0]) ?? { name: '?' }, 'ok')}<span class="grow"><b>Met ${esc(c.metNames(db, m))}</b>${m.what ? `<span class="soft">${esc(m.what)}</span>` : ''}</span>`, 'extra', `data-id="${m.id}"`)).join('')}
    ${x.movies.map((m) => btn('recall', `${posterTag(m)}<span class="grow"><b>${esc(m.title)}</b>${stars(m.r)}</span>`, 'extra', `data-id="${m.id}"`)).join('')}${x.pruned.map((g) => btn('goalSheet', `<span class="soft">Pruned ${esc(g.title)}</span>`, 'extra stack', `data-id="${g.id}"`)).join('')}`;
  const top = `<div class="daynav">${hop('prev', -1, d > c.lineFrom(db), 'Day before')}<h2>${now ? dated(d).replace(/^[^<]+/, 'Today') : dated(d)}</h2>${hop('next', 1, !now, 'Day after')}</div>`;
  if (now) {
    const cards = c.todayCards(db, t), due = cards.filter((r) => r.kind === 'due'), rest = cards.filter((r) => r.kind !== 'due');
    return `${top}${db.entries[t] ? entryHtml(t) : btn('write', `<span class="grow"><b>How was today?</b>${st.n > 1 ? `<span class="soft">${st.late ? `Write yesterday too and keep your ${st.n} nights` : `${st.n} nights in a row`}</span>` : ''}</span><i>${icon('mic', 26)}</i>`, 'tonightrow', `id="ask" data-d="${t}"`)}
      ${due.length ? `<div class="todo">${due.map(cardHtml).join('')}</div>` : ''}${happened}<div class="cards">${rest.map(cardHtml).join('')}</div>`;
  }
  const plain = x.plain.map((g) => esc(g.title)).join(', '), any = plain || x.noted.length || x.meets.length || x.movies.length || x.done.length || x.pruned.length;
  return `${top}${db.entries[d] ? entryHtml(d) : c.canWrite(db.entries, d, t) ? btn('write', `<span class="grow"><b>Still open</b><span class="soft">You can write this one a day late</span></span><i>${icon('mic', 26)}</i>`, 'tonightrow', `data-d="${d}"`) : `<p class="soft">${any ? 'No entry' : d === c.LINE_START ? '2027 starts here' : 'A quiet day'}</p>`}${plain ? `<p class="kept">${plain}</p>` : ''}${happened}${btn('today', 'Back to today', 'link')}`;
}
function monitorHtml() {
  const live = db.goals.filter((g) => !g.pruned), off = live.map((g) => ({ g, x: c.drift(g, t) })).filter((q) => q.x), n = live.length;
  const say = !n ? 'Your line for 2027' : !off.length ? (n === 1 ? 'Your goal is on the line' : `All ${n} goals on the line`) : n > 2 && off.length * 2 >= n ? `The line is coming apart. ${off.length} of ${n} branched off` : `${n - off.length} of ${n} goals on the line`;
  return `${btn('toLog', say, `status ${off.length ? 'hot' : 'soft'}`)}<div class="mon ${dayShown() === t ? '' : 'past'}"><canvas id="mon" aria-hidden="true"></canvas><div class="scrub" id="scrub" tabindex="0" role="group" aria-label="Slide through the days"><div></div></div>
    ${off.map(({ g, x }) => btn('driftSheet', `<b>${esc(g.title)}</b><span>${x.quiet} days quiet</span>`, 'tip', `data-id="${g.id}" hidden`)).join('')}</div><div id="daycard">${dayCard()}</div>`;
}
function lineScreen() {
  return `<main class="scroll" id="scroll"><header class="top"><div><p class="mono">${c.dayLabel(t)}</p><h1 class="date">${c.fmt(t, { weekday: 'long', day: 'numeric', month: 'short' }).replace(',', '')}</h1></div>${btn('settings', icon('gear'), 'round', 'aria-label="Settings"')}</header>
    <div class="views">${[['line', 'Line'], ['journal', 'Journal'], ['year', 'Year']].map(([v, l]) => btn('view', l, '', `data-v="${v}" aria-pressed="${S.view === v}"`)).join('')}</div>
    ${S.view === 'line' ? monitorHtml() : S.view === 'journal' ? journalPage() : yearHtml()}</main>
  ${S.view !== 'year' && !db.entries[t] ? btn('write', icon('mic', 26), 'float away', `id="float" data-d="${t}" aria-label="Write tonight's entry"`) : ''}`;
}
// The line is drawn from the same rules that decide what branches off.
function drawLine() {
  const canvas = $('#mon'), box = $('.mon');
  if (!canvas) return;
  const from = c.lineFrom(db), no = (d) => c.daysBetween(from, d), busy = new Set([...db.meets, ...db.movies, ...db.goals.flatMap((g) => g.logs)].map((x) => x.d));
  const { threads, named } = monitor.plan(db.goals.filter((g) => !g.pruned).map((g) => ({ id: g.id, out: c.branches(g, t).map(({ a, b }) => ({ a: no(a), b: b && no(b) })) })));
  const tips = new Map([...box.querySelectorAll('.tip')].map((el) => [el.dataset.id, el]));
  tips.forEach((el, id) => { el.hidden = !named.includes(id); });
  monitor.show({ canvas, scrub: $('#scrub'), threads, tips, today: no(t), start: no(c.LINE_START), day: no(dayShown()), still: () => !!(S.j || S.sheet || S.full),
    days: (n) => { const d = c.addDays(from, n); return { entry: !!db.entries[d], other: busy.has(d), tick: c.weekStart(d) === d ? c.fmt(d, { day: 'numeric', month: 'short' }) : '' }; } },
  (n) => { const d = c.addDays(from, n); S.day = d < t ? d : null; $('#daycard').innerHTML = dayCard(); box.classList.toggle('past', d < t); photos(); peek(); });
}
// The small mic floats in the corner only when the big question isn't on screen.
function peek() {
  const at = $('#ask')?.getBoundingClientRect();
  $('#float')?.classList.toggle('away', (!!at && at.top < innerHeight - 130 && at.bottom > 0) || (S.view === 'line' && $('#scroll').scrollTop < 120));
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
    return `${head}${btn('entrySheet', `<b class="dayname">${dated(d)}</b>${e.photo ? photoTag(e.photo, 'full', 'Photo from this day') : ''}${prose(c.paragraphs(e.text).slice(0, 2).join('\n'))}${c.paragraphs(e.text).length > 2 ? '<span class="more">Keep reading</span>' : ''}`, 'hit', `data-d="${d}"`)}`;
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
// ---- Goals: the log. One block for each kind of turn, each with its own colour and its own way of counting. ----
const canTick = (g) => !g.auto && !g.pruned && !c.isDone(g);
function goalRow(g) {
  const s = c.turnOf(g, t), off = c.drift(g, t), more = s.n > g.times ? `, plus ${s.n - g.times} extra` : '', meets = g === outingGoal();
  let draw = '', say = '';
  if (g.every === 'day') {
    const from = c.weekStart(t);
    draw = `<div class="wk">${[...'MTWTFSS'].map((l, i) => { const d = c.addDays(from, i), yes = g.auto ? !!db.entries[d] : g.logs.some((x) => x.d === d), cls = `${yes ? 'y' : ''} ${d === t ? 't' : ''}`; return d > t || g.auto ? `<span class="${cls} ${d > t ? 'later' : ''}">${l}<i></i></span>` : btn('tickDay', `${l}<i></i>`, cls, `data-id="${g.id}" data-d="${d}" aria-pressed="${yes}" aria-label="${c.fmt(d, { weekday: 'long' })}"`); }).join('')}</div>`;
    if (g.auto) say = 'Counts itself from your journal';
  }
  if (g.every === 'week') { draw = `<div class="pips" aria-hidden="true">${Array.from({ length: Math.max(g.times, s.n) }, (_, i) => `<i class="${i < s.n ? 'y' : ''}"></i>`).join('')}</div>`; say = s.n >= g.times ? `Done for this week${more}` : `${s.n} of ${g.times}`; }
  if (g.every === 'month') { draw = `<div class="sq" aria-hidden="true">${Array.from({ length: Math.max(g.times, s.n) }, (_, i) => `<i class="${i >= g.times ? 'more' : i < s.n ? 'y' : ''}">${i >= g.times ? icon('plus', 14, 3) : ''}</i>`).join('')}</div>`; say = s.n >= g.times ? `Done for ${c.monthName(c.monthOf(t))}${more}` : g.times > 1 ? `${s.n} of ${g.times}` : 'Not yet'; if (meets && !s.n) say += '. Counts when you log a meetup'; }
  if (g.every === 'none') say = g.next ? `Next: ${g.next}` : g.logs.length ? `Moved ${g.logs.length} ${g.logs.length === 1 ? 'time' : 'times'}` : 'Not started';
  if (off) say = `${quiet(off)}, branched off`; else if (g.plan && g.plan >= t) say = `Planned for ${c.fmt(g.plan, { weekday: 'long' })}`;
  if (g.target > 1) say += `${say ? '. ' : ''}${c.count(g)} of ${g.target} ${g.unit} in all`;
  return `<div class="goal"><div class="grow">${btn(off ? 'driftSheet' : 'goalSheet', `<b>${esc(g.title)}</b>`, 'open', `data-id="${g.id}"`)}${draw}${say ? `<span class="say ${off ? 'hot' : ''}">${esc(say)}</span>` : ''}</div>${canTick(g) ? btn('tickDay', `<span class="box ${s.today ? 'on' : ''}">${icon('check', 22, 3)}</span>`, 'do', `data-id="${g.id}" aria-pressed="${s.today}" aria-label="Log ${esc(g.title)} today"`) : ''}</div>`;
}
function logPage() {
  const open = db.goals.filter((g) => !g.pruned && !c.isDone(g)), done = db.goals.filter((g) => !g.pruned && c.isDone(g)), left = (n) => (n ? `${n} ${n === 1 ? 'day' : 'days'} left` : 'Last day');
  const side = { day: '', week: `${left(c.daysBetween(t, c.addDays(c.weekStart(t), 6)))} this week`, month: `${left(c.daysBetween(t, c.monthEnd(t)))} in ${c.monthName(c.monthOf(t))}`, none: 'No clock' };
  if (!db.goals.length) return `<p class="empty">Add something you want to keep up, or finish, this year. You pick how often, and it stays on your line for as long as you do it.</p>${btn('goalForm', 'Add a goal', 'main')}`;
  return Object.entries(c.EVERY).map(([e, name]) => {
    const mine = open.filter((g) => g.every === e).sort((a, b) => (a.rank || 9) - (b.rank || 9));
    return mine.length ? `<section class="grp g-${e}"><header><h2>${name}</h2><span>${side[e]}</span></header>${mine.map(goalRow).join('')}</section>` : '';
  }).join('') + (done.length ? `<section><h2 class="part">Done</h2>${done.map((g) => btn('goalSheet', `<span class="grow">${esc(g.title)}</span><span class="teal">${icon('check', 20, 3)}</span>`, 'pruned', `data-id="${g.id}"`)).join('')}</section>` : '');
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
    ${seg('goalsView', [['log', 'Log'], ['map', 'Map'], ['wheel', 'Wheel']], S.goals)}
    ${S.goals === 'log' ? logPage() : wheel ? wheelPage() : `<p class="key"><i></i>${focus ? "Filled stops are what you're focusing on now" : `Tap a stop to focus on it. Pick up to ${c.FOCUS_MAX}`}</p>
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
    ${k.note ? prose(k.note, 'wnote') : ''}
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
// ---- Projects: a drawer of case files ----
const manila = (i, n) => { const a = [176, 126, 74], b = [226, 180, 114], k = n < 2 ? 1 : i / (n - 1); return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join()})`; };
function fileHtml(p, moves) {
  return `<div class="casefile ${moves ? 'opening' : ''}" role="dialog" aria-modal="true" aria-label="${esc(p.name)} file" tabindex="-1"><button class="scrim" data-act="closeFile" aria-label="Close the file"></button><div class="folder"><div class="back"></div>
    <div class="paper-in"><div class="holes" aria-hidden="true"><i></i><i></i></div><h2>${esc(p.name)}</h2><span class="stamp big ${p.status}">${p.status}</span>
      <dl>${p.v ? `<div><dt>Version</dt><dd>${esc(p.v)}</dd></div>` : ''}<div><dt>Last change</dt><dd>${p.updated ? ago(p.updated) : 'Not read yet'}</dd></div></dl>
      <p class="orders"><b>Next</b>${p.next ? esc(p.next) : 'Nothing planned yet'}</p>${p.err ? `<p class="problem">${esc(p.err)}</p>` : ''}
      ${p.log.length ? `<h3>On record</h3><ol>${p.log.map((l) => `<li><span class="when">${l.d ? c.fmt(l.d, { day: 'numeric', month: 'short' }) : ''}</span><span>${esc(l.t)}</span></li>`).join('')}</ol>` : ''}</div>
    <div class="cover" aria-hidden="true"><span>${esc(p.name)}</span></div></div>
    <div class="fileacts">${btn('projectForm', 'Edit', 'plain', `data-id="${p.id}"`)}${btn('closeFile', 'Put it back', 'main')}</div></div>`;
}
// Run a finger down the drawer and the files lift one by one. Let go without sliding to open one.
function riffle() {
  const box = $('#drawer');
  if (!box) return;
  const files = [...box.querySelectorAll('.file')], sc = $('#scroll');
  box.style.touchAction = sc.scrollHeight > sc.clientHeight + 4 ? 'pan-y' : 'none';
  let from = null, slid = false;
  const lift = (y) => { let up = null; for (const f of files) if (y >= f.getBoundingClientRect().top - (f.classList.contains('up') ? -14 : 0)) up = f; files.forEach((f) => f.classList.toggle('up', f === up)); };
  const down = () => { from = null; setTimeout(() => files.forEach((f) => f.classList.remove('up')), slid ? 500 : 0); };
  box.onpointerdown = (e) => { from = e.clientY; slid = false; lift(e.clientY); };
  box.onpointermove = (e) => { if (from === null) return; if (Math.abs(e.clientY - from) > 10) slid = true; lift(e.clientY); };
  box.onpointerup = box.onpointercancel = box.onpointerleave = down;
  box.addEventListener('click', (e) => { if (slid) { e.stopPropagation(); slid = false; } }, true);
}
function projectsScreen() {
  const at = localStorage.getItem('lh.ghAt'), list = db.projects.filter((p) => S.filter === 'All' || p.status === S.filter);
  return `<main class="scroll" id="scroll"><header class="top"><div><p class="mono ${S.gh.err ? 'hot' : ''}">${S.gh.busy ? 'Reading GitHub' : S.gh.err ? esc(S.gh.err) : at ? `Read from GitHub ${ago(at)}` : 'Not read from GitHub yet'}</p><h1>Projects</h1></div><div class="pair">${btn('leaveProjects', icon('prev'), 'round', 'aria-label="Back to the timeline"')}${btn('readGithub', icon('refresh'), `round ${S.gh.busy ? 'busy' : ''}`, 'aria-label="Read GitHub again"')}${btn('projectForm', icon('plus'), 'round', 'aria-label="Add a project"')}</div></header>
    <div class="chips">${['All', 'Live', 'Building', 'Paused'].map((f) => btn('filter', f, 'chip', `data-v="${f}" aria-pressed="${S.filter === f}"`)).join('')}</div>
    ${list.length ? `<div class="drawer ${move.moving() ? 'deal' : ''}" id="drawer">${list.map((p, i) => btn('openFile', `<span class="tab">${esc(p.name)}</span><span class="edge"><span class="stamp ${p.status}">${p.status}</span><span class="when">${p.err ? 'GitHub had a problem' : p.updated ? `Changed ${ago(p.updated)}` : 'No changes read yet'}</span><span class="ver">${esc(p.v)}</span></span>`, 'file', `data-id="${p.id}" style="--i:${i};--tab:${i % 3};background:${manila(i, list.length)}" aria-label="${esc(`${p.name}, ${p.status}${p.v ? `, version ${p.v}` : ''}. Open the file`)}"`)).join('')}<div class="front" aria-hidden="true"><i></i><span>${list.length} ${list.length === 1 ? 'file' : 'files'}</span></div></div>` : `<p class="empty">Nothing is ${S.filter === 'All' ? 'here yet' : S.filter.toLowerCase()} right now</p>`}</main>`;
}

// ---- People: me in the middle, friends further out the longer it's been ----
const initials = (name) => { const w = name.trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : name.trim().slice(0, 2)); };
const face = (p, cls = '') => `<span class="face ${cls}"><span aria-hidden="true">${esc(initials(p.name))}</span>${p.photo ? photoTag(p.photo, '', '') : ''}</span>`;
const every = (n) => (n < 14 ? `${n} days` : `${Math.round(n / 7)} weeks`);
const longDay = (d) => c.fmt(d, { day: 'numeric', month: 'long', ...(c.yearOf(d) === c.yearOf(t) ? {} : { year: 'numeric' }) });
const agoDay = (n) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);
function metSay(p) {
  const s = c.seen(db, p.id, t);
  if (p.plan && p.plan >= t) return `Planned for ${c.fmt(p.plan, { weekday: 'long', day: 'numeric', month: 'long' })}`;
  if (!s.last) return `${p.far && p.place ? `${p.place}. ` : ''}No meetup logged yet`;
  return `${p.far && p.place ? `${p.place}. ` : ''}${longDay(s.last)}, ${agoDay(s.since)}${s.gap ? `. Usually every ${every(s.gap)}` : ''}`;
}
const tone = (q) => (!q.last ? 'never' : q.since > (q.gap ?? 60) + 7 ? 'late' : 'ok');
function peopleScreen() {
  const W = 372, H = 360, spots = c.orbit(db, t, W, H), far = db.people.filter((p) => p.far), month = db.meets.filter((m) => m.d.slice(0, 7) === t.slice(0, 7)).length;
  const cur = c.person(db, S.who) ?? c.overdue(db, t)[0] ?? spots[0]?.p ?? far[0];
  const ring = (k, dash) => `<circle cx="186" cy="180" r="${152 * k}" ${dash ? 'stroke-dasharray="2 8" stroke-linecap="round"' : ''}/>`;
  // Friends I last saw on the same day are joined up.
  let arcs = '';
  for (const d of new Set(spots.map((q) => q.last).filter(Boolean))) {
    const g = spots.filter((q) => q.last === d).sort((a, b) => a.at - b.at);
    if (g.length < 2) continue;
    const gaps = g.map((q, i) => (i ? q.at - g[i - 1].at : q.at + 2 * Math.PI - g.at(-1).at)), first = gaps.indexOf(Math.max(...gaps)), row = [...g.slice(first), ...g.slice(0, first)]; // start after the widest gap, so the line never crosses me
    arcs += row.slice(1).map((q, i) => `<path class="${tone(q)}" d="M${row[i].x} ${row[i].y}Q${186 + ((row[i].x + q.x) / 2 - 186) * 1.35} ${180 + ((row[i].y + q.y) / 2 - 180) * 1.35} ${q.x} ${q.y}"/>`).join('');
  }
  const pickAttr = (p) => `data-id="${p.id}" aria-pressed="${p === cur}" aria-label="${esc(`${p.name}. ${metSay(p)}`)}"`;
  return `<main class="scroll" id="scroll"><header class="top"><div><p class="mono">${month ? `${month} ${month === 1 ? 'meetup' : 'meetups'} in ${c.fmt(t, { month: 'long' })}` : `No meetup yet in ${c.fmt(t, { month: 'long' })}`}</p><h1>People</h1></div>${btn('friendForm', icon('plus'), 'round', 'aria-label="Add a friend"')}</header>
    ${!db.people.length ? `<p class="empty">Add the friends you want to keep seeing. The longer it's been since you met, the further out they drift.</p>${btn('friendForm', 'Add a friend', 'main')}` : `
    ${spots.length ? `<div class="orbit ${move.moving() ? 'turning' : ''}" style="--from:${move.orbitDelay()};--turn:${move.ORBIT}s"><div class="disc"><svg viewBox="0 0 ${W} ${H}" fill="none" aria-hidden="true"><g class="rings">${ring(0.51)}${ring(0.66)}${ring(0.81)}${ring(1, true)}</g><g class="arcs">${arcs}</g></svg>
      ${spots.map((q) => btn('who', `<span class="level">${face(q.p, tone(q))}<span class="tag">${esc(q.p.name)}</span></span>`, 'friend', `style="left:${(q.x / W) * 100}%;top:${(q.y / H) * 100}%" ${pickAttr(q.p)}`)).join('')}</div><span class="me">You</span></div>
      <p class="hint">Friends drift out until you meet again</p>` : ''}
    ${cur ? `<section class="whocard"><h2>${esc(cur.name)}</h2><p class="soft">${esc(metSay(cur))}</p><div class="two">${btn('meetForm', 'We met up', 'main', `data-id="${cur.id}"`)}${btn('friend', 'Details', 'plain', `data-id="${cur.id}"`)}</div></section>` : ''}
    ${far.length ? `<h2 class="part">Further away</h2><p class="soft small">You won't be asked about meeting them</p><div class="fars">${far.map((p) => btn('who', `${face(p, 'far')}<span class="grow"><b>${esc(p.name)}</b><span>${esc(p.place || 'Far away')}</span></span>`, 'farone', pickAttr(p))).join('')}</div>` : ''}`}</main>`;
}

// ---- Blessings: one thread each, grown into a tree ----
const yearTint = (i, n) => { const a = [169, 121, 63], b = [255, 208, 138], k = n < 2 ? 0.6 : i / (n - 1); return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join()})`; };
function blessScreen() {
  const years = c.blessYears(db), n = db.blessings.length;
  if (S.year && !years.includes(S.year)) S.year = 0;
  const pool = db.blessings.filter((b) => !S.year || b.y === S.year), cur = pool.find((b) => b.id === S.bless) ?? (S.year ? pool[0] : c.blessOf(db, t));
  const byYear = [...(S.year ? [S.year] : years)].sort((a, b) => b - a);
  return `<main class="scroll" id="scroll"><header class="top"><div><p class="mono">${n ? `${n} good ${n === 1 ? 'thing' : 'things'} since ${years[0]}` : 'Good things that happened'}</p><h1>Blessings</h1></div>${btn('blessForm', icon('plus'), 'round', 'aria-label="Add a blessing"')}</header>
    ${!n ? `<p class="empty">Add something that went well, big or small. Each one grows a thread on your tree.</p>${btn('blessForm', 'Add the first one', 'main')}` : `
    <div class="treebox"><canvas id="tree" tabindex="0" role="button" aria-label="Open the tree, ${n} lights, one for each blessing"></canvas><p class="hint">Tap the tree to look around it</p></div>
    <div class="chips years">${years.map((y, i) => btn('year', `<i style="background:${yearTint(i, years.length)}"></i>${y}`, 'chip', `data-v="${y}" aria-pressed="${S.year === y}"`)).join('')}</div>
    ${cur ? `<section class="blesscard" data-id="${cur.id}"><div class="grow"><p class="mono">From ${cur.y}</p><h2>${esc(cur.text)}</h2></div>${pool.length > 1 ? btn('another', 'Another', 'main', `data-id="${cur.id}"`) : ''}</section>` : ''}
    ${byYear.map((y) => `<h2 class="part">${y}</h2>${db.blessings.filter((b) => b.y === y).sort((a, b) => b.at - a.at).map((b) => btn('blessForm', esc(b.text), 'blessrow', `data-id="${b.id}"`)).join('')}`).join('')}`}</main>`;
}

const tintOf = (i, n) => yearTint(i, n);
let small, big; // the tree on the tab, and the one that fills the screen
function drawTree() {
  const el = $('#tree');
  if (!el) return;
  const cur = $('.blesscard')?.dataset.id;
  small = move.tree(el, move.grow(db.blessings, tintOf), { lit: cur, year: S.year, onOpen: () => on.openTree(), still: () => !!(S.full || S.sheet || S.j || S.file) });
}
// The tree on its own: spin, tilt, zoom, tap a light.
function treeFull() {
  const b = db.blessings.find((x) => x.id === S.bless) ?? c.blessOf(db, t);
  return `<div class="treefull" role="dialog" aria-modal="true" aria-label="Your tree" tabindex="-1"><canvas id="bigtree" tabindex="0" aria-label="Tree. Arrow keys spin it, plus and minus zoom"></canvas>
    <div class="treetop"><span class="soft">Drag to spin, pinch to zoom, tap a light</span>${btn('closeTree', icon('x', 22), 'round', 'aria-label="Close the tree"')}</div>
    <div class="treezoom">${btn('treeZoom', icon('plus', 22), 'round', 'data-v="1.4" aria-label="Zoom in"')}${btn('treeZoom', icon('minus', 22), 'round', 'data-v="0.71" aria-label="Zoom out"')}</div>
    <section class="treesay" aria-live="polite"><p class="mono">From ${b.y}</p><h2>${esc(b.text)}</h2></section></div>`;
}
function pickLight(id) {
  const b = db.blessings.find((x) => x.id === id);
  S.bless = id;
  big?.pick(id);
  $('.treesay').innerHTML = `<p class="mono">From ${b.y}</p><h2>${esc(b.text)}</h2>`;
}

// ---- Locked: a handheld pad. The right thumb on its plate opens a door into the app. ----
// ---- Movies: every film is a tape on a shelf, played on an old monitor ----
const star = (size, off) => `<svg class="${off ? 'off' : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.7.9-4.9 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.4 9.5l6.7-.9z"/></svg>`;
const stars = (n, size = 16) => `<span class="stars" role="img" aria-label="${n} out of 5">${[1, 2, 3, 4, 5].map((i) => star(size, i > n)).join('')}</span>`;
const SPINE = ['#C5483A', '#2F7F86', '#D98A2B', '#6C5A9C', '#4E8A5B', '#B8577A'];
const spine = (m) => SPINE[[...m.title].reduce((n, x) => (n * 31 + x.codePointAt(0)) >>> 0, 7) % SPINE.length];
// The title is printed on the label, and the poster covers it once there is one.
const posterTag = (m, src = '') => `<span class="poster" style="background:${spine(m)}"><span>${esc(m.title)}</span>${src ? `<img src="${esc(src)}" alt="">` : m.photo ? photoTag(m.photo, '', '') : ''}</span>`;
const playing = () => db.movies.find((m) => m.id === S.movie) ?? c.moviesBy(db, 'all')[0];
const shelf = () => c.moviesBy(db, S.shelf, c.yearOf(t));
function moviesScreen() {
  const m = playing(), list = shelf(), n = db.movies.length, y = c.yearOf(t);
  const top = `<main class="scroll" id="scroll"><header class="top"><div><p class="mono">${n} ${n === 1 ? 'memory' : 'memories'} kept</p><h1>Movies</h1></div>${btn('addMovie', icon('plus'), 'round', 'aria-label="Add a movie"')}</header>`;
  const tube = m ? `<div class="picture">${posterTag(m)}<div><span class="mono">${m.d ? c.fmt(m.d, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Some time ago'}</span><h2>${esc(m.title)}</h2>${stars(m.r, 18)}${m.say ? `<p>${esc(m.say)}</p>` : ''}</div></div>` : '<div class="picture none"><div><h2>No tapes yet</h2><p>Add the last movie you watched and it plays here.</p></div></div>';
  return `${top}<section class="set" aria-label="Now playing"><div class="bezel"><div class="tube" id="tube">${tube}<i class="band"></i><canvas id="snow" width="110" height="78" aria-hidden="true"></canvas></div></div>
      <div class="panel"><div class="slot" id="slot">${m ? `<span style="--lab:${spine(m)}">${esc(m.title)}</span>` : ''}</div>${btn('dial', `<i style="transform:rotate(${S.dial * 40}deg)"></i>`, 'knob', `id="knob" aria-label="Next tape" ${n > 1 ? '' : 'disabled'}`)}</div></section>
    ${m ? `<div class="two keys">${btn('thatDay', 'See that day', 'plain', m.d && m.d >= c.lineFrom(db) ? '' : 'disabled')}${btn('movieSheet', 'Edit this', 'plain', `data-id="${m.id}"`)}</div>
    <div class="minis">${[['all', 'All'], ['best', '4 stars up'], ['year', y]].map(([k, l]) => btn('shelf', `<span><b>${c.moviesBy(db, k, y).length}</b>${l}</span>`, '', `data-v="${k}" aria-pressed="${S.shelf === k}"`)).join('')}</div>
    ${list.length ? `<div class="shelf">${list.map((x) => btn('play', `<span class="cart">${posterTag(x)}${stars(x.r, 14)}</span>${x.id === m.id ? '<em>Playing</em>' : ''}`, `tape ${x.id === m.id ? 'out' : ''}`, `data-id="${x.id}" aria-label="Play ${esc(x.title)}, ${x.r} out of 5"`)).join('')}</div>` : '<p class="empty">No tapes on this shelf yet.</p>'}` : btn('addMovie', 'Add a movie', 'main keys')}</main>`;
}
function load(id) { S.movie = id; render(); $('.set')?.classList.add('load'); monitor.snow($('#snow')); }
// The tape flies off the shelf and into the slot.
function play(id) {
  const cart = $(`.tape[data-id="${id}"] .cart`), sc = $('#scroll');
  if (!cart || !move.moving() || id === playing()?.id) { sc.scrollTo({ top: 0, behavior: move.moving() ? 'smooth' : 'auto' }); if (id !== playing()?.id) load(id); return; }
  const a = cart.getBoundingClientRect(), fly = cart.cloneNode(true);
  fly.classList.add('flying'); Object.assign(fly.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(fly); cart.style.visibility = 'hidden'; sc.scrollTop = 0;
  const b = $('#slot').getBoundingClientRect(), dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2;
  fly.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy + 46}px) scale(.9) rotate(-4deg)`, offset: 0.7 }, { transform: `translate(${dx}px, ${dy}px) scale(.9, .12)`, opacity: 0.9 }], { duration: 520, easing: 'cubic-bezier(.3,.7,.2,1)' }).finished.catch(() => {}).then(() => { fly.remove(); if (S.tab === 'movies' && !S.locked) load(id); });
}
function turnDial(n) {
  const list = shelf().length ? shelf() : c.moviesBy(db, 'all'), i = list.findIndex((m) => m.id === playing()?.id);
  if (!list.length) return;
  S.dial += n; load(list[((i < 0 ? 0 : i + n) + list.length) % list.length].id);
}
// Searching as you type. Only the newest search may fill the list.
let asked = 0, askTimer;
function findFilms(q) {
  const me = asked += 1, put = (films, say) => { if (me === asked && S.sheet?.kind === 'find') { S.sheet.films = films; $('#hits').innerHTML = hitsHtml(say); } };
  clearTimeout(askTimer);
  if (q.trim().length < 2) { put([], ''); return; }
  put(S.sheet.films ?? [], 'Looking for posters');
  askTimer = setTimeout(() => phone.findFilms(q.trim()).then((films) => put(films, films.length ? '' : 'No poster found for that.'), () => put([], "Couldn't look up posters. You can still add it.")), 400);
}
function hitsHtml(say = '') {
  const { films = [], f } = S.sheet, own = f.title.trim();
  return `${films.map((m, i) => btn('pickFilm', `${posterTag(m, m.poster)}<span class="grow"><b>${esc(m.title)}</b><span class="soft">${m.year ?? ''}</span></span>`, 'found', `data-i="${i}"`)).join('')}${say ? `<p class="soft" role="status">${esc(say)}</p>` : ''}${own ? btn('pickFilm', `Add "${esc(own)}" without a poster`, 'link') : ''}`;
}

const PRINT = '<svg width="72" height="72" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M9 25a24 24 0 0 1 46 0M14 42V32a18 18 0 0 1 36 0v10M20 49V32a12 12 0 0 1 24 0v15M26 54V32a6 6 0 0 1 12 0v20M32 32v25"/></svg>';
const lockScreen = (fresh) => `<main class="gate locked"><div class="slab ${fresh ? 'wake' : ''}"><div class="glass">
    <div class="readout"><p class="mono">${c.fmt(t, { weekday: 'long', day: 'numeric', month: 'short' })}</p><h1>LifeHub is locked</h1><svg viewBox="0 0 240 40" aria-hidden="true"><path d="M0 20C40 20 40 6 80 6S120 34 160 34 200 20 240 20"/><circle cx="80" cy="6" r="5"/><circle cx="160" cy="34" r="5"/></svg><p class="mono">${c.dayLabel(t)}</p></div>
    ${btn('unlock', PRINT, `plate ${asking ? 'on' : ''}`, 'aria-label="Unlock with your fingerprint"')}<p class="mono" id="padsay" role="status">Touch to open the door</p></div></div>${db.entries[t] ? '' : btn('write', 'Just write tonight', 'plain', `data-d="${t}"`)}</main>`;
// The app is already drawn underneath by the time this plays. A tap skips it.
function walkThrough(gate) {
  const door = document.createElement('div');
  door.id = 'door';
  door.ariaHidden = 'true';
  gate.inert = true;
  $('h1', gate).textContent = 'The door is open';
  $('#padsay', gate).textContent = 'Walk through';
  door.append(gate);
  door.insertAdjacentHTML('beforeend', '<i class="smoke"></i><i class="halo"></i><i class="pane"></i>');
  document.body.append(door);
  door.onclick = () => door.remove();
  setTimeout(() => door.remove(), 2450); // matches `doorway` in styles.css
}

const TABS = [['line', 'Timeline'], ['goals', 'Goals'], ['people', 'People'], ['bless', 'Blessings'], ['movies', 'Movies']];
function render() {
  if (broken) return;
  const base = $('#base'), key = S.locked ? 'lock' : db.welcomed ? S.tab + S.view + S.goals : 'hello', same = base.dataset.key === key, top = $('#scroll')?.scrollTop ?? 0;
  base.dataset.key = key;
  if (S.locked) base.innerHTML = lockScreen(!same);
  else if (!db.welcomed) base.innerHTML = `<main class="gate start"><svg viewBox="0 0 390 300" aria-hidden="true"><g fill="none" stroke-width="30"><path d="M-40 280C190 280 160 60 430 60" stroke="#F59A2E"/><path d="M-40 310C190 310 160 90 430 90" stroke="#B9471F"/><path d="M-40 340C190 340 160 120 430 120" stroke="#7A2F17"/></g></svg><h1>One line for your whole year</h1><p>Your journal, goals and people, kept on this phone only.</p>${btn('begin', 'Start my line', 'main')}${btn('restore', 'I have a LifeHub file', 'plain')}</main>`;
  else base.innerHTML = `${{ line: lineScreen, goals: goalsScreen, people: peopleScreen, bless: blessScreen, movies: moviesScreen, projects: projectsScreen }[S.tab]()}<div class="fade"></div>
    <nav aria-label="Main">${TABS.map(([id, l]) => btn('tab', `${icon(id)}<span>${l}</span>`, '', `data-v="${id}" ${S.tab === id ? 'aria-current="page"' : ''}`)).join('')}</nav>`;
  if (same && $('#scroll')) $('#scroll').scrollTop = top;
  move.setMotion(db.settings.motion !== false);
  drawLine();
  drawMap();
  drawTree();
  riffle();
  $('#scroll')?.addEventListener('scroll', peek, { passive: true });
  peek();
  $('.months-row [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  photos();
  renderOver();
}

// Photos load only when their row comes near the screen.
const near = new IntersectionObserver((seen) => seen.forEach(async ({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  near.unobserve(target);
  const id = target.dataset.photo;
  if (!urls.has(id)) { const blob = await store.getPhoto(id).catch(() => null); if (blob) urls.set(id, URL.createObjectURL(blob)); }
  if (urls.has(id)) { target.src = urls.get(id); } else target.remove();
}), { rootMargin: '400px' });
const photos = () => document.querySelectorAll('img[data-photo]:not([src])').forEach((el) => near.observe(el));

// ---- Sheets ----
const sheetBody = {
  entry({ d, raw, sure }) {
    const e = db.entries[d], all = Object.keys(db.entries).sort(), i = all.indexOf(d), go = (act, to, say) => btn('entrySheet', icon(act), 'round', `data-d="${to ?? ''}" aria-label="${say}" ${to ? '' : 'disabled'}`);
    return `<div class="between">${btn('close', icon('x'), 'round', 'aria-label="Close"')}<span class="mono">${c.beforeLine(d) ? 'Warm-up' : `Day ${c.dayNo(d)}`}</span><div class="pair">${go('prev', all[i - 1], 'Older entry')}${go('next', all[i + 1], 'Newer entry')}</div></div>
      <h1>${c.fmt(d, { weekday: 'long' })}<br><span class="soft">${c.fmt(d, { day: 'numeric', month: 'long', ...(c.yearOf(d) === c.yearOf(t) ? {} : { year: 'numeric' }) })}</span></h1>${e.photo ? photoTag(e.photo, 'full', 'Photo from this day') : ''}${prose(raw ? e.raw : e.text)}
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
    const g = goal(id), d = c.drift(g, t) ?? { quiet: 0 }, sat = c.nextSaturday(t), turn = { day: 'three days', week: 'a whole week', month: 'a whole month' }[g.every];
    return `<p class="mono">${d.moved ? `Last moved ${c.fmt(d.since, { day: 'numeric', month: 'short' })}` : 'Not started yet'}</p><h2>${esc(g.title)} branched off</h2>
      <p>It has been quiet for ${d.quiet} days, and ${turn} went by with nothing logged. Bring it back to the line, or drop it on purpose.</p>
      ${btn('log', 'I did it today', 'main', `data-id="${id}"`)}${btn('plan', `Plan it for ${c.fmt(sat, { weekday: 'long' })}`, 'plain', `data-id="${id}" data-d="${sat}"`)}<div class="two">${btn('pruneSheet', 'Prune it', 'danger', `data-id="${id}"`)}${btn('goalForm', 'Change how often', 'plain', `data-id="${id}"`)}</div>${btn('close', 'Decide later', 'link')}`;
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
  friendForm({ f }) {
    return `<h2>Add a friend</h2><label class="field">Name<input data-f="name" value="${esc(f.name)}" maxlength="40" autocomplete="off"></label><p class="label">Where do they live?</p>${seg('formFar', [['', 'Nearby'], ['1', 'Far away']], f.far ? '1' : '')}
      ${f.far ? `<label class="field">City, if you like<input data-f="place" value="${esc(f.place)}" maxlength="40" autocomplete="off"></label>` : ''}${f.err ? `<p class="hot" role="alert">${esc(f.err)}</p>` : ''}${btn('addFriend', 'Add friend', 'main')}`;
  },
  friend({ id, sure }) {
    const p = c.person(db, id), s = c.seen(db, id, t), mine = db.meets.filter((m) => m.who.includes(id)).sort((a, b) => (a.d < b.d ? 1 : -1));
    if (sure) return `<h2>Remove ${esc(p.name)}?</h2><p>Their photo goes too, and they come off the meetups you logged. This can't be undone.</p>${btn('dropFriend', 'Remove', 'danger', `data-id="${id}"`)}${btn('sheet', 'Keep', 'plain', 'data-k="sure" data-v=""')}`;
    return `<div class="who">${face(p, `huge ${p.far ? 'far' : tone(s)}`)}<div class="grow"><h2>${esc(p.name)}</h2><div class="wrap">${btn('face', `${icon('camera', 20)}${p.photo ? 'Change photo' : 'Add a photo'}`, 'chip')}${p.photo ? btn('noFace', 'Remove', 'chip', `data-id="${id}"`) : ''}</div></div></div>
      ${btn('meetForm', 'We met up', 'main', `data-id="${id}"`)}
      ${p.plan && p.plan >= c.addDays(t, -2) ? `<div class="between"><span>Planned for ${c.fmt(p.plan, { weekday: 'long', day: 'numeric', month: 'long' })}</span>${btn('unplan', 'Cancel it', 'link', `data-id="${id}"`)}</div>` : btn('planMeet', 'Plan a meetup', 'plain', `data-id="${id}"`)}
      <p class="label">Where do they live?</p>${seg('setFar', [['', 'Nearby'], ['1', 'Far away']], p.far ? '1' : '')}
      ${p.far ? `<label class="field">City<input id="place" value="${esc(p.place)}" maxlength="40" autocomplete="off"></label><p class="soft small">You won't be asked about meeting up while they're far away.</p>` : `<p class="label">Suggest a meetup</p>${seg('setNudge', [['1', 'Now and then'], ['', 'Never']], p.nudge ? '1' : '')}<p class="soft small">${!p.nudge ? 'They stay on your People tab and never show on your timeline.' : s.gap ? `You meet about every ${every(s.gap)}, so I only ask once it's been longer than that.` : "I'll ask after about 2 months. Once you've met 3 times, I'll use your usual gap instead."}</p>`}
      <h2 class="part">${mine.length ? `Met ${mine.length} ${mine.length === 1 ? 'time' : 'times'}` : 'No meetups yet'}</h2>${mine.length ? `<div>${mine.slice(0, 30).map((m) => btn('meetView', `<span class="mono">${c.fmt(m.d, { day: 'numeric', month: 'short', year: '2-digit' })}</span><span class="grow">${esc(m.what || (m.who.length > 1 ? `With ${c.nameList(m.who.filter((x) => x !== id).map((x) => c.person(db, x)?.name).filter(Boolean))}` : 'Just the two of you'))}</span>`, 'metrow', `data-id="${m.id}"`)).join('')}</div>` : ''}
      <label class="field">Name<input id="pname" value="${esc(p.name)}" maxlength="40" autocomplete="off"></label>${btn('sheet', 'Remove this friend', 'link', 'data-k="sure" data-v="1"')}`;
  },
  // Starts with just the friend I tapped. Others are one tap away.
  meetForm({ who, day, d, m, others, f }) {
    const g = outingGoal(), names = c.nameList(who.map((id) => c.person(db, id).name));
    return `<h2>${who.length ? `You met ${esc(names)}` : 'Who did you meet?'}</h2>${seg('meetDay', [['today', 'Today'], ['yesterday', 'Yesterday'], ['pick', 'Pick a day']], day)}${day === 'pick' ? calendar(m, d, null, t) : ''}
      ${btn('sheet', `<span class="grow">${who.length > 1 ? `${who.length} people` : 'Just the two of you'}</span><b class="amber">${others ? 'Done' : 'Add others'}</b>`, 'othersrow', `data-k="others" data-v="${others ? '' : 1}" aria-expanded="${!!others}"`)}
      ${others ? `<div class="faces">${[...db.people].sort((a, b) => (a.name < b.name ? -1 : 1)).map((p) => btn('withThem', `${face(p, who.includes(p.id) ? 'ok' : '')}<span>${esc(p.name)}</span>`, 'pickface', `data-id="${p.id}" aria-pressed="${who.includes(p.id)}"`)).join('')}</div>` : ''}
      <label class="field">What did you do? (optional)<input data-f="what" value="${esc(f.what)}" maxlength="200" placeholder="Badminton, dinner, a movie" autocomplete="off"></label>
      ${g ? btn('countGoal', `<span class="grow">Also log "${esc(g.title)}"</span><i class="switch ${f.goal ? 'on' : ''}"></i>`, 'option', `role="switch" aria-checked="${f.goal}"`) : ''}
      ${btn('saveMeet', d === t ? 'Save for today' : `Save for ${longDay(d)}`, 'main', who.length ? '' : 'disabled')}`;
  },
  planMeet: ({ id, d, m }) => `<h2>Meet ${esc(c.person(db, id).name)}</h2><p>Pick a day. It shows on your timeline until then.</p>${calendar(m, d, t, null)}${btn('savePlan', `Plan for ${c.fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}`, 'main', `data-id="${id}"`)}`,
  meetView({ id, sure }) {
    const m = db.meets.find((x) => x.id === id);
    return `<p class="mono">${c.fmt(m.d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p><h2>Met ${esc(c.metNames(db, m))}</h2>${m.what ? `<p>${esc(m.what)}</p>` : ''}<div class="faces">${m.who.map((x) => c.person(db, x)).filter(Boolean).map((p) => btn('friend', `${face(p, 'ok')}<span>${esc(p.name)}</span>`, 'pickface', `data-id="${p.id}"`)).join('')}</div>${btn('dropMeet', 'Remove this meetup', 'plain', `data-id="${id}"`)}`;
  },
  blessForm({ id, f, sure, hearing }) {
    const now = c.yearOf(t), years = [...new Set([...Array.from({ length: 5 }, (_, i) => now - i), ...c.blessYears(db), f.y])].sort((a, b) => b - a);
    if (sure) return `<h2>Remove this blessing?</h2><p>${esc(f.text)}</p>${btn('dropBless', 'Remove it', 'danger', `data-id="${id}"`)}${btn('sheet', 'Keep it', 'plain', 'data-k="sure" data-v=""')}`;
    return `<h2>${id ? 'Edit this one' : f.from ? 'Is this one a blessing?' : 'What went well?'}</h2>${f.from ? '<p class="soft">From the entry you just saved. Change the words if you like.</p>' : ''}
      <div class="say"><textarea data-f="text" aria-label="Your blessing" maxlength="300" placeholder="Write it, or tap the mic and say it">${esc(f.text)}</textarea>${btn('sayBless', icon(hearing ? 'check' : 'mic', 22), `round ${hearing ? 'on' : ''}`, `aria-label="${hearing ? 'Done talking' : 'Say it'}"`)}</div>${hearing ? '<p class="soft small" role="status">Listening. Tap the tick when you\'re done</p>' : ''}${f.err ? `<p class="hot" role="alert">${esc(f.err)}</p>` : ''}
      <p class="label">Which year?</p><div class="chips">${years.map((y) => btn('blessYear', y, 'chip', `data-v="${y}" aria-pressed="${f.y === y}"`)).join('')}</div>
      ${btn('saveBless', id ? 'Save changes' : f.from ? 'Keep it' : 'Add it to the tree', 'main')}${f.from ? btn('close', 'Not this time', 'plain') : ''}${id ? btn('sheet', 'Remove it', 'link', 'data-k="sure" data-v="1"') : ''}
      ${id ? '' : btn('toggleSuggest', `<span class="grow">Suggest one from my journal<span class="soft">${db.settings.suggest ? 'After you save an entry I may offer one line. Nothing is added until you tap Keep it' : 'Off. Only what you add yourself goes on the tree'}</span></span><i class="switch ${db.settings.suggest ? 'on' : ''}"></i>`, 'option', `role="switch" aria-checked="${db.settings.suggest}"`)}`;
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
    const areas = [...new Set([...c.AREAS, ...db.goals.map((g) => g.area).filter(Boolean)])];
    const chip = (act, l, v, on, cls = '') => btn(act, esc(l), `chip ${cls}`, `data-v="${esc(v)}" aria-pressed="${on}"`);
    return `<label class="field ask">${f.id ? 'Your goal' : 'What do you want in 2027?'}<input data-f="title" value="${esc(f.title)}" maxlength="120" placeholder="Learn freestyle swimming" autocomplete="off"></label>
      ${f.err ? `<p class="hot" role="alert">${esc(f.err)}</p>` : ''}
      <p class="q">Where does it belong?</p><div class="chips">${areas.map((a) => chip('area', a, a, f.area === a)).join('')}</div>
      <p class="q">How much does it matter there?</p><div class="chips">${[1, 2, 3, 4].map((n) => chip('rank', n === 1 ? 'Most' : RANK[n], n, f.rank === n, `r${n}`)).join('')}</div>
      ${f.auto ? '' : `<p class="q">How often?</p><div class="chips four">${Object.entries(c.EVERY).map(([v, l]) => chip('every', l, v, f.every === v)).join('')}</div>
      ${f.every === 'week' || f.every === 'month' ? `<div class="between"><span>Times a ${f.every}</span><div class="stepper">${btn('times', icon('minus'), 'round', `data-n="-1" aria-label="Fewer" ${f.times > 1 ? '' : 'disabled'}`)}<b>${f.times}</b>${btn('times', icon('plus'), 'round', `data-n="1" aria-label="More" ${f.times < c.TIMES_MAX[f.every] ? '' : 'disabled'}`)}</div></div>` : ''}
      <p class="ruletext">${{ day: 'Tick it every day, on the timeline or in the log. One or two missed days are fine. It branches off after the third.', week: f.times > 1 ? `Aim for ${f.times} a week, on any days. A short week stays on the line. It branches off only when a whole week, Monday to Sunday, has none.` : 'Any day, Monday to Sunday. Miss a whole week and it branches off.', month: `${f.times > 1 ? `Aim for ${f.times} a month, on any days.` : 'Once is enough.'} More than that counts as extra. It branches off only when a whole month has none.`, none: 'No timer and no warnings. Log it whenever it moves.' }[f.every]}</p>
      ${f.every === 'none' ? `<label class="field">Next step (optional)<input data-f="next" value="${esc(f.next)}" maxlength="120" placeholder="The next small thing" autocomplete="off"></label>` : ''}`}
      ${btn('toggleQuest', `<span class="grow"><b>Focus on it now</b><span>Fills its stop until ${c.fmt(c.quarterEnd(c.quarter(t)), { day: 'numeric', month: 'long' })}. ${c.FOCUS_MAX} goals at most</span></span><i class="switch ${f.quest ? 'on' : ''}"></i>`, `focusrow ${f.quest ? 'on' : ''}`, `role="switch" aria-checked="${!!f.quest}"`)}
      ${f.auto ? '' : f.counting ? `<div class="two"><label class="field">How many<input data-f="target" value="${f.target || ''}" inputmode="numeric" maxlength="4" placeholder="52"></label><label class="field">Of what<input data-f="unit" value="${esc(f.unit)}" maxlength="30" placeholder="posts" autocapitalize="off" autocomplete="off"></label></div>${btn('counting', "Don't count it", 'link')}` : btn('counting', 'Count it, like 52 posts', 'link')}
      ${btn('saveGoal', f.id ? 'Save changes' : 'Add goal', 'main')}`;
  },
  find: ({ f }) => `<h2>What did you watch?</h2><label class="field">Movie title<input data-f="title" id="filmq" value="${esc(f.title)}" placeholder="Start typing" maxlength="120" autocomplete="off"></label><div id="hits">${hitsHtml()}</div><p class="soft small">Posters come from Wikipedia. Only the title you type is sent.</p>`,
  movie({ f, sure, m, d, day }) {
    if (sure) return `<h2>Remove ${esc(f.title)}?</h2><p>Its rating and your line about it go too.</p>${btn('dropMovie', 'Remove', 'danger', `data-id="${f.id}"`)}${btn('sheet', 'Keep it', 'plain', 'data-k="sure" data-v=""')}`;
    return `<div class="withposter">${posterTag({ ...f, title: f.title }, f.poster)}<div>${f.year ? `<p class="mono">${f.year}</p>` : ''}<h2>${esc(f.title)}</h2>${btn('ownCover', f.photo || f.poster ? 'Change picture' : 'Add a picture', 'link')}</div></div>
      <p class="label">Your rating</p><div class="rate">${[1, 2, 3, 4, 5].map((i) => btn('rateMovie', star(38), i <= f.r ? 'on' : '', `data-v="${i}" aria-label="${i} out of 5" aria-pressed="${f.r === i}"`)).join('')}</div>
      <p class="label">When did you watch it?</p><div class="chips four">${[['today', 'Today'], ['yesterday', 'Yesterday'], ['pick', d && day === 'pick' ? c.fmt(d, { day: 'numeric', month: 'short', year: c.yearOf(d) === c.yearOf(t) ? undefined : 'numeric' }) : 'Another day'], ['never', "Can't remember"]].map(([v, l]) => btn('movieDay', l, 'chip', `data-v="${v}" aria-pressed="${day === v}"`)).join('')}</div>${day === 'pick' ? calendar(m, d, null, t) : ''}
      <label class="field">One line about it (optional)<input data-f="say" value="${esc(f.say)}" maxlength="300" autocomplete="off"></label>${btn('saveMovie', f.id ? 'Save changes' : 'Add movie', 'main', f.r ? '' : 'disabled')}${f.id ? btn('sheet', 'Remove this movie', 'link', 'data-k="sure" data-v="1"') : ''}`;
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
      ${btn('toggleMotion', `<span class="grow">Gentle motion<span class="soft">The line glows and moves, friends circle, the tree turns, the lock opens a door</span></span><i class="switch ${s.motion !== false ? 'on' : ''}"></i>`, 'option', `role="switch" aria-checked="${s.motion !== false}"`)}
      ${btn('toProjects', `<span class="grow">Projects<span class="soft">${db.projects.length} case ${db.projects.length === 1 ? 'file' : 'files'}</span></span>${icon('next', 20)}`, 'option')}
      <p class="label">I talk in</p><div class="chips">${[['en-US', 'English'], ['ms-MY', 'Malay']].map(([v, l]) => btn('lang', l, 'chip', `data-v="${v}" aria-pressed="${s.lang === v}"`)).join('')}</div>
      <label class="field">Gemini key for a better tidy-up (optional)<input id="key" type="password" value="${esc(phone.aiKey())}" autocomplete="off" spellcheck="false"></label>
      <p class="soft small">Without a key, tidying happens on this phone. With one, what you say in the journal and check-ins is sent to Google, and on its free plan Google may use them to improve its products.</p>
      <h2 class="part">Backup</h2><p class="${S.backupErr ? 'hot' : 'soft'}">${S.backupErr ? `The last backup failed: ${esc(S.backupErr)}` : phone.isNative() ? `Saved to Documents/LifeHub on this phone after every change${at ? `. Last one ${ago(at)}` : ''}. Send a copy to Google Drive now and then, in case you lose the phone.` : 'Download a copy now and then.'}</p>
      ${btn('share', 'Send a backup', 'main')}${btn('restore', 'Restore from a file', 'plain')}<p class="soft small">To restore, pick the .json file and the photos together. Nothing already here is removed. The same button adds friends, blessings and movies from a LifeHub file. Backup files aren't locked, so keep them somewhere private.</p>`;
  },
};

// A month to pick one day from. Days outside lo to hi can't be tapped.
function calendar(m, sel, lo, hi) {
  const pad = (new Date(m + 'T00:00:00Z').getUTCDay() + 6) % 7, before = c.addDays(m, -1), next = c.addDays(m, 32).slice(0, 8) + '01';
  let days = '<span></span>'.repeat(pad);
  for (let d = m; d.slice(0, 7) === m.slice(0, 7); d = c.addDays(d, 1)) days += (lo && d < lo) || (hi && d > hi) ? `<span class="off">${Number(d.slice(8))}</span>` : btn('calDay', Number(d.slice(8)), d === sel ? 'on' : '', `data-d="${d}" aria-label="${longDay(d)}" aria-pressed="${d === sel}"`);
  const arrow = (act, d, ok, say) => btn('calMonth', icon(act, 22), 'mini', `data-d="${d}" aria-label="${say}" ${ok ? '' : 'disabled'}`);
  return `<div class="picker"><div class="between">${arrow('prev', before.slice(0, 8) + '01', !lo || before >= lo, 'Earlier month')}<b>${c.fmt(m, { month: 'long', year: 'numeric' })}</b>${arrow('next', next, !hi || next <= hi, 'Later month')}</div><div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => `<span class="mono">${x}</span>`).join('')}${days}</div></div>`;
}
// The goal a meetup can count towards, like "One outing with friends per month".
const outingGoal = () => db.goals.find((g) => !g.pruned && !c.isDone(g) && !g.auto && /\b(outings?|hang ?(outs?|ing out)|(meet|see|with)\b.*\bfriends?)\b/i.test(`${g.title} ${g.unit}`));
const firstOf = (d) => d.slice(0, 8) + '01';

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
  const over = $('#over'), key = S.full && !S.locked ? 'tree' : S.j ? `j${S.j.step}${!!S.j.quit}${S.j.q ?? ''}` : S.sheet && !S.locked ? S.sheet.kind + (S.sheet.step ?? '') + (S.sheet.id ?? S.sheet.d ?? '') + (S.sheet.sure ?? '') : S.file && !S.locked && db.projects.some((p) => p.id === S.file) ? `file${S.file}` : '';
  const fresh = key !== overKey, top = $('.sheet', over)?.scrollTop ?? 0;
  if (!overKey && key) backTo = document.activeElement?.dataset?.act;
  if (key === 'tree') {
    if (!fresh) return;
    over.innerHTML = treeFull(); $('#base').inert = true; overKey = key;
    big = move.tree($('#bigtree'), move.grow(db.blessings, tintOf), { lit: S.bless ?? c.blessOf(db, t).id, year: S.year, full: true, onPick: pickLight });
    $('.treefull').focus({ preventScroll: true });
    return;
  }
  over.innerHTML = S.j ? `<div class="journal ${S.j.check ? 'checkin' : ''} ${fresh && !S.j.q ? 'rise' : ''}" role="dialog" aria-modal="true" aria-label="${S.j.check ? 'Check-in' : 'Journal'}" tabindex="-1">${journalHtml()}</div>`
    : key.startsWith('file') ? fileHtml(db.projects.find((p) => p.id === S.file), fresh && !S.filed && move.moving()) : key ? `<button class="scrim" data-act="close" aria-label="Close"></button><div class="sheet ${S.sheet.kind === 'entry' ? 'reader' : ''} ${fresh ? 'rise' : ''}" role="dialog" aria-modal="true" tabindex="-1"><span class="grab"></span>${sheetBody[S.sheet.kind](S.sheet)}</div>` : '';
  if (key.startsWith('file')) S.filed = true;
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
  if (!j.edit) Object.assign(S, { tab: 'line', view: 'line', day: j.d < t ? j.d : null });
  db.welcomed = true;
  await commit(j.edit ? 'Changes saved' : c.beforeLine(j.d) ? (j.d === t ? 'Tonight is written' : `${c.fmt(j.d, { weekday: 'long' })} is written`) : `Day ${c.dayNo(j.d)} is on the line`);
  const glad = !j.edit && db.settings.suggest && !S.locked && c.gladLine(j.text);
  if (glad) show('blessForm', { f: { text: glad.slice(0, 300), y: c.yearOf(j.d), from: true } });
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
  tab: ({ v }) => { if (v === 'line') { S.day = null; S.view = 'line'; } S.tab = v; render(); $('#scroll').scrollTop = 0; if (v === 'movies') $('#tube').classList.add('on'); },
  view: ({ v }) => { S.view = v; S.shown = 60; render(); $('#scroll').scrollTop = 0; },
  toLog: () => { Object.assign(S, { tab: 'goals', goals: 'log' }); render(); $('#scroll').scrollTop = 0; },
  hop: ({ n }) => monitor.goTo(c.daysBetween(c.lineFrom(db), dayShown()) + Number(n)),
  today: () => monitor.goTo(c.daysBetween(c.lineFrom(db), t)),
  // One tap logs a day, another takes it back.
  tickDay: ({ id, d = t }) => {
    const g = goal(id), had = g.logs.some((l) => l.d === d), was = c.drift(g, t);
    change(had ? 'Log removed' : was ? `${g.title} is back on the line` : `${g.title} logged`, () => {
      const x = goal(id);
      if (had) x.logs = x.logs.filter((l) => l.d !== d); else { x.logs.push({ d, n: '' }); x.logs.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)); if (d === t) x.plan = null; }
      if (x.target) x.done = x.logs.length >= x.target ? x.done ?? t : null;
    });
  },
  goalsView: ({ v }) => { S.goals = v; S.look = null; render(); $('#scroll').scrollTop = 0; },
  older: () => { S.shown += 120; render(); },
  settings: () => show('settings'),
  close: () => { if (S.sheet?.hearing) phone.hush().catch(() => {}); S.sheet = null; renderOver(); },
  sheet: ({ k, v }) => { S.sheet[k] = v; renderOver(); },
  undo: () => { const f = undoing; $('#toast').innerHTML = ''; if (f && ['friend', 'meetView', 'planMeet'].includes(S.sheet?.kind)) S.sheet = null; f?.(); },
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
      if (old) goal(id).quest = quest; else db.goals.push(c.cleanGoal({ id, title, area: p.area, rank: openGoals(p.area).length ? 0 : 1, every: 'week', times: 1, start: t, logs: [], quest }));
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
  prune: async ({ id }) => { const why = $('#why').value.trim(); S.sheet = null; renderOver(); const ms = monitor.dissolve(id); if (ms) await new Promise((ok) => setTimeout(ok, ms)); if (!goal(id)) return; change('Pruned', () => { Object.assign(goal(id), { pruned: { d: t, why }, plan: null }); }); },
  revive: ({ id }) => { S.sheet = null; change('Back on the line', () => { Object.assign(goal(id), { pruned: null, revived: t }); }); },
  deleteGoal: ({ id }) => { S.sheet = null; change('Goal deleted', () => { db.goals = db.goals.filter((g) => g.id !== id); }); },
  goalForm: ({ id, area = '' }) => {
    const g = id && goal(id);
    show('goalForm', { f: g ? { ...g, quest: g.quest === c.quarter(t), counting: g.target > 0 } : { title: '', area: area === 'Other' ? '' : area, rank: area ? 1 : 0, target: '', unit: '', every: 'week', times: 1, next: '', quest: false, counting: false } });
  },
  focus: ({ id }) => {
    const g = goal(id), on = inFocus(g);
    if (!on && focusFull(id)) return;
    S.sheet = null;
    change(on ? 'Out of focus' : `Focusing on ${g.title}`, () => { goal(id).quest = on ? null : c.quarter(t); });
  },
  counting: () => { const f = form(); f.counting = !f.counting; if (!f.counting) f.target = ''; renderOver(); },
  every: ({ v }) => { Object.assign(form(), { every: v, times: 1 }); renderOver(); },
  times: ({ n }) => { form().times += Number(n); renderOver(); },
  area: ({ v }) => { form().area = form().area === v ? '' : v; renderOver(); },
  rank: ({ v }) => { form().rank = form().rank === Number(v) ? 0 : Number(v); renderOver(); },
  toggleQuest: () => { if (!form().quest && focusFull(form().id)) return; form().quest = !form().quest; renderOver(); },
  saveGoal: () => {
    const f = form(), n = (v) => Number.parseInt(v, 10) || 0;
    if (!f.title.trim()) { f.err = 'Give the goal a name first'; renderOver(); return; }
    const old = f.id && goal(f.id), next = { title: f.title.trim(), area: f.area ?? '', rank: f.rank ?? 0, target: f.counting ? n(f.target) : f.auto ? f.target : 0, unit: f.unit.trim() || 'times', every: f.every, times: f.times, next: f.every === 'none' ? f.next.trim() : '', quest: f.quest ? c.quarter(t) : old && old.quest !== c.quarter(t) ? old.quest : null };
    S.sheet = null;
    change('Goal saved', () => { if (old) Object.assign(goal(f.id), next); else db.goals.push(c.cleanGoal({ id: c.uid(), start: t, logs: [], ...next })); });
  },
  // People
  who: ({ id }) => { S.who = id; render(); },
  friendForm: () => show('friendForm', { f: { name: '', far: false, place: '' } }),
  formFar: ({ v }) => { form().far = !!v; renderOver(); },
  addFriend: () => {
    const f = form(), name = f.name.trim();
    f.err = !name ? 'Give them a name first' : db.people.some((p) => p.name.toLowerCase() === name.toLowerCase()) ? `${name} is already here` : '';
    if (f.err) { renderOver(); return; }
    const p = c.cleanPerson({ id: c.uid(), name, far: f.far, place: f.place });
    S.who = p.id; S.sheet = { kind: 'friend', id: p.id };
    db.people.push(p);
    commit(`${name} added`);
  },
  friend: ({ id }) => show('friend', { id }),
  face: () => $('#face').click(),
  noFace: async ({ id }) => { const p = c.person(db, id), old = p.photo; p.photo = null; await commit('Photo removed'); store.dropPhoto(old).catch(() => {}); },
  setFar: ({ v }) => { const p = c.person(db, S.sheet.id); p.far = !!v; if (p.far) p.plan = null; commit(); },
  setNudge: ({ v }) => { c.person(db, S.sheet.id).nudge = !!v; commit(); },
  dropFriend: async ({ id }) => {
    const { photo, name } = c.person(db, id);
    S.sheet = null; S.who = null;
    db.people = db.people.filter((p) => p.id !== id);
    db.meets = db.meets.map((m) => ({ ...m, who: m.who.filter((x) => x !== id) })).filter((m) => m.who.length);
    if (db.nudge?.who === id) db.nudge.off = true;
    await commit(`${name} removed`);
    if (photo) store.dropPhoto(photo).catch(() => {});
  },
  meetForm: ({ id }) => { const g = outingGoal(); show('meetForm', { who: id ? [id] : [], day: 'today', d: t, m: firstOf(t), f: { what: '', goal: !!g } }); },
  meetDay: ({ v }) => { Object.assign(S.sheet, { day: v, d: v === 'yesterday' ? c.addDays(t, -1) : t, m: firstOf(t) }); renderOver(); },
  calMonth: ({ d }) => { S.sheet.m = d; renderOver(); },
  calDay: ({ d }) => { S.sheet.d = d; renderOver(); },
  withThem: ({ id }) => { const w = S.sheet.who; S.sheet.who = w.includes(id) ? w.filter((x) => x !== id) : [...w, id]; renderOver(); },
  countGoal: () => { form().goal = !form().goal; renderOver(); },
  saveMeet: () => {
    const { who, d, f } = S.sheet, g = f.goal && outingGoal(), m = c.cleanMeet({ id: c.uid(), d, who, what: f.what }), names = c.nameList(who.map((id) => c.person(db, id).name));
    S.sheet = null; [S.who] = who;
    change(`Met ${names}`, () => {
      db.meets.push(m);
      for (const id of who) { const p = c.person(db, id); if (p.plan && p.plan <= c.addDays(d, 2)) p.plan = null; p.quiet = null; }
      if (g) { const x = goal(g.id); x.logs.push({ d, n: `Met ${names}`.slice(0, 500) }); x.logs.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)); if (x.target && x.logs.length >= x.target) x.done = t; }
    });
  },
  meetView: ({ id }) => show('meetView', { id }),
  dropMeet: ({ id }) => {
    const m = db.meets.find((x) => x.id === id), note = `Met ${c.metNames(db, m)}`;
    S.sheet = null;
    change('Meetup removed', () => {
      db.meets = db.meets.filter((x) => x.id !== id);
      for (const g of db.goals) { const i = g.logs.findIndex((l) => l.d === m.d && l.n === note); if (i >= 0) { g.logs.splice(i, 1); if (g.target && g.logs.length < g.target) g.done = null; } } // the goal log it made goes with it
    });
  },
  planMeet: ({ id }) => { const d = c.nextSaturday(t); show('planMeet', { id, d, m: firstOf(d) }); },
  savePlan: ({ id }) => { const { d } = S.sheet; S.sheet = null; change(`Planned for ${c.fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}`, () => { c.person(db, id).plan = d; }); },
  unplan: ({ id }) => { S.sheet = null; change('Plan cancelled', () => { c.person(db, id).plan = null; }); },
  notNow: ({ id }) => change(`Okay, I'll leave ${c.person(db, id).name} for a month`, () => { c.person(db, id).quiet = c.addDays(t, 30); db.nudge.off = true; }),
  // Blessings
  toBless: ({ id }) => { Object.assign(S, { tab: 'bless', bless: id, year: 0 }); render(); $('#scroll').scrollTop = 0; },
  openTree: () => { S.full = true; renderOver(); },
  closeTree: () => { S.full = false; big = null; move.resetView(); render(); },
  treeZoom: ({ v }) => big?.zoom(Number(v)),
  toggleMotion: async () => { db.settings.motion = db.settings.motion === false; await commit(); },
  year: ({ v }) => { S.year = S.year === Number(v) ? 0 : Number(v); S.bless = null; render(); },
  another: ({ id }) => { const pool = db.blessings.filter((b) => b.id !== id && (!S.year || b.y === S.year)); S.bless = pool[Math.floor(Math.random() * pool.length)].id; render(); },
  blessForm: ({ id }) => { const b = id && db.blessings.find((x) => x.id === id); show('blessForm', { id, f: b ? { ...b } : { text: '', y: c.yearOf(t) } }); },
  blessYear: ({ v }) => { form().y = Number(v); renderOver(); },
  sayBless: async () => {
    const sh = S.sheet, f = sh.f;
    if (sh.hearing) {
      sh.hearing = false;
      const said = await phone.hush().catch(() => '') || sh.said;
      if (S.sheet !== sh) return;
      if (said) f.text = [sh.before, c.tidy(said).replace(/[.]$/, '')].filter(Boolean).join(' ').slice(0, 300); else f.err = "Didn't catch anything. Try again, or type it.";
      renderOver(); return;
    }
    Object.assign(sh, { hearing: true, said: '', before: f.text.trim() }); f.err = '';
    renderOver();
    try {
      await phone.listen({ lang: db.settings.lang, level: () => {}, heard: (x) => { sh.said = x; if (S.sheet === sh && sh.hearing) { f.text = [sh.before, x].filter(Boolean).join(' ').slice(0, 300); $('.say textarea').value = f.text; } }, deaf: () => { if (S.sheet === sh && sh.hearing) on.sayBless(); } });
      if (S.sheet !== sh) phone.hush().catch(() => {});
    } catch (e) { sh.hearing = false; f.err = e.message; if (S.sheet === sh) renderOver(); }
  },
  saveBless: async () => {
    const sh = S.sheet, f = sh.f;
    if (sh.hearing) { await on.sayBless(); if (S.sheet !== sh) return; }
    const text = f.text.trim();
    if (!text) { f.err = 'Write or say something first'; renderOver(); return; }
    const id = sh.id ?? c.uid();
    S.sheet = null;
    if (S.tab === 'bless') { S.bless = id; if (S.year) S.year = f.y; }
    change(sh.id ? 'Changes saved' : `Added. That's ${db.blessings.length + 1} good things`.replace("That's 1 good things", "That's your first one"), () => {
      if (sh.id) Object.assign(db.blessings.find((b) => b.id === id), { text, y: f.y }); else db.blessings.push(c.cleanBless({ id, y: f.y, text, at: Date.now() }));
    }).then(() => { if (S.tab === 'bless') $('#scroll').scrollTop = 0; });
  },
  dropBless: ({ id }) => { S.sheet = null; change('Blessing removed', () => { db.blessings = db.blessings.filter((b) => b.id !== id); }); },
  toggleSuggest: () => { db.settings.suggest = !db.settings.suggest; commit(); },
  // Movies
  shelf: ({ v }) => { S.shelf = v; render(); },
  play: ({ id }) => play(id),
  dial: () => { if (!spun) turnDial(1); },
  recall: ({ id }) => { Object.assign(S, { tab: 'movies', movie: id, shelf: 'all' }); render(); $('#scroll').scrollTop = 0; $('#tube').classList.add('on'); },
  thatDay: () => { Object.assign(S, { day: playing().d, tab: 'line', view: 'line' }); render(); $('#scroll').scrollTop = 0; },
  addMovie: () => { show('find', { f: { title: '' } }); $('#filmq').focus(); },
  pickFilm: ({ i }) => { const s = S.sheet, film = i === undefined ? { title: s.f.title.trim(), year: null, poster: '' } : s.films[i]; asked += 1; show('movie', { day: 'today', d: t, m: firstOf(t), f: { ...film, r: 0, say: '', photo: null } }); },
  movieSheet: ({ id }) => { const m = db.movies.find((x) => x.id === id); show('movie', { id, day: !m.d ? 'never' : m.d === t ? 'today' : m.d === c.addDays(t, -1) ? 'yesterday' : 'pick', d: m.d ?? t, m: firstOf(m.d ?? t), f: { ...m } }); },
  movieDay: ({ v }) => { Object.assign(S.sheet, { day: v, d: v === 'yesterday' ? c.addDays(t, -1) : v === 'today' ? t : S.sheet.d }); renderOver(); },
  rateMovie: ({ v }) => { form().r = Number(v); renderOver(); },
  ownCover: () => $('#cover').click(),
  saveMovie: async () => {
    const s = S.sheet, { f } = s, old = f.id && db.movies.find((x) => x.id === f.id);
    if (!f.r || s.saving) return;
    s.saving = true;
    let { photo } = f, missed = false;
    if (f.poster) { // the picture is copied onto the phone, so the tape still has its label offline
      try { const blob = await store.shrink(f.blob ?? await phone.getPoster(f.poster)); photo = `m-${c.uid()}`; await store.putPhoto(photo, blob); } catch { missed = true; photo = f.photo; }
    }
    const next = c.cleanMovie({ ...f, id: old ? f.id : c.uid(), photo, d: s.day === 'never' ? null : s.d, at: old?.at ?? Date.now() });
    if (S.sheet === s) S.sheet = null;
    Object.assign(S, { tab: 'movies', movie: next.id, shelf: 'all' });
    await change(missed ? "Saved, but its poster didn't load. Try Edit this, Change picture" : old ? 'Saved' : next.d && next.d >= c.lineFrom(db) ? 'Added here and to that day' : 'Added', () => { if (old) Object.assign(db.movies.find((x) => x.id === f.id), next); else db.movies.push(next); });
    if (old?.photo && old.photo !== photo) store.dropPhoto(old.photo).catch(() => {});
    if (!old) { $('#scroll').scrollTop = 0; monitor.snow($('#snow')); }
  },
  dropMovie: async ({ id }) => { S.sheet = null; await change('Movie removed', () => { db.movies = db.movies.filter((m) => m.id !== id); }); },
  // Projects, opened from Settings
  toProjects: () => { S.sheet = null; S.tab = 'projects'; render(); $('#scroll').scrollTop = 0; readGithub(); },
  leaveProjects: () => on.tab({ v: 'line' }),
  filter: ({ v }) => { S.filter = v; render(); },
  openFile: ({ id }) => { S.file = id; S.filed = false; renderOver(); },
  closeFile: () => {
    const box = $('.casefile');
    S.file = null;
    if (!box || !move.moving()) { renderOver(); return; }
    box.classList.remove('opening'); box.classList.add('closing');
    setTimeout(renderOver, 260);
  },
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
swipe({ page: '#scroll', skip: 'input:focus, textarea:focus, canvas, .mon, .knob, .months-row, .years', parts: () => document.querySelectorAll('#scroll'), still: () => !move.moving() });
// The dial: turn it a notch either way, or tap it for the next tape.
let grip = null, spun = false;
document.addEventListener('pointerdown', (e) => { spun = false; grip = e.target.closest?.('#knob:not(:disabled)') ? e.clientX - e.clientY : null; });
document.addEventListener('pointermove', (e) => { if (grip === null) return; const d = e.clientX - e.clientY - grip; if (Math.abs(d) > 34) { grip = null; spun = true; turnDial(Math.sign(d)); } });
for (const end of ['pointerup', 'pointercancel']) document.addEventListener(end, () => { grip = null; });
document.addEventListener('input', (e) => {
  const { id, value } = e.target, f = e.target.dataset.f;
  if (f) { form()[f] = value; }
  if (id === 'filmq') findFilms(value);
  if (id === 'text') { S.j.text = value; keepDraft(); if (!S.j.check) $('[data-act=saveEntry]').disabled = !value.trim(); }
  if (id === 'q') { S.q = value; $('#found').innerHTML = foundHtml(); photos(); }
});
document.addEventListener('change', async (e) => {
  const { id, value, files } = e.target;
  if (id === 'time' && value) { db.settings.time = value; await commit(`Reminder set for ${value}`); }
  if (id === 'key') { phone.setAiKey(value); toast(value.trim() ? 'Gemini tidy is on' : 'Tidying stays on this phone'); }
  if (id === 'gallery' || id === 'camera') { const [file] = files; e.target.value = ''; pickPhoto(file); }
  if (id === 'face') { const [file] = files; e.target.value = ''; setFace(file); }
  if (id === 'cover') { const [file] = files; e.target.value = ''; if (file && S.sheet?.kind === 'movie') { Object.assign(form(), { blob: file, poster: URL.createObjectURL(file) }); renderOver(); } }
  if (id === 'place' || id === 'pname') {
    const p = c.person(db, S.sheet?.id), v = value.trim();
    if (!p || (id === 'pname' && !v)) return;
    p[id === 'place' ? 'place' : 'name'] = v; await commit();
  }
  if (id === 'restore') { const all = [...files]; e.target.value = ''; restore(all); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') back(); });
addEventListener('resize', () => { drawLine(); drawMap(); });

async function setFace(file) {
  const p = c.person(db, S.sheet?.id);
  if (!file || !p) return;
  try {
    const blob = await store.shrink(file, true), id = `p-${c.uid()}`, old = p.photo;
    await store.putPhoto(id, blob);
    p.photo = id;
    await commit(`${p.name}'s photo is in`);
    if (old) store.dropPhoto(old).catch(() => {});
  } catch { toast("That picture couldn't be opened. Try another one"); }
}
// Picks this week's suggestion, if someone is due. Saved quietly so it stays the same all day.
function refreshNudge() {
  const n = c.nextNudge(db, t);
  if (n !== db.nudge) { db.nudge = n; store.save(db).catch(() => {}); }
}

async function restore(files) {
  const file = files.find((f) => /json/i.test(f.type) || /\.json$/i.test(f.name));
  if (!file) { if (files.length) toast('Pick the .json file too'); return; }
  try {
    const next = c.merge(db, JSON.parse(await file.text()));
    let n = 0;
    const wanted = new Set(c.photoIds(next));
    for (const f of files) { const id = f.name.replace(/\.jpe?g$/i, ''); if (wanted.has(id)) { await store.putPhoto(id, f.slice(0, f.size, 'image/jpeg')); n += 1; } }
    db = next;
    S.sheet = null;
    refreshNudge();
    await commit(`Restored. ${Object.keys(db.entries).length} days, ${db.goals.length} goals${db.people.length ? `, ${db.people.length} friends` : ''}${db.blessings.length ? `, ${db.blessings.length} blessings` : ''}${n ? `, ${n} photos` : ''}`);
  } catch (e) { toast(e instanceof SyntaxError ? "That file isn't a LifeHub backup" : e.message); }
}

function back() {
  if (S.j?.check && S.j.step !== 'talk' && S.j.q) { on.checkBack(); return true; }
  if (S.j) { if (S.j.quit) on.keepWriting(); else on.closeJournal(); return true; }
  if (S.full) { on.closeTree(); return true; }
  if (S.sheet) { on.close(); return true; }
  if (S.file) { on.closeFile(); return true; }
  if (!S.locked && S.tab !== 'line') { on.tab({ v: 'line' }); return true; }
  return false;
}
let asking = false;
async function unlock() {
  if (asking || !S.locked) return;
  asking = true;
  $('.plate')?.classList.add('on');
  if ($('#padsay')) $('#padsay').textContent = 'Checking your thumbprint';
  try { await phone.unlock(); } catch {
    $('.plate')?.classList.remove('on');
    if ($('#padsay')) $('#padsay').textContent = 'Still locked. Touch to try again';
    return;
  } finally { asking = false; }
  const gate = $('.gate.locked');
  S.locked = false;
  left = 0; // typing the PIN hides the app, and that must not lock it again
  if (gate && !S.j && move.moving()) walkThrough(gate);
  render();
}
// Lets the pad be seen for a moment before Android's own fingerprint sheet slides over it.
const askSoon = () => setTimeout(() => { if (!S.j && !document.hidden) unlock(); }, 700);

// ---- Coming back to the app ----
let left = 0;
document.addEventListener('visibilitychange', () => {
  if (!db || broken) return;
  if (document.hidden) { left = Date.now(); return; }
  t = c.today();
  if (db.settings.lock && left && Date.now() - left > 60000 && !S.locked) { S.locked = true; S.sheet = null; S.full = false; S.file = null; if (S.j?.check) { if (S.j.step === 'talk') on.closeJournal(); S.j = null; } if (S.j?.edit) S.j = null; render(); askSoon(); return; }
  refreshNudge();
  S.day = null;
  if (!S.j && !S.sheet) render();
  phone.schedule(db).catch(() => {});
  if (S.tab === 'projects') readGithub();
});

try {
  db = await store.load();
  S.locked = db.settings.lock;
  const draft = readDraft();
  if (draft?.d < c.addDays(t, -1)) rescueDraft();
  refreshNudge();
  render();
  document.fonts?.ready.then(() => { drawLine(); drawMap(); });
  phone.onOpen((what) => { if (what === 'talk') openJournal(c.today()); });
  phone.native('App')?.addListener('backButton', () => { if (!back()) phone.native('App').minimizeApp(); });
  phone.setUpReminders(async (action, extra) => {
    if (action === 'later') { const when = await phone.snooze(); toast(`I'll ask again at ${when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`); setTimeout(() => phone.native('App').minimizeApp(), 900); } else if (extra.kind === 'night') openJournal(c.today());
  }).then(() => phone.schedule(db)).catch(() => {});
  phone.updateWidget(db);
  if ((await phone.launchedFor()) === 'talk') openJournal(t);
  else if (S.locked) askSoon();
} catch (e) {
  broken = true;
  $('#base').innerHTML = `<main class="gate"><h1>LifeHub couldn't open your data</h1><p>Nothing has been changed. Close the app and open it again. If this keeps happening, your last copy is in Documents/LifeHub.</p><p class="soft">${esc(e?.message)}</p></main>`;
}
