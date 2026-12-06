// The rules of the record, checked without a browser.
//   node --test tests/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as vr from '../core.js';
import { buildSample, SAMPLE_PROFILE } from '../sample.js';

const NOW = new Date(2026, 11, 6, 14, 0, 0);
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min, 0);

function seeded() {
  const s = vr.emptyState();
  const clinic = vr.savePlace(s, { name: 'Clinic', type: 'Veterinary clinic', supervisor: { name: 'Dr. A', title: 'DVM' } }, at(2026, 1, 1)).place;
  const farm = vr.savePlace(s, { name: 'Farm', type: 'Farm or ranch' }, at(2026, 1, 1)).place;
  return { s, clinic, farm };
}

test('the version in core.js matches the service worker', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, new RegExp(`const VERSION = '${vr.VERSION.replace(/\./g, '\\.')}'`));
});

test('dates are read as local days, never shifted by the time zone', () => {
  const d = vr.parseYmd('2026-03-01');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 2);
  assert.equal(d.getDate(), 1);
  assert.equal(vr.ymd(d), '2026-03-01');
  assert.equal(vr.parseYmd('2026-02-30'), null);
  assert.equal(vr.parseYmd('nope'), null);
  assert.equal(vr.fmtDate('2026-12-06'), 'Dec 6, 2026');
  assert.equal(vr.fmtDate('2026-12-06', { weekday: true }), 'Sun, Dec 6, 2026');
  assert.equal(vr.daysInclusive('2026-03-07', '2026-03-09'), 3);
  assert.equal(vr.daysInclusive('2026-03-07', '2026-11-02'), 241); // across both clock changes
  assert.equal(vr.weeksInclusive('2026-01-01', '2026-01-01'), 1);
  assert.equal(vr.weeksInclusive('2026-01-01', '2026-01-08'), 2);
  assert.equal(vr.addMonths('2026-11', 3), '2027-02');
});

test('hours print cleanly', () => {
  assert.equal(vr.fmtHours(0), '0');
  assert.equal(vr.fmtHours(60), '1');
  assert.equal(vr.fmtHours(210), '3.5');
  assert.equal(vr.fmtHours(195), '3.25');
  assert.equal(vr.fmtHours(185), '3.08');
  assert.equal(vr.fmtHours(72000), '1,200');
  assert.equal(vr.fmtHours(72030), '1,200.5');
  assert.equal(vr.hoursWord(60), '1 hour');
  assert.equal(vr.hoursWord(90), '1.5 hours');
  assert.equal(vr.fmtSpan('2025-03-02', '2026-12-01'), 'Mar 2025 to Dec 2026');
  assert.equal(vr.fmtSpan('2026-12-01', '2026-12-20'), 'Dec 2026');
  assert.equal(vr.fmtDateSpan('2026-11-14', '2026-12-05'), 'Nov 14 to Dec 5, 2026');
  assert.equal(vr.fmtDateSpan('2025-11-14', '2026-12-05'), 'Nov 14, 2025 to Dec 5, 2026');
  assert.equal(vr.fmtClock('08:05'), '8:05 am');
  assert.equal(vr.fmtClock('12:00'), '12:00 pm');
  assert.equal(vr.fmtClock('00:30'), '12:30 am');
  assert.equal(vr.weeklyWord(60), '1 hour');
  assert.equal(vr.weeklyWord(294), '4.9 hours');
});

test('start and end times give minutes, past midnight too', () => {
  assert.equal(vr.minutesBetween('08:00', '12:30'), 270);
  assert.equal(vr.minutesBetween('22:00', '02:00'), 240);
  assert.equal(vr.minutesBetween('', '12:00'), 0);
  assert.equal(vr.roundMinutes(52, 15), 45);
  assert.equal(vr.roundMinutes(53, 15), 60);
  assert.equal(vr.roundMinutes(4, 15), 15);
  assert.equal(vr.roundMinutes(52, 1), 52);
});

