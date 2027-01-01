// All the rules: days, streaks, drifting, pruning, the timeline and tidying. No screen or phone code here.

export const LINE_START = '2027-01-01';

const utc = (d) => Date.parse(d + 'T00:00:00Z');
const DAY = 86400000;
export const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(utc(d)) && new Date(utc(d)).toISOString().slice(0, 10) === d;
export const addDays = (d, n) => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
const p2 = (n) => String(n).padStart(2, '0');
// The night ends at 4am, so an entry at 00:30 still belongs to the day that just finished.
export const today = (now = new Date()) => {
  const t = new Date(now.getTime() - 4 * 3600000);
  return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
};
export const fmt = (d, o) => new Date(utc(d)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
export const shortDay = (d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
export const yearOf = (d) => Number(d.slice(0, 4));
export const daysIn = (y) => daysBetween(`${y}-01-01`, `${y + 1}-01-01`);
export const dayNo = (d) => daysBetween(d.slice(0, 4) + '-01-01', d) + 1;
export const beforeLine = (d) => d < LINE_START;
export const dayLabel = (d) => beforeLine(d)
  ? `${daysBetween(d, LINE_START)} ${daysBetween(d, LINE_START) === 1 ? 'day' : 'days'} until day 1`
  : `Day ${dayNo(d)} of ${daysIn(yearOf(d))}`;

// Quests belong to a quarter. Before the line starts, that is the first one.
export const quarter = (d) => { const e = beforeLine(d) ? LINE_START : d; return `${e.slice(0, 4)}-Q${Math.ceil(Number(e.slice(5, 7)) / 3)}`; };
export const quarterEnd = (q) => { const y = Number(q.slice(0, 4)), n = Number(q.slice(6)); return addDays(n === 4 ? `${y + 1}-01-01` : `${y}-${p2(n * 3 + 1)}-01`, -1); };

// Nights in a row. A night that is still open doesn't break it; yesterday can be filled in one day late.
export function streak(entries, t) {
  let d = t, n = 0;
  if (!entries[d]) d = addDays(d, -1);
  const late = !entries[d] && !!entries[addDays(d, -1)];
  if (late) d = addDays(d, -1);
  while (entries[d]) { n += 1; d = addDays(d, -1); }
  return { n, late };
}
export const canWrite = (entries, d, t) => !entries[d] && (d === t || d === addDays(t, -1));

export function yearStats(entries, y, t) {
  const start = `${y}-01-01`, end = `${y}-12-31`;
  const first = Object.keys(entries).filter((d) => d >= start && d <= end).sort()[0];
  let written = 0, missed = 0;
  // Days before the very first entry aren't misses: the app wasn't there yet.
  for (let d = start; d <= end && d <= t; d = addDays(d, 1)) {
    if (entries[d]) written += 1;
    else if (first && d > first && d < addDays(t, -1)) missed += 1;
  }
  return { written, missed, left: t < start ? daysIn(y) : Math.max(0, daysBetween(t, end) + (entries[t] ? 0 : 1)), first };
}

// ---- Goals ----
// Every goal has a turn: a day, a week, a month, or none at all. It branches off when a whole turn goes by with nothing logged.
// Days are short turns, so a daily goal gets two missed days and branches off on the third.
export const EVERY = { day: 'Daily', week: 'Weekly', month: 'Monthly', none: 'Anytime' };
export const TIMES_MAX = { day: 1, week: 7, month: 31, none: 1 };
export const weekStart = (d) => addDays(d, -((new Date(utc(d)).getUTCDay() + 6) % 7));
export const monthStart = (d) => `${d.slice(0, 7)}-01`;
export const monthEnd = (d) => addDays(monthStart(addDays(monthStart(d), 32)), -1);
// Goals from before there were turns only had a number of quiet days (`rhythm`). Their own words say more than the number.
export function everyOf(g) {
  if (Object.hasOwn(EVERY, g.every ?? '')) return g.every;
  const words = `${g.title ?? ''} ${g.unit ?? ''}`, days = Number(g.rhythm) || 0, per = (w) => new RegExp(`\\b(?:a|per|every|each|once a)\\s+${w}\\b|/\\s*${w}\\b|\\b${w}ly\\b`, 'i').test(words);
  if (g.auto) return 'day';
  if (!days || /\bHCIA\b/i.test(words)) return 'none';
  if (per('day') || /\b(everyday|daily)\b/i.test(words)) return 'day';
  return per('month') ? 'month' : per('week') ? 'week' : days <= 3 ? 'day' : days <= 20 ? 'week' : 'month';
}
export function timesOf(g, every = everyOf(g)) {
  const said = g.times ?? (every === 'week' || every === 'month' ? `${g.title ?? ''}`.match(/\b(\d{1,2})\s*(?:x|times)\b/i)?.[1] : 1);
  return Math.min(TIMES_MAX[every], Math.max(1, Math.floor(Number(said)) || 1));
}
// Brings saved data from an older version up to date. Only adds what is missing.
export function upgrade(db) {
  for (const g of db.goals) { const every = everyOf(g); Object.assign(g, { times: timesOf(g, every), every, next: g.next ?? '' }); }
  db.movies ??= [];
  return db;
}
export const FOCUS_MAX = 3;
const lastLog = (g) => g.logs.reduce((m, l) => (l.d > m ? l.d : m), '');
// The Journal goal counts itself from the entries; every other goal counts its logs.
export const count = (g) => (g.auto ? g.n ?? 0 : g.logs.length);
export const isDone = (g) => !!g.done || (g.target > 0 && count(g) >= g.target);
export function countJournal(db) {
  const n = Object.keys(db.entries).filter((d) => d >= LINE_START).length;
  for (const g of db.goals) if (g.auto) g.n = n;
  return db;
}
export const AREAS = ['Career', 'Financial', 'Health', 'Personal', 'Relationship', 'Religion'];
// Every category in order, even empty ones, with its goals from most to least important.
export function byArea(goals) {
  const extra = [...new Set(goals.map((g) => g.area || 'Other'))].filter((a) => !AREAS.includes(a)).sort();
  return [...AREAS, ...extra].map((area) => ({ area, goals: goals.filter((g) => (g.area || 'Other') === area).sort((a, b) => (a.rank || 9) - (b.rank || 9)) }));
}
const max = (...a) => a.reduce((m, x) => (x && x > m ? x : m), '');

// Has a whole turn gone by? `since` is the last log, or the day the goal began if `moved` is false.
function turnMissed(every, since, moved, t) {
  if (every === 'day') return daysBetween(since, t) - (moved ? 1 : 0) >= 3;
  if (every === 'none') return false;
  const last = every === 'week' ? addDays(weekStart(t), -7) : monthStart(addDays(monthStart(t), -1));
  return moved ? since < last : since <= last;
}
// Drifting = a whole turn with nothing logged. The app decides this; only the user prunes.
export function drift(g, t) {
  if (g.pruned || g.auto || isDone(g)) return null;
  if (g.plan && g.plan >= t) return null;
  const log = lastLog(g), since = max(log, g.start, g.revived, LINE_START), moved = !!log && log === since;
  return turnMissed(g.every, since, moved, t) ? { quiet: daysBetween(since, t), since, moved: !!log } : null;
}
// Where a goal stands in its turn: how many are logged, how many days are left, and whether to ask about it today.
export function turnOf(g, t) {
  const from = g.every === 'week' ? weekStart(t) : g.every === 'month' ? monthStart(t) : t, end = g.every === 'week' ? addDays(from, 6) : g.every === 'month' ? monthEnd(t) : t;
  const n = g.logs.filter((l) => l.d >= from && l.d <= t).length, left = daysBetween(t, end), today = g.logs.some((l) => l.d === t), need = g.times - n;
  const open = !g.pruned && !g.auto && !isDone(g) && !drift(g, t) && !(g.start > t);
  const due = open && (g.every === 'day' || (g.every === 'week' && (today || (need > 0 && left <= need))) || (g.every === 'month' && (today || (need > 0 && left < 7))));
  return { n, left, today, due };
}
// The stretches a goal spent off the line, for drawing. `b` is the day it came back, or null if it's still out.
export function branches(g, t) {
  if (g.auto) return [];
  const first = max(g.start, LINE_START), days = [...new Set(g.logs.map((l) => l.d))].filter((d) => d > first && d <= t).sort(), out = [];
  let a = first, moved = g.logs.some((l) => l.d === first);
  for (const b of days) { if (turnMissed(g.every, a, moved, addDays(b, -1))) out.push({ a, b }); a = b; moved = true; }
  const now = drift(g, t);
  if (now) out.push({ a: now.since, b: null });
  return out;
}
export const nextSaturday = (t) => { const w = new Date(utc(t)).getUTCDay(); return addDays(t, (6 - w + 7) % 7 || 7); };

// ---- The monthly check-in: how close each part of life is to where I want it, 1 to 5. A skipped part has no score at all. ----
export const CHECK_WORDS = ['Nowhere near', 'A long way off', 'About halfway', 'Nearly there', 'Right where I want it'];
export const JOY_WORDS = ['Hardly any', 'Not much', 'Some', 'Quite a bit', 'Plenty'];
const ASK = {
  Career: ['How close is your career to where you want it?', 'Work, skills, what you are learning'],
  Financial: ['How close are your finances to where you want them?', 'Saving, spending, feeling in control. No amounts'],
  Health: ['How close is your health to where you want it?', 'Sleep, food, moving, how your body feels'],
  Personal: ['How close is your personal life to where you want it?', 'Hobbies, your own projects, time for yourself'],
  Relationship: ['How close are your relationships to where you want them?', 'Family, friends, the people you care about'],
  Religion: ['How close is your faith to where you want it?', 'However you practise it day to day'],
};
export const QUESTIONS = [...AREAS.map((area) => ({ area, q: ASK[area]?.[0] ?? `How close is ${area} to where you want it?`, hint: ASK[area]?.[1] ?? '' })),
  { area: 'Joy', q: 'How much joy is in your days right now?', hint: 'The extra one. It sits in the middle of the wheel' }];
export const monthOf = (d) => d.slice(0, 7);
export const monthName = (m, o = { month: 'long' }) => fmt(`${m}-01`, o);
export const checkMonths = (db) => Object.keys(db.checks).sort();
export const checkBefore = (db, m) => checkMonths(db).filter((x) => x < m).at(-1);
export const checkDue = (db, t) => Number(t.slice(8)) <= 7 && !db.checks[monthOf(t)];
// The lowest parts, ties included. None when everything scored is at the top.
export function lowest(check) {
  const scored = AREAS.filter((a) => check.s[a]), min = Math.min(...scored.map((a) => check.s[a]));
  return min < 5 ? scored.filter((a) => check.s[a] === min) : [];
}
// How far a part moved between two check-ins. 0 when either one skipped it.
export const moved = (check, last, area) => (check.s[area] && last?.s[area] ? check.s[area] - last.s[area] : 0);

// ---- People: who I met, how often, and when to suggest someone ----
const USUAL = 60; // days between meetups until there are enough of them to know better
export const person = (db, id) => db.people.find((p) => p.id === id);
export const nameList = (names) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
export const metNames = (db, m) => nameList(m.who.map((id) => person(db, id)?.name).filter(Boolean));
export function seen(db, id, t) {
  const days = [...new Set(db.meets.filter((m) => m.who.includes(id)).map((m) => m.d))].sort(), last = days.at(-1) ?? null;
  return { days, last, since: last ? Math.max(0, daysBetween(last, t)) : null, gap: days.length > 2 ? Math.max(7, Math.round(daysBetween(days[0], last) / (days.length - 1))) : null };
}
// Nearby friends who are past their usual gap, longest overdue first. Never met yet comes last.
export function overdue(db, t) {
  return db.people.filter((p) => !p.far && p.nudge && !p.plan && !(p.quiet && p.quiet > t)).map((p) => { const s = seen(db, p.id, t); return { p, by: s.last ? s.since / ((s.gap ?? USUAL) + 7) : 1 }; })
    .filter((x) => x.by >= 1).sort((a, b) => b.by - a.by).map((x) => x.p);
}
// One suggestion a week at most. It shows for three days, or until it's answered.
export function nextNudge(db, t) {
  const n = db.nudge, age = n ? daysBetween(n.d, t) : -1;
  if (n && age >= 0 && age < 7) return n;
  const p = overdue(db, t)[0];
  return p ? { who: p.id, d: t, off: false } : n;
}
export function nudged(db, t) {
  const n = db.nudge, p = n && person(db, n.who), age = n ? daysBetween(n.d, t) : -1;
  return p && !n.off && age >= 0 && age < 3 && !p.far && p.nudge && !p.plan && !((seen(db, p.id, t).last ?? '') >= n.d) ? p : null;
}
// Where everyone sits around me. Distance is time since we met; the angle is wherever there's room. Same data, same picture.
export function orbit(db, t, W = 372, H = 440) {
  const rx = Math.min(W / 2 - 34, H / 2 - 42), ry = rx, out = []; // a true circle, so it can turn without anyone bumping into each other
  const all = db.people.filter((p) => !p.far).map((p) => ({ p, ...seen(db, p.id, t) })).sort((a, b) => (a.since ?? 1e6) - (b.since ?? 1e6) || (a.p.name < b.p.name ? -1 : 1));
  for (const q of all) {
    const want = q.last ? Math.min(0.88, 0.36 + 0.15 * (q.since / 30)) : 1;
    let best = null;
    for (const k of [want, want + 0.05, want - 0.05, want + 0.1, want + 0.15, want + 0.2, want - 0.1]) {
      if (k > 1 || k < 0.36) continue;
      for (let a = 0; a < 72; a += 1) {
        const at = ((a * 5 + 200) % 360) * Math.PI / 180, x = W / 2 + rx * k * Math.cos(at), y = H / 2 + ry * k * Math.sin(at);
        let room = 9, pull = 0;
        for (const o of out) { room = Math.min(room, Math.hypot(o.x - x, o.y - y) / 70); if (q.last && o.last === q.last) pull = Math.max(pull, 1 - Math.hypot(o.x - x, o.y - y) / 400); }
        room = Math.min(room, Math.hypot(W / 2 - x, H / 2 - y) / 56);
        const fit = Math.min(room, 1) * 10 + pull * 2 + Math.min(room, 2) * 0.5;
        if (!best || fit > best.fit + 1e-9) best = { x, y, at, fit, room };
      }
      if (best.room >= 1) break;
    }
    out.push({ ...q, x: best.x, y: best.y, at: best.at });
  }
  return out;
}

// ---- Blessings ----
export const blessYears = (db) => [...new Set(db.blessings.map((b) => b.y))].sort((a, b) => a - b);
// One good thing comes back each Sunday.
export const blessDue = (t) => new Date(utc(t)).getUTCDay() === 0;
export const blessOf = (db, t) => (db.blessings.length ? db.blessings[(Math.imul(daysBetween('2020-01-01', t), 2654435761) >>> 0) % db.blessings.length] : null);
const GLAD = /\b(happy|grateful|thankful|blessed|alhamdulillah|syukur|laughed|laughing|proud|finally|first time|loved?|amazing|best|won|passed|fun|enjoyed|gembira|seronok|bangga|menang|lulus|best gila)\b/gi;
export function gladLine(text) {
  const all = (text.match(/[^.!?\n]+[.!?]?/g) ?? []).map((x) => x.trim()).filter((x) => x.length > 11 && x.length < 160).map((x) => ({ x, n: x.match(GLAD)?.length ?? 0 }));
  return all.sort((a, b) => b.n - a.n)[0]?.n ? all[0].x.replace(/[.]$/, '') : '';
}
// ---- The timeline: one day at a time ----
// The line begins on 1 January, or earlier if there are warm-up entries before it.
export const lineFrom = (db) => Object.keys(db.entries).reduce((m, d) => (d < m ? d : m), LINE_START);
// What today asks for, most pressing first.
export function todayCards(db, t) {
  const y = addDays(t, -1), ask = nudged(db, t), bless = blessDue(t) ? blessOf(db, t) : null;
  return [
    ...(checkDue(db, t) ? [{ kind: 'check' }] : []),
    ...db.goals.map((g) => ({ kind: 'due', g, s: turnOf(g, t) })).filter((x) => x.s.due),
    ...(ask ? [{ kind: 'nudge', p: ask }] : []),
    ...db.people.filter((p) => p.plan && p.plan >= addDays(t, -2)).sort((a, b) => (a.plan < b.plan ? -1 : 1)).map((p) => ({ kind: 'meetplan', p })),
    ...db.goals.filter((g) => !g.pruned && !isDone(g) && g.plan && g.plan >= t).sort((a, b) => (a.plan < b.plan ? -1 : 1)).map((g) => ({ kind: 'plan', g })),
    ...(canWrite(db.entries, y, t) && Object.keys(db.entries).length ? [{ kind: 'late', d: y }] : []), // only once the journal is in use
    ...(bless ? [{ kind: 'bless', b: bless }] : []),
  ];
}
// What happened on a day, apart from its entry.
export function dayOf(db, d) {
  const meets = db.meets.filter((m) => m.d === d), met = new Set(meets.map((m) => `Met ${metNames(db, m)}`));
  const logs = db.goals.flatMap((g) => g.logs.filter((l) => l.d === d && !met.has(l.n)).map((l) => ({ g, note: l.n })));
  return {
    meets, movies: db.movies.filter((m) => m.d === d), plain: [...new Map(logs.filter((l) => !l.note).map((l) => [l.g.id, l.g])).values()], noted: logs.filter((l) => l.note),
    done: db.goals.filter((g) => g.done === d), pruned: db.goals.filter((g) => g.pruned?.d === d),
  };
}

// ---- Reading: breaks long text into short paragraphs. Words are never added, dropped or moved. ----
const SHIFT = /^(after|then|later|tonight|at night|in the (morning|afternoon|evening)|this (morning|afternoon|evening)|by the time|on the way|but |anyway|when i got|next|tomorrow|one thing|for (health|work|career)|work |health|career|money|family|faith|overall|lepas|malam|petang|pagi|esok)\b/i;
export function paragraphs(text) {
  return text.split(/\n\s*\n|\n/).flatMap((part) => {
    const out = [];
    let cur = [];
    for (const s of part.match(/[^.!?…]*(?:[.!?…]+["'”’)]*(?=\s|$)|[.!?…]+|$)/g).reduce((list, x) => { // a dot inside a word or number doesn't end the sentence
      const open = list.length && !/[.!?…]["'”’)]*$/.test(list.at(-1).trimEnd()) || (list.length && x && !/^\s/.test(x));
      if (open) list[list.length - 1] += x; else list.push(x);
      return list;
    }, []).map((x) => x.trim()).filter(Boolean)) {
      if (cur.length >= 3 || (cur.length >= 2 && SHIFT.test(s))) { out.push(cur); cur = []; }
      cur.push(s);
    }
    if (cur.length === 1 && out.length && out.at(-1).length < 3) out.at(-1).push(cur[0]); else if (cur.length) out.push(cur);
    return out.map((p) => p.join(' '));
  });
}

// ---- Movies ----
export const moviesBy = (db, how, y) => db.movies.filter((m) => (how === 'best' ? m.r >= 4 : how === 'year' ? (m.d ?? '').startsWith(`${y}`) : true))
  .sort((a, b) => (how === 'best' ? b.r - a.r : 0) || ((a.d ?? '') < (b.d ?? '') ? 1 : (a.d ?? '') > (b.d ?? '') ? -1 : b.at - a.at));

// One event per project per day, so ten builds in an evening stay one dot on the line.
export function addReleases(events, id, name, releases) {
  for (const r of [...releases].sort((a, b) => (a.at < b.at ? -1 : 1))) {
    const d = today(new Date(r.at));
    if (isDay(d)) events[`${id}|${d}`] = { d, name, v: r.v };
  }
  return events;
}

export const PROMPTS = [
  'What stuck with you today?', 'What made today different?', 'What did you get done today?', 'Who did you talk to today?',
  'What do you want to remember?', 'What was hard today?', 'What made you laugh today?',
];
export const promptFor = (d) => PROMPTS[((daysBetween(LINE_START, d) % 7) + 7) % 7];

export function search(entries, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return Object.entries(entries).filter(([, e]) => words.every((w) => e.text.toLowerCase().includes(w))).sort((a, b) => (a[0] < b[0] ? 1 : -1));
}

// On-phone tidy: drops um/uh and doubled words, fixes capitals and full stops. Never adds or reorders words.
const FILLER = /(^|[\s,])(?:um+|uh+|uhm+|erm+|hmm+)(?=[\s,.!?]|$),?/gi;
export function tidy(raw) {
  let s = raw.replace(/\s+/g, ' ').trim();
  s = s.replace(FILLER, '$1').replace(FILLER, '$1').replace(/ {2,}/g, ' ').trim();
  s = s.replace(/\b(i|the|a|and|to|then|but|so|it|we|was|my|in)(?: \1\b)+/gi, '$1');
  s = s.replace(/^(?:okay|ok|so|alright)(?:,? (?:okay|ok|so|yeah))*,? (?=\S)/i, '');
  s = s.replace(/\bi\b(?=['’\s,.!?]|$)/g, 'I');
  s = s.replace(/\s+([,.!?])/g, '$1').replace(/,{2,}/g, ',').replace(/^[,\s]+/, '').replace(/ {2,}/g, ' ').trim();
  s = s.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
  if (s && !/[.!?…]$/.test(s)) s += '.';
  return s;
}

// ---- Files coming in (backup or starter). Anything malformed is dropped, never trusted. ----
const str = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
const day = (v) => (typeof v === 'string' && isDay(v) ? v : null);
const int = (v, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.floor(v))) : 0);
const list = (v) => (Array.isArray(v) ? v : []);
const safeId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function cleanGoal(g) {
  return {
    id: safeId(g.id) || uid(), title: str(g.title, 120), unit: str(g.unit, 30), area: str(g.area, 30), rank: int(g.rank, 4), auto: g.auto === true, target: int(g.target, 9999), every: everyOf(g), times: timesOf(g), next: str(g.next, 120),
    quest: /^\d{4}-Q[1-4]$/.test(g.quest) ? g.quest : null, start: day(g.start) || LINE_START, revived: day(g.revived), plan: day(g.plan), done: day(g.done),
    pruned: g.pruned && day(g.pruned.d) ? { d: g.pruned.d, why: str(g.pruned.why, 500) } : null,
    logs: list(g.logs).filter((l) => l && day(l.d)).map((l) => ({ d: l.d, n: str(l.n, 500) })).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)),
  };
}
export function cleanCheck(k) {
  const score = (v) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : 0);
  const s = Object.fromEntries(AREAS.map((a) => [a, score(k?.s?.[a])]).filter(([, n]) => n)), joy = score(k?.joy);
  return joy || Object.keys(s).length ? { d: day(k.d) || '', s, joy, note: str(k.note, 5000), at: Number.isFinite(k.at) ? k.at : 0 } : null;
}
export function cleanPerson(p) {
  return { id: safeId(p.id) || uid(), name: str(p.name, 40).trim(), photo: safeId(p.photo), far: p.far === true, place: str(p.place, 40).trim(), nudge: p.nudge !== false, quiet: day(p.quiet), plan: day(p.plan) };
}
export const cleanMeet = (m) => ({ id: safeId(m.id) || uid(), d: day(m.d), who: [...new Set(list(m.who).filter((x) => safeId(x)))], what: str(m.what, 200).trim() });
export const cleanBless = (b) => ({ id: safeId(b.id) || uid(), y: Number.isInteger(b.y) && b.y > 1900 && b.y < 2200 ? b.y : 0, text: str(b.text, 300).trim(), at: Number.isFinite(b.at) ? b.at : 0 });
export function cleanMovie(m) {
  return { id: safeId(m.id) || uid(), title: str(m.title, 120).trim(), year: Number.isInteger(m.year) && m.year > 1870 && m.year < 2200 ? m.year : null, d: day(m.d), r: Math.min(5, Math.max(1, int(m.r, 5))), say: str(m.say, 300).trim(), photo: safeId(m.photo), at: Number.isFinite(m.at) ? m.at : 0 };
}
export function cleanProject(p) {
  return {
    id: safeId(p.id) || uid(), name: str(p.name, 60), repo: /^[\w.-]{1,100}$/.test(p.repo) ? p.repo : '',
    status: ['Live', 'Building', 'Paused'].includes(p.status) ? p.status : 'Building', v: str(p.v, 30), next: str(p.next, 300), updated: str(p.updated, 30),
    log: list(p.log).filter(Boolean).slice(0, 8).map((l) => ({ d: day(l.d) || '', t: str(l.t, 200) })),
  };
}

export const EMPTY = () => ({
  v: 1, install: uid(), welcomed: false, entries: {}, goals: [], events: {}, checks: {}, people: [], meets: [], blessings: [], movies: [], nudge: null,
  projects: [['TrenOk', 'LRT-Kelana-Jaya-Alert', 'Live'], ['FinanceHub', 'Finance-Hub', 'Live'], ['Notes', 'Notes', 'Live'], ['FitnessHub', 'FitnessHub', 'Live'], ['Guitar coach', 'guitar', 'Building'], ['LifeHub', 'LifeHub', 'Building']]
    .map(([name, repo, status]) => cleanProject({ id: repo, name, repo, status })),
  settings: { remind: true, time: '22:30', lock: false, lang: 'en-US', suggest: false, motion: true },
});

// Joins a file into what's already here. Nothing already on the phone is lost: the newer copy of a day wins.
export function merge(db, file) {
  if (!file || file.app !== 'LifeHub' || typeof file.entries !== 'object') throw new Error("That isn't a LifeHub file");
  const out = structuredClone(db);
  for (const [d, e] of Object.entries(file.entries ?? {})) {
    if (!isDay(d) || !e || typeof e.text !== 'string') continue;
    const at = Number.isFinite(e.at) ? e.at : 0;
    if (!out.entries[d] || at > out.entries[d].at) out.entries[d] = { text: str(e.text, 50000), raw: str(e.raw, 50000), photo: safeId(e.photo), at };
  }
  // A starter file can swap out goals from an earlier one, but only those that were never used.
  const old = list(file.replaces);
  out.goals = out.goals.filter((g) => !old.includes(g.id) || g.logs.length || g.done || g.pruned || g.plan);
  for (const raw of list(file.goals)) {
    if (!raw || !str(raw.title)) continue;
    const g = cleanGoal(raw), i = out.goals.findIndex((x) => x.id === g.id);
    if (i < 0) out.goals.push(g);
    else {
      const seen = new Set(out.goals[i].logs.map((l) => l.d + l.n));
      const logs = [...out.goals[i].logs, ...g.logs.filter((l) => !seen.has(l.d + l.n))].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
      out.goals[i] = { ...out.goals[i], logs, area: out.goals[i].area || g.area, rank: out.goals[i].rank || g.rank };
    }
  }
  for (const raw of list(file.projects)) {
    if (!raw || !str(raw.name)) continue;
    const p = cleanProject(raw), i = out.projects.findIndex((x) => x.id === p.id);
    if (i < 0) out.projects.push(p); else if (!out.projects[i].next) out.projects[i] = p;
  }
  for (const ev of Object.entries(file.events ?? {})) if (ev[1] && day(ev[1].d)) out.events[str(ev[0], 80)] ??= { d: ev[1].d, name: str(ev[1].name, 60), v: str(ev[1].v, 30) };
  for (const [m, raw] of Object.entries(file.checks ?? {})) {
    const k = isDay(`${m}-01`) && cleanCheck(raw);
    if (k && (!out.checks[m] || k.at > out.checks[m].at)) out.checks[m] = k;
  }
  // A friend already here under the same name stays as they are, and meetups in the file join them.
  const same = new Map();
  for (const raw of list(file.people)) {
    const p = raw && cleanPerson(raw);
    if (!p?.name) continue;
    const old = out.people.find((x) => x.id === p.id) ?? out.people.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
    if (raw.id) same.set(raw.id, old?.id ?? p.id);
    if (!old) out.people.push(p); else old.photo ??= p.photo;
  }
  for (const raw of list(file.meets)) {
    const m = raw && cleanMeet(raw);
    if (!m?.d) continue;
    m.who = [...new Set(m.who.map((id) => same.get(id) ?? id))].filter((id) => person(out, id));
    if (m.who.length && !out.meets.some((x) => x.id === m.id || (x.d === m.d && [...x.who].sort().join() === [...m.who].sort().join()))) out.meets.push(m);
  }
  for (const raw of list(file.blessings)) {
    const b = raw && cleanBless(raw);
    if (b?.text && b.y && !out.blessings.some((x) => x.id === b.id || (x.y === b.y && x.text === b.text))) out.blessings.push(b);
  }
  for (const raw of list(file.movies)) {
    const m = raw && cleanMovie(raw);
    if (m?.title && !out.movies.some((x) => x.id === m.id || (x.d === m.d && x.title.toLowerCase() === m.title.toLowerCase()))) out.movies.push(m);
  }
  out.welcomed = true;
  return countJournal(out);
}
export const photoIds = (db) => [...Object.values(db.entries), ...db.people, ...db.movies].map((x) => x.photo).filter(Boolean);
export const exportFile = (db) => JSON.stringify({ app: 'LifeHub', savedAt: new Date().toISOString(), ...db });
