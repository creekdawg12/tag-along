// The rules of the record, checked without a browser.
//   node --test tests/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ta from '../core.js';
import { buildSample, SAMPLE_PROFILE } from '../sample.js';

const NOW = new Date(2026, 11, 6, 14, 0, 0);
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min, 0);

function seeded() {
  const s = ta.emptyState();
  const clinic = ta.savePlace(s, { name: 'Clinic', type: 'Veterinary clinic', supervisor: { name: 'Dr. A', title: 'DVM' } }, at(2026, 1, 1)).place;
  const farm = ta.savePlace(s, { name: 'Farm', type: 'Farm or ranch' }, at(2026, 1, 1)).place;
  return { s, clinic, farm };
}

test('the version in core.js matches the service worker', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, new RegExp(`const VERSION = '${ta.VERSION.replace(/\./g, '\\.')}'`));
});

test('dates are read as local days, never shifted by the time zone', () => {
  const d = ta.parseYmd('2026-03-01');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 2);
  assert.equal(d.getDate(), 1);
  assert.equal(ta.ymd(d), '2026-03-01');
  assert.equal(ta.parseYmd('2026-02-30'), null);
  assert.equal(ta.parseYmd('nope'), null);
  assert.equal(ta.fmtDate('2026-12-06'), 'Dec 6, 2026');
  assert.equal(ta.fmtDate('2026-12-06', { weekday: true }), 'Sun, Dec 6, 2026');
  assert.equal(ta.daysInclusive('2026-03-07', '2026-03-09'), 3);
  assert.equal(ta.daysInclusive('2026-03-07', '2026-11-02'), 241); // across both clock changes
  assert.equal(ta.weeksInclusive('2026-01-01', '2026-01-01'), 1);
  assert.equal(ta.weeksInclusive('2026-01-01', '2026-01-08'), 2);
  assert.equal(ta.addMonths('2026-11', 3), '2027-02');
});

test('hours print cleanly', () => {
  assert.equal(ta.fmtHours(0), '0');
  assert.equal(ta.fmtHours(60), '1');
  assert.equal(ta.fmtHours(210), '3.5');
  assert.equal(ta.fmtHours(195), '3.25');
  assert.equal(ta.fmtHours(185), '3.08');
  assert.equal(ta.fmtHours(72000), '1,200');
  assert.equal(ta.fmtHours(72030), '1,200.5');
  assert.equal(ta.hoursWord(60), '1 hour');
  assert.equal(ta.hoursWord(90), '1.5 hours');
  assert.equal(ta.fmtSpan('2025-03-02', '2026-12-01'), 'Mar 2025 to Dec 2026');
  assert.equal(ta.fmtSpan('2026-12-01', '2026-12-20'), 'Dec 2026');
  assert.equal(ta.fmtDateSpan('2026-11-14', '2026-12-05'), 'Nov 14 to Dec 5, 2026');
  assert.equal(ta.fmtDateSpan('2025-11-14', '2026-12-05'), 'Nov 14, 2025 to Dec 5, 2026');
  assert.equal(ta.fmtClock('08:05'), '8:05 am');
  assert.equal(ta.fmtClock('12:00'), '12:00 pm');
  assert.equal(ta.fmtClock('00:30'), '12:30 am');
  assert.equal(ta.weeklyWord(60), '1 hour');
  assert.equal(ta.weeklyWord(294), '4.9 hours');
});

test('start and end times give minutes, past midnight too', () => {
  assert.equal(ta.minutesBetween('08:00', '12:30'), 270);
  assert.equal(ta.minutesBetween('22:00', '02:00'), 240);
  assert.equal(ta.minutesBetween('', '12:00'), 0);
  assert.equal(ta.roundMinutes(52, 15), 45);
  assert.equal(ta.roundMinutes(53, 15), 60);
  assert.equal(ta.roundMinutes(4, 15), 15);
  assert.equal(ta.roundMinutes(52, 1), 52);
});