test('an entry needs a place, a real date that is not ahead, and some time', () => {
  const { s, clinic } = seeded();
  const base = { placeId: clinic.id, date: '2026-12-05', minutes: 240 };
  assert.equal(vr.saveEntry(s, { ...base, placeId: 'nope' }, NOW).error, 'place');
  assert.equal(vr.saveEntry(s, { ...base, date: '2026-13-01' }, NOW).error, 'date');
  assert.equal(vr.saveEntry(s, { ...base, date: '2026-12-07' }, NOW).error, 'future');
  assert.equal(vr.saveEntry(s, { ...base, minutes: 0 }, NOW).error, 'minutes');
  assert.equal(vr.saveEntry(s, { ...base, minutes: 1500 }, NOW).error, 'long');
  const ok = vr.saveEntry(s, { ...base, date: '2026-12-06', id: undefined }, NOW);
  assert.ok(ok.ok);
  assert.ok(ok.entry.id, 'a new entry gets an id even when the form passes none');
  assert.ok(vr.savePlace(s, { name: 'Barn', id: undefined }, NOW).place.id);
  assert.equal(ok.entry.category, 'vet', 'takes the place type when none is given');
  assert.equal(vr.live(s.entries).length, 1);
});

test('entries are tidied: known animal types only, no repeats, none where animals do not apply', () => {
  const { s, clinic } = seeded();
  const e = vr.saveEntry(s, { placeId: clinic.id, date: '2026-12-01', minutes: 60, animals: ['small', 'small', 'dragon'], tasks: ['Lab work', ' lab work ', '', 'Imaging'], notes: '  two\r\n\r\n\r\n\r\nlines  ' }, NOW).entry;
  assert.deepEqual(e.animals, ['small']);
  assert.deepEqual(e.tasks, ['Lab work', 'Imaging']);
  assert.equal(e.notes, 'two\n\nlines');
  const v = vr.saveEntry(s, { placeId: clinic.id, date: '2026-12-01', minutes: 60, category: 'volunteer', animals: ['small'] }, NOW).entry;
  assert.deepEqual(v.animals, []);
});

test('sums add up by type, animal, month and place', () => {
  const { s, clinic, farm } = seeded();
  const add = (p, date, minutes, extra = {}) => vr.saveEntry(s, { placeId: p.id, date, minutes, ...extra }, NOW).entry;
  add(clinic, '2026-10-03', 240, { animals: ['small'], tasks: ['Lab work'] });
  add(clinic, '2026-10-10', 300, { animals: ['small', 'exotic'], tasks: ['Lab work', 'Imaging'] });
  add(farm, '2026-10-11', 300, { animals: ['food'] });
  add(farm, '2026-12-01', 360, { category: 'vet', animals: ['food'], tasks: ['Farm calls'] });
  const sum = vr.summarize(s);
  assert.equal(sum.totalMinutes, 1200);
  assert.equal(sum.sessions, 4);
  assert.equal(sum.days, 4);
  assert.equal(sum.first, '2026-10-03');
  assert.equal(sum.last, '2026-12-01');
  assert.equal(sum.byCategory.find((c) => c.id === 'vet').minutes, 900);
  assert.equal(sum.byCategory.find((c) => c.id === 'vet').places, 2);
  assert.equal(sum.byCategory.find((c) => c.id === 'animal').minutes, 300);
  assert.equal(sum.byCategory.reduce((n, c) => n + c.minutes, 0), sum.totalMinutes);
  assert.deepEqual(sum.byAnimal.map((a) => [a.id, a.minutes]), [['food', 660], ['small', 540], ['exotic', 300]]);
  assert.deepEqual(sum.byMonth.map((m) => [m.ym, m.total]), [['2026-10', 840], ['2026-11', 0], ['2026-12', 360]]);
  assert.equal(sum.byMonth.reduce((n, m) => n + m.total, 0), sum.totalMinutes);
  assert.equal(sum.byPlace.length, 2);
  const f = sum.byPlace.find((p) => p.place.id === farm.id);
  assert.equal(f.minutes, 660);
  assert.deepEqual(f.parts.map((p) => [p.id, p.minutes]), [['vet', 360], ['animal', 300]]);
  assert.equal(sum.supervisorCount, 1);

  const ranged = vr.summarize(s, { from: '2026-10-10', to: '2026-10-31' });
  assert.equal(ranged.totalMinutes, 600);
  assert.equal(ranged.placeCount, 2);
});

