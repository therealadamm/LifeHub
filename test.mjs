import assert from 'node:assert/strict';
import * as c from './core.js';

process.env.TZ = 'Asia/Kuala_Lumpur'; // the build server runs on UTC

const entries = (...days) => Object.fromEntries(days.map((d) => [d, { text: 'x', at: 1 }]));
const goal = (o) => c.cleanGoal({ id: 'g', title: 'Swim', rhythm: 14, start: '2027-01-01', ...o });

// Days
assert.equal(c.today(new Date(2027, 2, 19, 0, 30)), '2027-03-18', 'after midnight still counts as tonight');
assert.equal(c.today(new Date(2027, 2, 19, 4, 0)), '2027-03-19');
assert.equal(c.dayLabel('2027-03-18'), 'Day 77 of 365');
assert.equal(c.dayLabel('2026-12-31'), '1 day until day 1');
assert.equal(c.dayLabel('2028-12-31'), 'Day 366 of 366');
assert.equal(c.quarter('2026-12-26'), '2027-Q1');
assert.equal(c.quarterEnd('2027-Q1'), '2027-03-31');
assert.equal(c.quarterEnd('2027-Q4'), '2027-12-31');
assert.equal(c.isDay('2027-02-30'), false);

// Yesterday stays open even when today's is the only entry, but not on an empty line
{ const d = { ...c.EMPTY(), entries: entries('2027-03-18') }; const kinds = () => c.timeline(d, '2027-03-18').map((r) => r.kind);
  assert.ok(kinds().includes('late')); d.entries = {}; assert.ok(!kinds().includes('late')); }

// Streak: tonight still open, one day late allowed, two days late not
assert.deepEqual(c.streak(entries('2027-03-16', '2027-03-17'), '2027-03-18'), { n: 2, late: false });
assert.deepEqual(c.streak(entries('2027-03-16', '2027-03-17', '2027-03-18'), '2027-03-18'), { n: 3, late: false });
assert.deepEqual(c.streak(entries('2027-03-15', '2027-03-16'), '2027-03-18'), { n: 2, late: true });
assert.deepEqual(c.streak(entries('2027-03-15'), '2027-03-18'), { n: 0, late: false });
assert.deepEqual(c.streak({}, '2027-03-18'), { n: 0, late: false });

// Year counts
const y = c.yearStats(entries('2027-01-01', '2027-01-02', '2027-01-04'), 2027, '2027-01-05');
assert.deepEqual([y.written, y.missed, y.left], [3, 1, 361]);
assert.equal(c.yearStats({}, 2027, '2026-12-26').left, 365);
assert.equal(c.yearStats(entries('2027-12-31'), 2027, '2027-12-31').left, 0);

// Drifting
assert.equal(c.drift(goal({ logs: [{ d: '2027-03-05' }] }), '2027-03-18'), null, '13 quiet days is fine for a weekly goal');
assert.equal(c.drift(goal({ logs: [{ d: '2027-03-04' }] }), '2027-03-18').quiet, 14);
assert.equal(c.drift(goal({ logs: [] }), '2026-12-30'), null, 'nothing drifts before the line starts');
assert.equal(c.drift(goal({ logs: [] }), '2027-01-15').moved, false);
assert.equal(c.drift(goal({ rhythm: 0 }), '2027-12-30'), null, 'any time never drifts');
assert.equal(c.drift(goal({ pruned: { d: '2027-02-01', why: '' } }), '2027-12-30'), null);
assert.equal(c.drift(goal({ target: 1, logs: [{ d: '2027-01-01' }] }), '2027-12-30'), null, 'finished goals never drift');
assert.equal(c.drift(goal({ plan: '2027-03-20' }), '2027-03-20'), null);
assert.ok(c.drift(goal({ plan: '2027-03-20' }), '2027-03-21'), 'a missed plan drifts again');
assert.equal(c.drift(goal({ revived: '2027-03-10' }), '2027-03-18'), null, 'bringing a goal back restarts the clock');
assert.equal(c.nextSaturday('2027-03-18'), '2027-03-20');
assert.equal(c.nextSaturday('2027-03-20'), '2027-03-27');

// Timeline
const db = c.EMPTY();
db.entries = entries('2027-03-16', '2027-03-18');
db.goals = [goal({ logs: [{ d: '2027-02-25' }] })];
c.addReleases(db.events, 'n', 'Notes', [{ at: '2027-03-16T05:00:00Z', v: '1.2' }, { at: '2027-03-16T03:00:00Z', v: '1.1' }]);
assert.deepEqual(c.timeline(db, '2027-03-18').map((r) => r.kind), ['today', 'drift', 'late', 'release', 'entry', 'log', 'start']);
assert.equal(Object.values(db.events)[0].v, '1.2');

// Categories, priorities and the goal that counts itself
const sheet = c.merge(c.EMPTY(), { app: 'LifeHub', entries: { '2026-12-30': { text: 'warm-up' }, '2027-01-01': { text: 'a' }, '2027-01-02': { text: 'b' } }, goals: [
  { id: 'a', title: 'Third', area: 'Career', rank: 3 }, { id: 'b', title: 'First', area: 'Career', rank: 1 }, { id: 'j', title: 'Journal', area: 'Personal', auto: true, target: 365 }, { id: 'o', title: 'Loose' }] });