test('an entry needs a place, a real date that is not ahead, and some time', () => {
  const { s, clinic } = seeded();
  const base = { placeId: clinic.id, date: '2026-12-05', minutes: 240 };
  assert.equal(ta.saveEntry(s, { ...base, placeId: 'nope' }, NOW).error, 'place');
  assert.equal(ta.saveEntry(s, { ...base, date: '2026-13-01' }, NOW).error, 'date');
  assert.equal(ta.saveEntry(s, { ...base, date: '2026-12-07' }, NOW).error, 'future');
  assert.equal(ta.saveEntry(s, { ...base, minutes: 0 }, NOW).error, 'minutes');
  assert.equal(ta.saveEntry(s, { ...base, minutes: 1500 }, NOW).error, 'long');
  const ok = ta.saveEntry(s, { ...base, date: '2026-12-06', id: undefined }, NOW);
  assert.ok(ok.ok);
  assert.ok(ok.entry.id, 'a new entry gets an id even when the form passes none');
  assert.ok(ta.savePlace(s, { name: 'Barn', id: undefined }, NOW).place.id);
  assert.equal(ok.entry.category, 'vet', 'takes the place type when none is given');
  assert.equal(ta.live(s.entries).length, 1);
});

test('entries are tidied: known animal types only, no repeats, none where animals do not apply', () => {
  const { s, clinic } = seeded();
  const e = ta.saveEntry(s, { placeId: clinic.id, date: '2026-12-01', minutes: 60, animals: ['small', 'small', 'dragon'], tasks: ['Lab work', ' lab work ', '', 'Imaging'], notes: '  two\r\n\r\n\r\n\r\nlines  ' }, NOW).entry;
  assert.deepEqual(e.animals, ['small']);
  assert.deepEqual(e.tasks, ['Lab work', 'Imaging']);
  assert.equal(e.notes, 'two\n\nlines');
  const v = ta.saveEntry(s, { placeId: clinic.id, date: '2026-12-01', minutes: 60, category: 'volunteer', animals: ['small'] }, NOW).entry;
  assert.deepEqual(v.animals, []);
});

test('sums add up by type, animal, month and place', () => {
  const { s, clinic, farm } = seeded();
  const add = (p, date, minutes, extra = {}) => ta.saveEntry(s, { placeId: p.id, date, minutes, ...extra }, NOW).entry;
  add(clinic, '2026-10-03', 240, { animals: ['small'], tasks: ['Lab work'] });
  add(clinic, '2026-10-10', 300, { animals: ['small', 'exotic'], tasks: ['Lab work', 'Imaging'] });
  add(farm, '2026-10-11', 300, { animals: ['food'] });
  add(farm, '2026-12-01', 360, { category: 'vet', animals: ['food'], tasks: ['Farm calls'] });
  const sum = ta.summarize(s);
  assert.equal(sum.totalMinutes, 1200);
  assert.equal(sum.sessions, 4);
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

  const ranged = ta.summarize(s, { from: '2026-10-10', to: '2026-10-31' });
  assert.equal(ranged.totalMinutes, 600);
  assert.equal(ranged.placeCount, 2);
});

test('one place with two experience types becomes two application rows, hours never counted twice', () => {
  const { s, clinic, farm } = seeded();
  ta.saveEntry(s, { placeId: farm.id, date: '2026-09-06', minutes: 300, tasks: ['Herd work'] }, NOW);
  ta.saveEntry(s, { placeId: farm.id, date: '2026-09-20', minutes: 360, category: 'vet', tasks: ['Farm calls'] }, NOW);
  ta.saveEntry(s, { placeId: clinic.id, date: '2026-09-05', minutes: 240, tasks: ['Lab work', 'Imaging'] }, NOW);
  const rows = ta.experiences(ta.summarize(s));
  assert.deepEqual(rows.map((r) => [r.category, r.place.name, r.minutes]), [['vet', 'Farm', 360], ['vet', 'Clinic', 240], ['animal', 'Farm', 300]]);
  assert.equal(rows.reduce((n, r) => n + r.minutes, 0), 900);
  assert.equal(rows[1].description, 'Imaging and lab work.', 'tasks used equally often go in A to Z order');
  assert.equal(ta.fmtWeekly(rows[1].weeklyMinutes), '4');

  // A college application lists the same hours once per place, whatever their types.
  const acts = ta.activities(ta.summarize(s));
  assert.deepEqual(acts.map((a) => [a.place.name, a.minutes, a.categories]), [['Farm', 660, ['vet', 'animal']], ['Clinic', 240, ['vet']]]);
  assert.equal(acts[0].category, 'vet', 'the type with the most hours leads');
  assert.equal(acts.reduce((n, a) => n + a.minutes, 0), 900);
  assert.equal(acts[0].description, 'Farm calls and herd work.');
});