test('one place with two experience types becomes two application rows, hours never counted twice', () => {
  const { s, clinic, farm } = seeded();
  vr.saveEntry(s, { placeId: farm.id, date: '2026-09-06', minutes: 300, tasks: ['Herd work'] }, NOW);
  vr.saveEntry(s, { placeId: farm.id, date: '2026-09-20', minutes: 360, category: 'vet', tasks: ['Farm calls'] }, NOW);
  vr.saveEntry(s, { placeId: clinic.id, date: '2026-09-05', minutes: 240, tasks: ['Lab work', 'Imaging'] }, NOW);
  const rows = vr.experiences(vr.summarize(s));
  assert.deepEqual(rows.map((r) => [r.category, r.place.name, r.minutes]), [['vet', 'Farm', 360], ['vet', 'Clinic', 240], ['animal', 'Farm', 300]]);
  assert.equal(rows.reduce((n, r) => n + r.minutes, 0), 900);
  assert.equal(rows[1].description, 'Imaging and lab work.', 'tasks used equally often go in A to Z order');
  assert.equal(vr.fmtWeekly(rows[1].weeklyMinutes), '4');
});

test('a sign-off covers entries as they were; an edited entry stops counting as signed', () => {
  const { s, clinic } = seeded();
  const a = vr.saveEntry(s, { placeId: clinic.id, date: '2026-11-01', minutes: 240 }, NOW).entry;
  const b = vr.saveEntry(s, { placeId: clinic.id, date: '2026-11-08', minutes: 300 }, NOW).entry;
  const strokes = [[0.1, 0.5, 0.2, 0.2, 0.3, 0.6, 0.4, 0.3, 0.5, 0.6, 0.7, 0.3, 0.9, 0.5]];
  assert.equal(vr.addSignoff(s, { placeId: clinic.id, entryIds: [a.id, b.id], signer: '', strokes }, NOW).error, 'signer');
  assert.equal(vr.addSignoff(s, { placeId: clinic.id, entryIds: [a.id, b.id], signer: 'Dr. A', strokes: [[0.1, 0.1]] }, NOW).error, 'signature');
  assert.equal(vr.addSignoff(s, { placeId: clinic.id, entryIds: [], signer: 'Dr. A', strokes }, NOW).error, 'entries');
  const res = vr.addSignoff(s, { placeId: clinic.id, entryIds: [a.id, b.id], signer: 'Dr. A', title: 'DVM', strokes, ratio: 3 }, NOW);
  assert.ok(res.ok);
  assert.equal(res.minutes, 540);
  assert.equal(vr.summarize(s).signedMinutes, 540);
  assert.equal(vr.addSignoff(s, { placeId: clinic.id, entryIds: [a.id], signer: 'Dr. A', strokes }, NOW).error, 'entries', 'already signed entries cannot be signed twice');

  vr.saveEntry(s, { ...a, notes: 'A note does not touch the signature.' }, NOW);
  assert.equal(vr.summarize(s).signedMinutes, 540);

  vr.saveEntry(s, { ...a, minutes: 480 }, NOW);
  const sum = vr.summarize(s);
  assert.equal(sum.signedMinutes, 300);
  assert.ok(!sum.signed.has(a.id));
  assert.ok(vr.changedSinceSigned(s, vr.findEntry(s, a.id), sum.signed));
  assert.equal(vr.signoffMinutes(s, res.signoff, sum.signed), 300);

  vr.saveEntry(s, { ...a, minutes: 240 }, NOW);
  assert.equal(vr.summarize(s).signedMinutes, 540, 'putting the hours back restores the match');

  vr.removeSignoff(s, res.signoff.id, NOW);
  assert.equal(vr.summarize(s).signedMinutes, 0);
});