const areas = c.byArea(sheet.goals);
assert.deepEqual(areas.map((x) => x.area), [...c.AREAS, 'Other']);
assert.deepEqual(areas[0].goals.map((g) => g.title), ['First', 'Third']);
assert.equal(c.count(sheet.goals.find((g) => g.id === 'j')), 2, 'warm-up nights do not count towards 365');
const v2 = { app: 'LifeHub', entries: {}, replaces: ['a', 'b'], goals: [{ id: 'a', title: 'New name', area: 'Health', rank: 2 }] };
const used = structuredClone(sheet); used.goals.find((g) => g.id === 'a').logs.push({ d: '2027-01-03', n: '' });
assert.deepEqual(c.merge(sheet, v2).goals.map((g) => g.title).sort(), ['Journal', 'Loose', 'New name']);
assert.equal(c.merge(used, v2).goals.find((g) => g.id === 'a').title, 'Third', 'a goal with history is never swapped out');

// Tidy keeps the words, drops the noise
assert.equal(c.tidy("okay so um today was long lah, i read chapter nine and and uh it clicked. i'm happy"), "Today was long lah, I read chapter nine and it clicked. I'm happy.");
assert.equal(c.tidy('um'), '');
assert.equal(c.tidy('Hari ini best sangat!'), 'Hari ini best sangat!');
assert.equal(c.tidy('that that was very very good'), 'That that was very very good.');

// Backup round trip, and bad files
const back = c.merge(c.EMPTY(), JSON.parse(c.exportFile(db)));
assert.deepEqual(Object.keys(back.entries), Object.keys(db.entries));
assert.equal(back.goals.length, 1);
assert.equal(c.merge(back, JSON.parse(c.exportFile(db))).goals[0].logs.length, 1, 'restoring twice adds nothing');
const newer = structuredClone(db); newer.entries['2027-03-16'] = { text: 'newer', at: 99 };
assert.equal(c.merge(newer, JSON.parse(c.exportFile(db))).entries['2027-03-16'].text, 'newer');
assert.throws(() => c.merge(db, { entries: {} }));
const evil = c.merge(c.EMPTY(), { app: 'LifeHub', entries: { nope: { text: 'x' }, '2027-01-02': { text: 'ok', photo: '"><img>' } }, goals: [null, { title: 'T', id: '"x' }], projects: 'x' });
assert.deepEqual([Object.keys(evil.entries).length, evil.entries['2027-01-02'].photo], [1, null]);
assert.match(evil.goals[0].id, /^[\w-]+$/);

// Check-ins: skipped is not zero, ties, all top, once a month, backup, and data from before they existed
const check = (scores, o = {}) => c.cleanCheck({ d: '2027-03-01', s: Object.fromEntries(c.AREAS.map((a, i) => [a, scores[i]])), joy: 4, at: 1, ...o });
assert.deepEqual(c.QUESTIONS.map((q) => q.area), [...c.AREAS, 'Joy']);
assert.deepEqual(c.lowest(check([4, 3, 0, 2, 4, 3])), ['Personal'], 'a skipped part is never the lowest');
assert.equal('Health' in check([4, 3, 0, 2, 4, 3]).s, false, 'a skipped part has no score');
assert.deepEqual(c.lowest(check([4, 2, 3, 2, 4, 3])), ['Financial', 'Personal'], 'ties are all named');
assert.deepEqual(c.lowest(check([5, 5, 5, 5, 5, 5])), [], 'no low part when everything is at the top');
assert.deepEqual(c.lowest(check([0, 0, 0, 0, 0, 0])), []);
assert.equal(check([0, 0, 0, 0, 0, 0], { joy: 0 }), null, 'an empty check-in is not a check-in');
assert.equal(c.moved(check([4, 3, 3, 2, 4, 3]), check([4, 3, 2, 3, 4, 3]), 'Personal'), -1);
assert.equal(c.moved(check([4, 3, 3, 2, 4, 3]), check([4, 3, 0, 3, 4, 3]), 'Health'), 0);
assert.equal(c.moved(check([4, 3, 3, 2, 4, 3]), undefined, 'Health'), 0);
const life = c.EMPTY();
assert.ok(c.checkDue(life, '2027-01-01') && c.checkDue(life, '2027-01-07'));
assert.ok(!c.checkDue(life, '2027-01-08') && !c.checkDue(life, '2026-12-27'));
assert.deepEqual(c.timeline(life, '2027-03-01').map((r) => r.kind), ['today', 'check', 'start']);
life.checks = { '2026-12': check([4, 3, 2, 3, 4, 3], { note: 'busy' }), '2027-02': check([4, 3, 3, 2, 4, 3]) };
assert.ok(!c.checkDue(life, '2027-02-01'));
assert.equal(c.checkBefore(life, '2027-02'), '2026-12', 'a missed month compares with the one before it');
assert.equal(c.checkBefore(life, '2026-12'), undefined);
assert.deepEqual(c.merge(c.EMPTY(), JSON.parse(c.exportFile(life))).checks, life.checks, 'a backup carries every check-in');
const redone = structuredClone(life); redone.checks['2027-02'] = check([5, 5, 5, 5, 5, 5], { at: 9 });
assert.equal(c.merge(redone, JSON.parse(c.exportFile(life))).checks['2027-02'].s.Career, 5, 'an older backup never replaces a newer check-in');
const { checks: _, ...older } = JSON.parse(c.exportFile(life));
assert.deepEqual(c.merge(life, older).checks, life.checks, 'a backup from before check-ins leaves them alone');
assert.deepEqual(c.merge(c.EMPTY(), { app: 'LifeHub', entries: {}, checks: { '2027-13': check([1]), nope: check([1]), '2027-01': { s: { Career: 99, Health: '3', Evil: 2 } }, '2027-02': null } }).checks, {});

console.log('All tests passed');