test('a list of tasks reads as a sentence', () => {
  assert.equal(ta.dutiesFromTasks([]), '');
  assert.equal(ta.dutiesFromTasks(['Kennel care']), 'Kennel care.');
  assert.equal(ta.dutiesFromTasks(['Kennel care', 'Dog walking']), 'Kennel care and dog walking.');
  assert.equal(ta.dutiesFromTasks(['Kennel care', 'Dog walking', 'Laundry']), 'Kennel care, dog walking and laundry.');
  assert.equal(ta.dutiesFromTasks(['Feeding and watering', 'Grooming', 'Handling and restraint']), 'Feeding and watering, grooming, handling and restraint.', 'tasks with an "and" of their own are set apart by commas alone');
  assert.equal(ta.dutiesWithin(['Kennel care', 'Dog walking', 'Laundry'], 30), 'Kennel care and dog walking.', 'the least common tasks drop off first');
  assert.equal(ta.dutiesWithin(['Kennel care', 'Dog walking'], 5), 'Kennel care.');
  assert.equal(ta.dutiesWithin([], 150), '');
});

test('a college activity description made from tasks fits in 150 characters', () => {
  const { s, clinic } = seeded();
  const tasks = ['Intake and records', 'Handling and restraint', 'Adoption events', 'Feeding and watering', 'Grooming', 'Walking and exercise', 'Cleaning enclosures', 'Training and socialization'];
  ta.saveEntry(s, { placeId: clinic.id, date: '2026-11-01', minutes: 120, tasks }, NOW);
  const [act] = ta.activities(ta.summarize(s));
  assert.ok(act.description.length <= 150 && act.description.length > 100, act.description);
  assert.ok(ta.experiences(ta.summarize(s))[0].description.length > 150, 'the vet school view has room for all of it');
  ta.savePlace(s, { ...clinic, duties: 'x'.repeat(200) }, NOW);
  assert.equal(ta.activities(ta.summarize(s))[0].description.length, 200, 'words the student wrote are never cut, only flagged');
});

test('a sign-off covers entries as they were; an edited entry stops counting as signed', () => {
  const { s, clinic } = seeded();
  const a = ta.saveEntry(s, { placeId: clinic.id, date: '2026-11-01', minutes: 240 }, NOW).entry;
  const b = ta.saveEntry(s, { placeId: clinic.id, date: '2026-11-08', minutes: 300 }, NOW).entry;
  const strokes = [[0.1, 0.5, 0.2, 0.2, 0.3, 0.6, 0.4, 0.3, 0.5, 0.6, 0.7, 0.3, 0.9, 0.5]];
  assert.equal(ta.addSignoff(s, { placeId: clinic.id, entryIds: [a.id, b.id], signer: '', strokes }, NOW).error, 'signer');
  assert.equal(ta.addSignoff(s, { placeId: clinic.id, entryIds: [a.id, b.id], signer: 'Dr. A', strokes: [[0.1, 0.1]] }, NOW).error, 'signature');
  assert.equal(ta.addSignoff(s, { placeId: clinic.id, entryIds: [], signer: 'Dr. A', strokes }, NOW).error, 'entries');
  const res = ta.addSignoff(s, { placeId: clinic.id, entryIds: [a.id, b.id], signer: 'Dr. A', title: 'DVM', strokes, ratio: 3 }, NOW);
  assert.ok(res.ok);
  assert.equal(res.minutes, 540);
  assert.equal(ta.summarize(s).signedMinutes, 540);
  assert.equal(ta.addSignoff(s, { placeId: clinic.id, entryIds: [a.id], signer: 'Dr. A', strokes }, NOW).error, 'entries', 'already signed entries cannot be signed twice');

  ta.saveEntry(s, { ...a, notes: 'A note does not touch the signature.' }, NOW);
  assert.equal(ta.summarize(s).signedMinutes, 540);

  ta.saveEntry(s, { ...a, minutes: 480 }, NOW);
  const sum = ta.summarize(s);
  assert.equal(sum.signedMinutes, 300);
  assert.ok(!sum.signed.has(a.id));
  assert.ok(ta.changedSinceSigned(s, ta.findEntry(s, a.id), sum.signed));
  assert.equal(ta.signoffMinutes(s, res.signoff, sum.signed), 300);

  ta.saveEntry(s, { ...a, minutes: 240 }, NOW);
  assert.equal(ta.summarize(s).signedMinutes, 540, 'putting the hours back restores the match');

  ta.removeSignoff(s, res.signoff.id, NOW);
  assert.equal(ta.summarize(s).signedMinutes, 0);
});