test('removing a place takes its entries and sign-offs with it', () => {
  const { s, clinic, farm } = seeded();
  const a = vr.saveEntry(s, { placeId: clinic.id, date: '2026-11-01', minutes: 240 }, NOW).entry;
  vr.saveEntry(s, { placeId: farm.id, date: '2026-11-02', minutes: 60 }, NOW);
  vr.addSignoff(s, { placeId: clinic.id, entryIds: [a.id], signer: 'Dr. A', strokes: [[0.1, 0.5, 0.3, 0.2, 0.5, 0.6, 0.7, 0.3, 0.9, 0.5, 0.95, 0.4]] }, NOW);
  vr.startTimer(s, clinic.id, NOW);
  const res = vr.removePlace(s, clinic.id, NOW);
  assert.equal(res.removed, 1);
  assert.equal(vr.live(s.places).length, 1);
  assert.equal(vr.live(s.entries).length, 1);
  assert.equal(vr.live(s.signoffs).length, 0);
  assert.equal(vr.timerOn(s), false);
  assert.equal(vr.summarize(s).totalMinutes, 60);
});

test('the shift timer makes a draft and changes nothing until the draft is saved', () => {
  const { s, clinic } = seeded();
  vr.startTimer(s, clinic.id, at(2026, 12, 5, 8, 2));
  assert.equal(vr.timerElapsed(s, at(2026, 12, 5, 11, 45)), '3:43');
  const draft = vr.timerDraft(s, at(2026, 12, 5, 11, 45));
  assert.deepEqual(draft, { placeId: clinic.id, date: '2026-12-05', start: '08:02', end: '11:45', minutes: 225, tooLong: false });
  assert.ok(vr.timerOn(s), 'still running');
  const forgotten = vr.timerDraft(s, at(2026, 12, 6, 9, 0));
  assert.equal(forgotten.tooLong, true);
  assert.equal(forgotten.minutes, 0);
  vr.setSettings(s, { roundTo: 1 }, NOW);
  assert.equal(vr.timerDraft(s, at(2026, 12, 5, 11, 45)).minutes, 223);
  vr.cancelTimer(s, NOW);
  assert.equal(vr.timerDraft(s, NOW), null);
});

test('two copies merge: the newest edit of each item wins, and deletes stay deleted', () => {
  const { s: base, clinic } = seeded();
  const e1 = vr.saveEntry(base, { placeId: clinic.id, date: '2026-11-01', minutes: 240 }, at(2026, 11, 1)).entry;
  const e2 = vr.saveEntry(base, { placeId: clinic.id, date: '2026-11-08', minutes: 240 }, at(2026, 11, 8)).entry;
  const phone = vr.normalize(JSON.parse(vr.serialize(base)));
  const laptop = vr.normalize(JSON.parse(vr.serialize(base)));

  vr.saveEntry(phone, { ...e1, minutes: 300 }, at(2026, 11, 20));
  vr.saveEntry(phone, { placeId: clinic.id, date: '2026-11-15', minutes: 120 }, at(2026, 11, 20));
  vr.removeEntry(laptop, e2.id, at(2026, 11, 21));
  vr.saveEntry(laptop, { ...e1, minutes: 180 }, at(2026, 11, 19));
  vr.setProfile(laptop, { name: 'Avery Lane' }, at(2026, 11, 21));

  const m = vr.merge(phone, laptop);
  assert.ok(m.pushNeeded);
  assert.ok(m.pullChanged);
  const merged = vr.summarize(m.state);
  assert.equal(merged.sessions, 2);
  assert.equal(merged.totalMinutes, 420, 'the phone edit of e1 is newer, e2 stays deleted, the new entry arrives');
  assert.equal(m.state.profile.name, 'Avery Lane');

  const again = vr.merge(m.state, m.state);
  assert.equal(again.pushNeeded, false);
  assert.equal(again.pullChanged, false);
  const other = vr.merge(laptop, m.state);
  assert.equal(vr.summarize(other.state).totalMinutes, 420, 'both sides land on the same record');
  assert.equal(vr.merge(phone, null).pushNeeded, true);
});

