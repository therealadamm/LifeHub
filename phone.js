// Everything outside the page: voice, lock, widget, reminders, GitHub and the optional AI tidy.
import { addDays, dayLabel, today, isDone } from './core.js';

export const isNative = () => !!window.Capacitor?.isNativePlatform?.();
export const native = (name) => window.Capacitor?.Plugins?.[name];
const life = () => native('Life');

// ---- Voice. Same shape on the phone and in a desktop browser. ----
let web;
export async function listen({ lang, heard, level, deaf }) {
  if (isNative()) {
    voiceOff.forEach((h) => h.remove?.());
    voiceOff = await Promise.all([
      life().addListener('heard', (e) => heard(e.text)), life().addListener('level', (e) => level(e.v)), life().addListener('deaf', deaf),
    ]);
    return life().listen({ lang });
  }
  const Ear = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Ear) throw new Error("This browser can't listen. Type it instead.");
  let kept = '', now = '';
  web = { on: true, text: () => `${kept} ${web.done ?? ''} ${now}`.replace(/\s+/g, ' ').trim(), rec: new Ear() };
  Object.assign(web.rec, {
    lang, continuous: true, interimResults: true,
    onresult: (e) => { let done = ''; now = ''; for (const r of e.results) (r.isFinal ? (done += r[0].transcript + ' ') : (now += r[0].transcript)); web.done = done; heard((kept + ' ' + done + now).trim()); },
    onerror: (e) => { if (e.error === 'not-allowed' || e.error === 'network') { web.on = false; deaf({ network: e.error === 'network' }); } },
    onend: () => { kept = (kept + ' ' + (web.done ?? '')).trim(); web.done = ''; if (web.on) web.rec.start(); },
  });
  web.rec.start();
}
let voiceOff = [];
export async function hush() {
  if (isNative()) return (await life().done()).text;
  if (!web) return '';
  web.on = false;
  web.rec.stop();
  await new Promise((r) => setTimeout(r, 400));
  return web.text();
}

// ---- Lock and widget ----
export const canLock = async () => isNative() && (await life().canLock()).ok;
export const unlock = () => (isNative() ? life().unlock() : Promise.resolve());
export const launchedFor = async () => (isNative() ? (await life().launch()).open : '');
export const onOpen = (fn) => isNative() && life().addListener('open', (e) => fn(e.open));
export const updateWidget = (db) => isNative() && life().widget({ written: Object.keys(db.entries).sort().slice(-400).join(',') });

// ---- Reminders: one for each of the next 60 nights, skipping nights that are already written. ----
const at = (d, time) => {
  const [h, m] = time.split(':').map(Number);
  const [y, mo, day] = (h < 4 ? addDays(d, 1) : d).split('-').map(Number); // 1am still belongs to the night before
  return new Date(y, mo - 1, day, h, m);
};
const TALK = 'nightly';
export async function setUpReminders(act) {
  if (!isNative()) return;
  const n = native('LocalNotifications');
  await n.addListener('localNotificationActionPerformed', (e) => act(e.actionId, e.notification?.extra ?? {}));
  await n.createChannel({ id: TALK, name: 'Nightly journal', importance: 4 });
  await n.createChannel({ id: 'plans', name: 'Planned goals', importance: 3 });
  await n.registerActionTypes({ types: [{ id: TALK, actions: [{ id: 'talk', title: 'Talk now' }, { id: 'later', title: 'In 30 minutes' }] }] });
}
const nightly = (id, d, when) => ({
  id, title: 'How was today?', body: `${dayLabel(d)}. One minute of talking is enough`, channelId: TALK, actionTypeId: TALK,
  smallIcon: 'ic_stat_line', iconColor: '#F59A2E', schedule: { at: when, allowWhileIdle: true }, extra: { kind: 'night', d },
});
export async function askToNotify() {
  if (!isNative()) return true;
  return (await native('LocalNotifications').requestPermissions()).display === 'granted';
}
let queue = Promise.resolve();
export const schedule = (db) => (queue = queue.catch(() => {}).then(() => reschedule(db)));
async function reschedule(db) {
  if (!isNative()) return;
  const n = native('LocalNotifications');
  // A "30 minutes" reminder survives, unless tonight got written in the meantime.
  const old = (await n.getPending()).notifications.filter(({ id }) => id !== 99 || db.entries[today()]);
  if (old.length) await n.cancel({ notifications: old.map(({ id }) => ({ id })) });
  if ((await n.checkPermissions()).display !== 'granted') return;
  const t = today(), out = [];
  if (db.settings.remind) for (let i = 0; i < 60; i += 1) {
    const d = addDays(t, i), when = at(d, db.settings.time);
    if (!db.entries[d] && when > new Date()) out.push(nightly(i + 1, d, when));
  }
  db.goals.filter((g) => g.plan && !g.pruned && !isDone(g)).forEach((g, i) => {
    const when = at(g.plan, '09:00');
    if (when > new Date()) out.push({ id: 100 + i, title: g.title, body: 'You planned this for today', channelId: 'plans', smallIcon: 'ic_stat_line', iconColor: '#F59A2E', schedule: { at: when, allowWhileIdle: true }, extra: { kind: 'plan' } });
  });
  if (out.length) await n.schedule({ notifications: out });
}
export async function snooze() {
  const when = new Date(Date.now() + 30 * 60000);
  await native('LocalNotifications').schedule({ notifications: [nightly(99, today(), when)] });
  return when;
}

