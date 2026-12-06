// The PDF, built in Node with the same library file and fonts the app ships.
//   node --test tests/report.test.mjs
// Set VR_PDF_OUT to a folder to keep the PDFs for a look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as vr from '../core.js';
import { buildSample, SAMPLE_PROFILE } from '../sample.js';
import { buildReport, FONTS, pdfText } from '../report.js';

const { jsPDF } = createRequire(import.meta.url)('../vendor/jspdf.umd.min.js');
const fonts = Object.fromEntries(FONTS.map((f) => [f.file, readFileSync(new URL(`../fonts/${f.file}`, import.meta.url)).toString('base64')]));
const NOW = new Date(2026, 11, 6, 14, 0, 0);
const OUT = process.env.VR_PDF_OUT;

function build(state, options = {}, name = '') {
  const res = buildReport({ jsPDF, fonts, state, options, now: NOW });
  const bytes = Buffer.from(res.doc.output('arraybuffer'));
  if (OUT && name) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/${name}.pdf`, bytes);
  }
  return { ...res, bytes };
}
// The page streams of a PDF, unpacked, plus a count of the embedded font lookup tables.
function unpack(bytes) {
  const raw = bytes.toString('latin1');
  const streams = [];
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const chunk = bytes.subarray(start, raw.indexOf('endstream', start));
    try {
      streams.push(inflateSync(chunk).toString('latin1'));
    } catch {
      streams.push(chunk.toString('latin1'));
    }
  }
  const isMap = (s) => s.includes('begincmap');
  return { pages: streams.filter((s) => !isMap(s) && /\bBT\b/.test(s) && / Tf\b/.test(s) && /\bET\b/.test(s)), fontMaps: streams.filter(isMap).length };
}

function person() {
  const s = vr.emptyState();
  vr.setProfile(s, { name: 'Avery Lane', school: 'Pine Hollow High', gradYear: '2028', email: 'avery@example.com', statement: 'I want to practice mixed animal medicine.' }, NOW);
  const clinic = vr.savePlace(s, { name: 'Clinic', type: 'Veterinary clinic', city: 'Pine Hollow', region: 'MS', supervisor: { name: 'Dr. A', title: 'DVM', email: 'a@example.com' }, duties: 'Restraint and kennel care.' }, NOW).place;
  return { s, clinic };
}

test('the sample record builds: summary, places, the full log, highlights', () => {
  const state = buildSample(NOW);
  vr.setProfile(state, { ...SAMPLE_PROFILE, gradYear: '2028' }, NOW);
  const res = build(state, {}, 'sample-full');
  assert.equal(res.bytes.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(res.pages >= 8, `expected a long record, got ${res.pages} pages`);
  assert.ok(res.bytes.length < 600000, 'stays small enough to email');
  assert.match(res.fileName, /^Sample-experience-record-2026-12-06\.pdf$/, 'a record with sample data is named as a sample');
  assert.equal(res.summary.totalMinutes, state.entries.reduce((n, e) => n + e.minutes, 0));
  const { pages, fontMaps } = unpack(res.bytes);
  assert.equal(pages.length, res.pages, 'every page has text on it');
  assert.equal(fontMaps, 4, 'all four fonts are embedded with their lookup tables');
});

test('leaving sections out makes a shorter record', () => {
  const state = buildSample(NOW);
  const full = build(state).pages;
  const noLog = build(state, { log: false }, 'sample-no-log').pages;
  const summary = build(state, { log: false, places: false, highlights: false }, 'sample-summary');
  assert.ok(noLog < full);
  assert.equal(summary.pages, 1, 'the summary alone is one page');
  const range = build(state, { from: '2026-09-01', to: '2026-12-06' }, 'sample-range');
  assert.ok(range.pages < full);
  assert.ok(range.summary.totalMinutes < build(state).summary.totalMinutes);
  assert.ok(range.summary.entries.every((e) => e.date >= '2026-09-01'));
});

test('a real record is named for the person and carries no sample stamp', () => {
  const { s, clinic } = person();
  vr.saveEntry(s, { placeId: clinic.id, date: '2026-12-01', minutes: 240, animals: ['small'], tasks: ['Lab work'], notes: 'Ran fecal floats.', highlight: true }, NOW);
  const res = build(s, {}, 'one-entry');
  assert.equal(res.fileName, 'Avery-Lane-experience-record-2026-12-06.pdf');
  const stamped = build(buildSample(NOW));
  const gstates = (b) => (b.toString('latin1').match(/\/ExtGState/g) || []).length;
  assert.ok(gstates(stamped.bytes) > 0, 'the sample stamp uses a see-through layer');
  assert.equal(gstates(res.bytes), 0, 'a real record has none');
});

test('an empty record and odd characters do not break the build', () => {
  const empty = build(vr.emptyState(), {}, 'empty');
  assert.equal(empty.pages, 1);
  const { s, clinic } = person();
  vr.setProfile(s, { name: 'Zoë Ñandú 🐄 O’Neil' }, NOW);
  vr.saveEntry(s, { placeId: clinic.id, date: '2026-12-01', minutes: 90, tasks: ['Hoof care 🐴'], notes: 'Tab\there, emoji 🩺, quotes “like this”, and a very long word: ' + 'x'.repeat(200) }, NOW);
  const res = build(s, {}, 'odd-characters');
  assert.ok(res.pages >= 2);
  assert.equal(pdfText('Zoë 🐄 O’Neil\tok'), 'Zoë O’Neil ok');
});

test('a long record switches the time chart to quarters, then years, and stays quick', () => {
  const { s, clinic } = person();
  let n = 0;
  for (let d = new Date(2019, 0, 5); d <= NOW; d = vr.addDays(d, 3)) {
    vr.saveEntry(s, { placeId: clinic.id, date: vr.ymd(d), minutes: 180 + (n % 3) * 60, animals: ['small'], tasks: ['Patient care', 'Lab work'], category: n % 5 === 0 ? 'animal' : 'vet' }, NOW);
    n += 1;
  }
  assert.ok(n > 900);
  assert.equal(vr.bucket(vr.summarize(s).byMonth).unit, 'year');
  const t0 = Date.now();
  const res = build(s, {}, 'eight-years');
  assert.ok(Date.now() - t0 < 15000, 'builds in a few seconds even with eight years of visits');
  assert.ok(res.pages > 20);
  const three = build(s, { from: '2023-06-01', to: '2026-12-06', log: false }, 'three-years');
  assert.equal(vr.bucket(three.summary.byMonth).unit, 'quarter');
});