test('whatever comes in is made well formed', () => {
  assert.deepEqual(vr.normalize(null), vr.emptyState());
  const s = vr.normalize({
    profile: { name: '  Avery   Lane ', gradYear: 'Class of 2028!' },
    settings: { goals: { vet: '500', bogus: 9, animal: -4 }, roundTo: 7 },
    places: [{ id: 'p1', name: '', type: 'Castle', category: 'x', updatedAt: '2026-01-01T00:00:00.000Z' }, { id: 'p1', name: 'Newer', updatedAt: '2026-02-01T00:00:00.000Z' }, null, { name: 'no id' }],
    entries: [{ id: 'e1', date: '2026-02-30', minutes: 60 }, { id: 'e2', date: '2026-02-03', minutes: -5 }, { id: 'e3', date: '2026-02-03', minutes: 90.4, placeId: 'p1', category: 'nope' }, { id: 'e4', deleted: true, updatedAt: 'x', notes: 'gone' }],
    signoffs: [{ id: 's1', items: [] }],
    timer: { placeId: 'p1', startedAt: 'not a date' },
  });
  assert.equal(s.profile.name, 'Avery Lane');
  assert.equal(s.profile.gradYear, '2028');
  assert.deepEqual(s.settings.goals, { vet: 500 });
  assert.equal(s.settings.roundTo, 15);
  assert.equal(s.places.length, 1);
  assert.equal(s.places[0].name, 'Newer');
  assert.equal(s.places[0].type, 'Other');
  assert.deepEqual(s.entries.map((e) => e.id), ['e3', 'e4']);
  assert.equal(s.entries[0].minutes, 90);
  assert.equal(s.entries[0].category, 'animal');
  assert.deepEqual(Object.keys(s.entries[1]).sort(), ['deleted', 'id', 'updatedAt']);
  assert.equal(s.signoffs.length, 0);
  assert.equal(vr.timerOn(s), false);
  assert.deepEqual(vr.normalize(JSON.parse(vr.serialize(s))), s, 'saving and loading changes nothing');
});

test('the spreadsheet export quotes what needs quoting', () => {
  const { s, clinic } = seeded();
  vr.saveEntry(s, { placeId: clinic.id, date: '2026-11-01', start: '08:00', end: '12:00', minutes: 240, animals: ['small', 'exotic'], tasks: ['Lab work', 'Imaging'], notes: 'She said "hold still", then\nwe waited.', highlight: true }, NOW);
  const lines = vr.toCsv(s).split('\r\n');
  assert.equal(lines[0], 'Date,Start,End,Hours,Experience type,Place,City,State,Supervisor,Animal types,What I did,Notes,Highlight,Signed by,Signed on');
  assert.equal(lines[1], '2026-11-01,08:00,12:00,4,Veterinary,Clinic,,,Dr. A,Small animal; Exotic and avian,Lab work; Imaging,"She said ""hold still"", then\nwe waited.",Yes,,');
  assert.equal(lines.length, 3, 'one header, one row, and the closing line break');
});

test('custom tasks are remembered once per type', () => {
  const { s } = seeded();
  assert.equal(vr.rememberTask(s, '  Hoof trimming ', 'animal', NOW).name, 'Hoof trimming');
  assert.equal(vr.rememberTask(s, 'hoof trimming', 'animal', NOW).name, 'Hoof trimming');
  assert.equal(vr.rememberTask(s, 'grooming', 'animal', NOW).name, 'Grooming', 'a built-in task keeps its own spelling');
  assert.equal(s.settings.customTasks.length, 1);
  assert.ok(vr.tasksFor(s, 'animal').includes('Hoof trimming'));
  assert.ok(!vr.tasksFor(s, 'vet').includes('Hoof trimming'));
});