// ---- GitHub: public repos only, no login. 60 requests an hour is GitHub's limit without one. ----
const OWNER = 'therealadamm';
async function gh(path) {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${path}`, { headers: { Accept: 'application/vnd.github+json' } });
  if (r.status === 404) throw new Error("Can't see this repo. It may be private or renamed");
  if (r.status === 403 || r.status === 429) throw new Error('GitHub is busy. Try again in an hour');
  if (!r.ok) throw new Error('GitHub had a problem');
  return r.json();
}
export async function readRepo(repo) {
  const [releases, commits] = await Promise.all([gh(`${repo}/releases?per_page=20`), gh(`${repo}/commits?per_page=30`)]);
  const mine = commits.filter((c) => c.author?.type !== 'Bot' && !/bot|actions/i.test(c.commit.author?.name ?? '') && !/^Merge /.test(c.commit.message));
  const out = releases.filter((r) => !r.draft && r.published_at).map((r) => ({ at: r.published_at, v: r.tag_name.replace(/^v/i, '') }));
  return {
    releases: out, v: out[0]?.v ?? '',
    updated: [mine[0]?.commit.author.date, out[0]?.at].filter(Boolean).sort().at(-1) ?? '',
    log: mine.slice(0, 6).map((c) => ({ d: today(new Date(c.commit.author.date)), t: c.commit.message.split('\n')[0].slice(0, 200) })),
  };
}

// ---- Posters: Wikipedia's film articles, no login. Only the title typed in the search box is sent. ----
export async function findFilms(q) {
  const ask = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', generator: 'search', gsrsearch: `${q} film`, gsrlimit: '12', prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '500', pilimit: '12', pilicense: 'any' });
  const r = await fetch(`https://en.wikipedia.org/w/api.php?${ask}`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('Wikipedia had a problem');
  return pickFilms((await r.json()).query?.pages ?? [], q);
}
// Keeps the films. Smaller films often have no short description, so a page named like the search counts too.
export function pickFilms(pages, q) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [], named = (p) => words.every((w) => p.title.toLowerCase().includes(w));
  const film = (p) => /\b(film|movie|anime|series|documentary)\b/i.test(`${p.description ?? ''} ${p.title.match(/\(.*\)/)?.[0] ?? ''}`);
  const not = (p) => /^list of|\b(film series|franchise|actor|actress|director|soundtrack|album|song|character|festival|awards?|disambiguation)\b/i.test(`${p.title} ${p.description ?? ''}`);
  return pages.filter((p) => !not(p) && (film(p) || (!p.description && named(p)))).sort((a, b) => named(b) - named(a) || a.index - b.index)
    .map((p) => ({ title: p.title.replace(/ \((?:[^)]*\b)?(?:film|movie)\)$/i, ''), year: Number(`${p.title.match(/\(.*\)/)?.[0] ?? ''} ${p.description ?? ''}`.match(/\b(18|19|20)\d\d\b/)?.[0]) || null, poster: p.thumbnail?.source ?? '' })).slice(0, 6);
}
export async function getPoster(url) {
  if (!url.startsWith('https://upload.wikimedia.org/')) throw new Error('Not a poster');
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('No poster');
  return r.blob();
}

// ---- Optional AI tidy with the user's own free Gemini key. The key stays on this phone and out of backups. ----
export const aiKey = () => localStorage.getItem('lh.gemini') ?? '';
export const setAiKey = (k) => (k.trim() ? localStorage.setItem('lh.gemini', k.trim()) : localStorage.removeItem('lh.gemini'));
const RULES = `You tidy up a spoken journal entry.
- remove filler words, false starts and repeats, and fix punctuation, spelling and misheard words
- keep the speaker's own words, slang, language (English, Malay or a mix) and order
- keep every fact, name, number and feeling
- never add anything: no advice, no opinions, no nicer wording, no headings
Reply with the tidied entry only.`;
export async function aiTidy(text) {
  for (const model of ['gemini-flash-latest', 'gemini-flash-lite-latest']) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': aiKey() },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: RULES }] }, contents: [{ role: 'user', parts: [{ text }] }] }),
    });
    if (!r.ok) continue;
    const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
    const out = parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
    if (out) return out;
  }
  throw new Error('Gemini did not answer');
}