test('removing a place takes its entries and sign-offs with it', () => {
  const { s, clinic, farm } = seeded();
  const a = ta.saveEntry(s, { placeId: clinic.id, date: '2026-11-01', minutes: 240 }, NOW).entry;
  ta.saveEntry(s, { placeId: farm.id, date: '2026-11-02', minutes: 60 }, NOW);
  ta.addSignoff(s, { placeId: clinic.id, entryIds: [a.id], signer: 'Dr. A', strokes: [[0.1, 0.5, 0.3, 0.2, 0.5, 0.6, 0.7, 0.3, 0.9, 0.5, 0.95, 0.4]] }, NOW);
  ta.startTimer(s, clinic.id, NOW);
  const res = ta.removePlace(s, clinic.id, NOW);
  assert.equal(res.removed, 1);
  assert.equal(ta.live(s.places).length, 1);
  assert.equal(ta.live(s.entries).length, 1);
  assert.equal(ta.live(s.signoffs).length, 0);
  assert.equal(ta.timerOn(s), false);
  assert.equal(ta.summarize(s).totalMinutes, 60);
});

test('the shift timer makes a draft and changes nothing until the draft is saved', () => {
  const { s, clinic } = seeded();
  ta.startTimer(s, clinic.id, at(2026, 12, 5, 8, 2));
  assert.equal(ta.timerElapsed(s, at(2026, 12, 5, 11, 45)), '3:43');
  const draft = ta.timerDraft(s, at(2026, 12, 5, 11, 45));
  assert.deepEqual(draft, { placeId: clinic.id, date: '2026-12-05', start: '08:02', end: '11:45', minutes: 225, tooLong: false });
  assert.ok(ta.timerOn(s), 'still running');
  const forgotten = ta.timerDraft(s, at(2026, 12, 6, 9, 0));
  assert.equal(forgotten.tooLong, true);
  assert.equal(forgotten.minutes, 0);
  ta.setSettings(s, { roundTo: 1 }, NOW);
  assert.equal(ta.timerDraft(s, at(2026, 12, 5, 11, 45)).minutes, 223);
  ta.cancelTimer(s, NOW);
  assert.equal(ta.timerDraft(s, NOW), null);
});

test('two copies merge: the newest edit of each item wins, and deletes stay deleted', () => {
  const { s: base, clinic } = seeded();
  const e1 = ta.saveEntry(base, { placeId: clinic.id, date: '2026-11-01', minutes: 240 }, at(2026, 11, 1)).entry;
  const e2 = ta.saveEntry(base, { placeId: clinic.id, date: '2026-11-08', minutes: 240 }, at(2026, 11, 8)).entry;
  const phone = ta.normalize(JSON.parse(ta.serialize(base)));
  const laptop = ta.normalize(JSON.parse(ta.serialize(base)));

  ta.saveEntry(phone, { ...e1, minutes: 300 }, at(2026, 11, 20));
  ta.saveEntry(phone, { placeId: clinic.id, date: '2026-11-15', minutes: 120 }, at(2026, 11, 20));
  ta.removeEntry(laptop, e2.id, at(2026, 11, 21));
  ta.saveEntry(laptop, { ...e1, minutes: 180 }, at(2026, 11, 19));
  ta.setProfile(laptop, { name: 'Avery Lane' }, at(2026, 11, 21));

  const m = ta.merge(phone, laptop);
  assert.ok(m.pushNeeded);
  assert.ok(m.pullChanged);
  const merged = ta.summarize(m.state);
  assert.equal(merged.sessions, 2);
  assert.equal(merged.totalMinutes, 420, 'the phone edit of e1 is newer, e2 stays deleted, the new entry arrives');
  assert.equal(m.state.profile.name, 'Avery Lane');

  const again = ta.merge(m.state, m.state);
  assert.equal(again.pushNeeded, false);
  assert.equal(again.pullChanged, false);
  const other = ta.merge(laptop, m.state);
  assert.equal(ta.summarize(other.state).totalMinutes, 420, 'both sides land on the same record');
  assert.equal(ta.merge(phone, null).pushNeeded, true);
});