test('chart helpers: months, then quarters, then years, on a round axis', () => {
  const months = (n) => Array.from({ length: n }, (_, i) => ({ ym: vr.addMonths('2024-03', i), total: 60 * (i + 1), parts: { vet: 60 * (i + 1) } }));
  const m = vr.bucket(months(12));
  assert.equal(m.unit, 'month');
  assert.equal(m.items[0].label, 'Mar');
  assert.equal(m.items[0].mark, '2024');
  assert.equal(m.items[10].mark, '2025');
  const q = vr.bucket(months(30));
  assert.equal(q.unit, 'quarter');
  assert.equal(q.items.length, 11);
  assert.deepEqual([q.items[0].label, q.items[0].mark, q.items[4].label, q.items[4].mark], ['Q1', '2024', 'Q1', '2025']);
  assert.equal(q.items.reduce((n, x) => n + x.total, 0), months(30).reduce((n, x) => n + x.total, 0));
  const y = vr.bucket(months(100));
  assert.equal(y.unit, 'year');
  assert.equal(y.items[0].label, '2024');
  const young = vr.recentMonths([{ ym: '2026-12', total: 240, parts: { vet: 240 } }]);
  assert.deepEqual(young.map((x) => x.ym), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], 'a young log is padded to six months');
  assert.equal(vr.recentMonths(months(30)).length, 12);
  assert.equal(vr.recentMonths(months(30), Infinity).length, 30);
  assert.deepEqual(vr.recentMonths([]), []);
  assert.deepEqual(vr.niceScale(119), { max: 150, step: 50, ticks: [0, 50, 100, 150] });
  assert.deepEqual(vr.niceScale(3), { max: 3, step: 1, ticks: [0, 1, 2, 3] });
  assert.equal(vr.niceScale(0.5).max, 1);
});

test('the sample data is marked as a sample, adds up, and clears without a trace', () => {
  const s = buildSample(NOW);
  assert.ok(s.entries.length > 100);
  assert.ok([...s.places, ...s.entries, ...s.signoffs].every((x) => x.sample));
  assert.ok(s.places.every((p) => p.name.endsWith('(sample)')));
  const sum = vr.summarize(s);
  assert.equal(sum.totalMinutes, s.entries.reduce((n, e) => n + e.minutes, 0));
  assert.ok(sum.signedMinutes > 0 && sum.signedMinutes < sum.totalMinutes);
  assert.ok(s.entries.every((e) => e.date <= vr.ymd(NOW)));
  const notes = s.entries.map((e) => e.notes).filter(Boolean);
  assert.equal(new Set(notes).size, notes.length, 'no note is used twice');
  assert.deepEqual(buildSample(NOW).entries.map((e) => [e.date, e.minutes]), s.entries.map((e) => [e.date, e.minutes]), 'the same day always builds the same sample');

  const mine = vr.emptyState();
  const p = vr.savePlace(mine, { name: 'Real clinic' }, NOW).place;
  vr.saveEntry(mine, { placeId: p.id, date: '2026-12-01', minutes: 60 }, NOW);
  mine.places.push(...s.places);
  mine.entries.push(...s.entries);
  mine.signoffs.push(...s.signoffs);
  assert.ok(vr.hasSample(mine));
  vr.clearSample(mine);
  assert.ok(!vr.hasSample(mine));
  assert.equal(vr.summarize(mine).totalMinutes, 60);
  assert.equal(SAMPLE_PROFILE.name, vr.SAMPLE_NAME);
});

test('file names and date presets', () => {
  assert.equal(vr.fileStem('Avery Lane'), 'Avery-Lane');
  assert.equal(vr.fileStem("Zoë O'Neil-Smith"), 'Zoe-ONeil-Smith');
  assert.equal(vr.fileStem(''), 'Vet-Rounds');
  assert.deepEqual(vr.rangeFor('year', NOW), { from: '2026-01-01', to: '2026-12-06' });
  assert.deepEqual(vr.rangeFor('12m', NOW), { from: '2025-12-07', to: '2026-12-06' });
  assert.deepEqual(vr.rangeFor('all', NOW), { from: '', to: '' });
});