test('whatever comes in is made well formed', () => {
  assert.deepEqual(ta.normalize(null), ta.emptyState());
  const s = ta.normalize({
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
  assert.equal(s.entries[0].category, 'volunteer');
  assert.deepEqual(Object.keys(s.entries[1]).sort(), ['deleted', 'id', 'updatedAt']);
  assert.equal(s.signoffs.length, 0);
  assert.equal(ta.timerOn(s), false);
  assert.deepEqual(ta.normalize(JSON.parse(ta.serialize(s))), s, 'saving and loading changes nothing');
});

test('the spreadsheet export quotes what needs quoting', () => {
  const { s, clinic } = seeded();
  ta.saveEntry(s, { placeId: clinic.id, date: '2026-11-01', start: '08:00', end: '12:00', minutes: 240, animals: ['small', 'exotic'], tasks: ['Lab work', 'Imaging'], notes: 'She said "hold still", then\nwe waited.', highlight: true }, NOW);
  const lines = ta.toCsv(s).split('\r\n');
  assert.equal(lines[0], 'Date,Through,Start,End,Hours,Experience type,Place,City,State,Supervisor,Animal types,What I did,Notes,Highlight,Signed by,Signed on');
  assert.equal(lines[1], '2026-11-01,,08:00,12:00,4,With a vet,Clinic,,,Dr. A,Small animal; Exotic and avian,Lab work; Imaging,"She said ""hold still"", then\nwe waited.",Yes,,');
  assert.equal(lines.length, 3, 'one header, one row, and the closing line break');
});

test('custom tasks are remembered once per type', () => {
  const { s } = seeded();
  assert.equal(ta.rememberTask(s, '  Hoof trimming ', 'animal', NOW).name, 'Hoof trimming');
  assert.equal(ta.rememberTask(s, 'hoof trimming', 'animal', NOW).name, 'Hoof trimming');
  assert.equal(ta.rememberTask(s, 'grooming', 'animal', NOW).name, 'Grooming', 'a built-in task keeps its own spelling');
  assert.equal(s.settings.customTasks.length, 1);
  assert.ok(ta.tasksFor(s, 'animal').includes('Hoof trimming'));
  assert.ok(!ta.tasksFor(s, 'vet').includes('Hoof trimming'));
});

test('chart helpers: months, then quarters, then years, on a round axis', () => {
  const months = (n) => Array.from({ length: n }, (_, i) => ({ ym: ta.addMonths('2024-03', i), total: 60 * (i + 1), parts: { vet: 60 * (i + 1) } }));
  const m = ta.bucket(months(12));
  assert.equal(m.unit, 'month');
  assert.equal(m.items[0].label, 'Mar');
  assert.equal(m.items[0].mark, '2024');
  assert.equal(m.items[10].mark, '2025');
  const q = ta.bucket(months(30));
  assert.equal(q.unit, 'quarter');
  assert.equal(q.items.length, 11);
  assert.deepEqual([q.items[0].label, q.items[0].mark, q.items[4].label, q.items[4].mark], ['Q1', '2024', 'Q1', '2025']);
  assert.equal(q.items.reduce((n, x) => n + x.total, 0), months(30).reduce((n, x) => n + x.total, 0));
  const y = ta.bucket(months(100));
  assert.equal(y.unit, 'year');
  assert.equal(y.items[0].label, '2024');
  const young = ta.recentMonths([{ ym: '2026-12', total: 240, parts: { vet: 240 } }]);
  assert.deepEqual(young.map((x) => x.ym), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], 'a young log is padded to six months');
  assert.equal(ta.recentMonths(months(30)).length, 12);
  assert.equal(ta.recentMonths(months(30), Infinity).length, 30);
  assert.deepEqual(ta.recentMonths([]), []);
  assert.deepEqual(ta.niceScale(119), { max: 150, step: 50, ticks: [0, 50, 100, 150] });
  assert.deepEqual(ta.niceScale(3), { max: 3, step: 1, ticks: [0, 1, 2, 3] });
  assert.equal(ta.niceScale(0.5).max, 1);
});

test('the sample data is marked as a sample, adds up, and clears without a trace', () => {
  const s = buildSample(NOW);
  assert.ok(s.entries.length > 100);
  assert.ok([...s.places, ...s.entries, ...s.signoffs].every((x) => x.sample));
  assert.ok(s.places.every((p) => p.name.endsWith('(sample)')));
  const sum = ta.summarize(s);
  assert.equal(sum.totalMinutes, s.entries.reduce((n, e) => n + e.minutes, 0));
  assert.ok(sum.signedMinutes > 0 && sum.signedMinutes < sum.totalMinutes);
  assert.ok(s.entries.every((e) => e.date <= ta.ymd(NOW)));
  const notes = s.entries.map((e) => e.notes).filter(Boolean);
  assert.equal(new Set(notes).size, notes.length, 'no note is used twice');
  assert.deepEqual(buildSample(NOW).entries.map((e) => [e.date, e.minutes]), s.entries.map((e) => [e.date, e.minutes]), 'the same day always builds the same sample');

  const mine = ta.emptyState();
  const p = ta.savePlace(mine, { name: 'Real clinic' }, NOW).place;
  ta.saveEntry(mine, { placeId: p.id, date: '2026-12-01', minutes: 60 }, NOW);
  mine.places.push(...s.places);
  mine.entries.push(...s.entries);
  mine.signoffs.push(...s.signoffs);
  assert.ok(ta.hasSample(mine));
  ta.clearSample(mine);
  assert.ok(!ta.hasSample(mine));
  assert.equal(ta.summarize(mine).totalMinutes, 60);
  assert.equal(SAMPLE_PROFILE.name, ta.SAMPLE_NAME);
});

test('file names and date presets', () => {
  assert.equal(ta.fileStem('Avery Lane'), 'Avery-Lane');
  assert.equal(ta.fileStem("Zoë O'Neil-Smith"), 'Zoe-ONeil-Smith');
  assert.equal(ta.fileStem(''), 'Tag-Along');
  assert.deepEqual(ta.rangeFor('year', NOW), { from: '2026-01-01', to: '2026-12-06' });
  assert.deepEqual(ta.rangeFor('12m', NOW), { from: '2025-12-07', to: '2026-12-06' });
  assert.deepEqual(ta.rangeFor('all', NOW), { from: '', to: '' });
});

test('no goal is set until the student adds one', () => {
  assert.deepEqual(ta.emptyState().settings.goals, {});
  assert.deepEqual(ta.normalize({ settings: {} }).settings.goals, {});
  const s = ta.emptyState();
  ta.setSettings(s, { goals: { vet: 480, volunteer: 50 } }, NOW);
  assert.deepEqual(s.settings.goals, { vet: 480, volunteer: 50 });
});

test('an entry can cover a stretch of days: a camp week, or hours added after the fact', () => {
  const { s, clinic } = seeded();
  const camp = ta.savePlace(s, { name: 'Vet camp', type: 'Camp or program' }, NOW).place;
  assert.equal(camp.category, 'program');
  const base = { placeId: camp.id, date: '2026-07-13', endDate: '2026-07-17', minutes: 40 * 60 };
  assert.equal(ta.saveEntry(s, { ...base, endDate: '2026-07-10' }, NOW).error, 'range');
  assert.equal(ta.saveEntry(s, { ...base, date: '2026-12-01', endDate: '2026-12-09' }, NOW).error, 'future');
  assert.equal(ta.saveEntry(s, { ...base, minutes: 121 * 60 }, NOW).error, 'long', 'five days hold at most 120 hours');
  const week = ta.saveEntry(s, { ...base, start: '08:00', end: '16:00' }, NOW).entry;
  assert.equal(week.endDate, '2026-07-17');
  assert.equal(week.start, '', 'clock times make no sense across several days');
  assert.equal(ta.fmtEntryDate(week), 'Jul 13 to Jul 17, 2026');
  assert.deepEqual(ta.weekKeys(week), ['2026-07-13']);
  assert.equal(ta.saveEntry(s, { ...base, endDate: '2026-07-13', minutes: 480 }, NOW).entry.endDate, '', 'the same first and last day is a plain one-day entry');

  // A school year of club meetings, added later as one line.
  const club = ta.savePlace(s, { name: 'FFA', type: 'School or club' }, NOW).place;
  const year = ta.saveEntry(s, { placeId: club.id, date: '2025-08-18', endDate: '2026-05-15', minutes: 45 * 60 }, NOW).entry;
  const shares = ta.monthShares(year);
  assert.equal(shares.length, 10);
  assert.equal(shares[0][0], '2025-08');
  assert.equal(shares.reduce((n, [, m]) => n + m, 0), year.minutes, 'the split across months loses nothing');
  assert.equal(ta.weekKeys(year).length, 39);

  const sum = ta.summarize(s);
  assert.equal(sum.first, '2025-08-18');
  assert.equal(sum.last, '2026-07-17', 'the record ends on the last day of the last stretch');
  assert.equal(sum.byMonth.reduce((n, m) => n + m.total, 0), sum.totalMinutes);
  assert.equal(sum.byMonth.find((m) => m.ym === '2026-07').parts.program, 40 * 60 + 480);

  // Signing covers the stretch as it was; changing its last day clears the signature.
  const strokes = [[0.1, 0.5, 0.2, 0.2, 0.3, 0.6, 0.4, 0.3, 0.5, 0.6, 0.7, 0.3, 0.9, 0.5]];
  ta.addSignoff(s, { placeId: camp.id, entryIds: [week.id], signer: 'Dr. W', strokes }, NOW);
  assert.ok(ta.summarize(s).signed.has(week.id));
  ta.saveEntry(s, { ...week, endDate: '2026-07-18' }, NOW);
  assert.ok(!ta.summarize(s).signed.has(week.id));
  assert.match(ta.toCsv(s).split('\r\n')[1], /^2025-08-18,2026-05-15,,,45,Clubs and teams,FFA/);
});

test('college application figures: hours a week and weeks a year, by grade', () => {
  assert.equal(ta.schoolYearEnd('2026-05'), 2026);
  assert.equal(ta.schoolYearEnd('2026-06'), 2027, 'a summer counts toward the grade that follows it');
  assert.equal(ta.schoolYearEnd('2026-12'), 2027);
  assert.deepEqual(ta.gradesFor([2026, 2027], '2028'), { grades: [10, 11], before: false, after: false, known: true });
  assert.deepEqual(ta.gradesFor([2024, 2029], 2028), { grades: [], before: true, after: true, known: true });
  assert.equal(ta.gradesFor([2026], '').known, false);

  const { s, clinic } = seeded();
  // Eighteen Saturdays of four hours in the fall of grade 11, and one forty hour camp week the summer before.
  for (let i = 0; i < 18; i++) assert.ok(ta.saveEntry(s, { placeId: clinic.id, date: ta.ymd(ta.addDays(new Date(2026, 7, 1), i * 7)), minutes: 240 }, NOW).ok);
  const camp = ta.savePlace(s, { name: 'Vet camp', type: 'Camp or program', role: 'Camper' }, NOW).place;
  for (let i = 0; i < 5; i++) ta.saveEntry(s, { placeId: camp.id, date: ta.ymd(new Date(2026, 6, 13 + i)), minutes: 480 }, NOW);
  const sum = ta.summarize(s);
  const rows = ta.activities(sum);
  const shadow = rows.find((x) => x.place.id === clinic.id);
  assert.equal(shadow.activeWeeks, 18);
  assert.equal(shadow.hoursPerWeek, 4);
  assert.equal(shadow.weeksPerYear, 18);
  assert.equal(shadow.timing, 'school');
  assert.deepEqual(shadow.years, [2027]);
  const week = rows.find((x) => x.place.id === camp.id);
  assert.equal(week.category, 'program');
  assert.equal(week.title, 'Camper');
  assert.equal(week.hoursPerWeek, 40);
  assert.equal(week.weeksPerYear, 1);
  assert.equal(week.timing, 'break');
  assert.deepEqual(ta.gradesFor(week.years, 2028).grades, [11], 'the summer before junior year counts as grade 11');
  assert.equal(ta.categoryOf('program').vmcas, 'Extracurricular Activities');

  // A vet school application asks for a weekly average over the whole date range instead.
  ta.saveEntry(s, { placeId: camp.id, date: '2025-07-14', endDate: '2025-07-18', minutes: 2400 }, NOW);
  const two = ta.activities(ta.summarize(s)).find((x) => x.place.id === camp.id);
  assert.equal(two.hoursPerWeek, 40, 'two camp weeks a year apart are still 40 hours a week');
  assert.equal(two.weeksPerYear, 1);
  assert.deepEqual(ta.gradesFor(two.years, 2028).grades, [10, 11]);
  const vet = ta.experiences(ta.summarize(s)).find((x) => x.place.id === camp.id);
  assert.equal(vet.minutes, 4800);
  assert.equal(ta.fmtWeekly(vet.weeklyMinutes), '1.5', '80 hours spread over the 53 weeks from the first camp to the second');
});
