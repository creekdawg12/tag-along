// Vet Rounds core: the record, its rules and its sums.
// No browser code in here, so Node can test every rule.

export const VERSION = '1.0.0';
export const SCHEMA = 1;

// The six experience types follow the VMCAS application, in a fixed order.
// The order also fixes each type's color, so it never changes.
export const CATEGORIES = Object.freeze([
  { id: 'vet', name: 'Veterinary', vmcas: 'Veterinary Experience', blurb: 'A veterinarian supervised the work.', animals: true },
  { id: 'animal', name: 'Animal', vmcas: 'Animal Experience', blurb: 'Hands-on with animals, no veterinarian supervising.', animals: true },
  { id: 'research', name: 'Research', vmcas: 'Research', blurb: 'Lab or field research, including research with animals.', animals: true },
  { id: 'volunteer', name: 'Community service', vmcas: 'Volunteer', blurb: 'Volunteer work that is not with animals.', animals: false },
  { id: 'employment', name: 'Employment', vmcas: 'Employment', blurb: 'Paid work that is not with animals.', animals: false },
  { id: 'extracurricular', name: 'Extracurricular', vmcas: 'Extracurricular Activities', blurb: 'Clubs, teams, honor societies and leadership.', animals: false },
]);
const CATEGORY_IDS = CATEGORIES.map((c) => c.id);
export const categoryOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[1];

export const ANIMALS = Object.freeze([
  { id: 'small', name: 'Small animal', blurb: 'Dogs and cats' },
  { id: 'equine', name: 'Equine', blurb: 'Horses, mules, donkeys' },
  { id: 'food', name: 'Food animal', blurb: 'Cattle, swine, sheep, goats, poultry' },
  { id: 'exotic', name: 'Exotic and avian', blurb: 'Birds, reptiles, pocket pets' },
  { id: 'wildlife', name: 'Zoo and wildlife', blurb: '' },
  { id: 'lab', name: 'Lab animal', blurb: '' },
  { id: 'aquatic', name: 'Aquatic', blurb: '' },
]);
const ANIMAL_IDS = ANIMALS.map((a) => a.id);
export const animalOf = (id) => ANIMALS.find((a) => a.id === id);

export const PLACE_TYPES = Object.freeze([
  { name: 'Veterinary clinic', category: 'vet' },
  { name: 'Animal shelter or rescue', category: 'animal' },
  { name: 'Farm or ranch', category: 'animal' },
  { name: 'Stable or barn', category: 'animal' },
  { name: 'Zoo, aquarium or wildlife center', category: 'animal' },
  { name: 'Research lab', category: 'research' },
  { name: 'Community organization', category: 'volunteer' },
  { name: 'School or club', category: 'extracurricular' },
  { name: 'Business', category: 'employment' },
  { name: 'Other', category: 'animal' },
]);

export const RECOGNITION = Object.freeze([
  ['volunteer', 'Volunteer'],
  ['paid', 'Paid'],
  ['credit', 'School credit'],
]);

export const TASKS = Object.freeze({
  vet: ['Observed exams', 'Observed surgery', 'Animal restraint', 'Patient care', 'Vaccines and treatments', 'Lab work', 'Imaging', 'Dentistry', 'Anesthesia monitoring', 'Client communication', 'Pharmacy and inventory', 'Farm calls', 'Emergency care', 'Cleaning and sanitation', 'Records and front desk'],
  animal: ['Feeding and watering', 'Cleaning enclosures', 'Walking and exercise', 'Grooming', 'Handling and restraint', 'Training and socialization', 'Adoption events', 'Intake and records', 'Giving medication', 'Herd work', 'Milking', 'Showing livestock', 'Riding and groundwork', 'Foster care', 'Transport'],
  research: ['Data collection', 'Lab techniques', 'Animal care', 'Data analysis', 'Literature review', 'Presenting results'],
  volunteer: ['Event support', 'Fundraising', 'Tutoring and mentoring', 'Food distribution', 'Cleanup and repair', 'Organizing volunteers'],
  employment: ['Customer service', 'Cash handling', 'Stocking and inventory', 'Training others', 'Opening and closing'],
  extracurricular: ['Meeting', 'Leadership role', 'Competition', 'Community project', 'Practice or rehearsal'],
});

// Mississippi State's Early Entry Program asks for 480 supervised veterinary hours,
// so that is the starting goal. It is a setting, not a rule.
export const DEFAULT_GOALS = Object.freeze({ vet: 480 });
export const SAMPLE_NAME = 'Sample Student'; // the made-up profile that rides with the sample data
export const LIMITS = Object.freeze({ name: 80, short: 60, notes: 2000, duties: 600, statement: 320, tasks: 20, dayMinutes: 1440 });

// ---------- dates and numbers ----------

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86400000;

export const pad2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => new Date(d).toISOString();
export const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const monthKey = (s) => String(s).slice(0, 7);
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}
// Whole days from one date string to another, counting both ends.
export function daysInclusive(from, to) {
  const a = parseYmd(from);
  const b = parseYmd(to);
  if (!a || !b) return 0;
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS) + 1;
}
export const weeksInclusive = (from, to) => Math.max(1, Math.ceil(daysInclusive(from, to) / 7));

export function fmtDate(s, { year = true, weekday = false } = {}) {
  const d = parseYmd(s);
  if (!d) return '';
  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}${year ? `, ${d.getFullYear()}` : ''}`;
  return weekday ? `${DAYS[d.getDay()]}, ${base}` : base;
}
export function fmtMonth(ym, { long = false } = {}) {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m) return '';
  return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`;
}
// "Mar 2025 to Dec 2026", or one month when both ends match.
export function fmtSpan(from, to) {
  if (!from || !to) return '';
  const a = fmtMonth(monthKey(from));
  const b = fmtMonth(monthKey(to));
  return a === b ? a : `${a} to ${b}`;
}
export function fmtDateSpan(from, to) {
  if (!from || !to) return '';
  if (from === to) return fmtDate(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${fmtDate(from, { year: !sameYear })} to ${fmtDate(to)}`;
}
// Minutes to hours for display: 210 -> "3.5", 60 -> "1", 72000 -> "1,200".
export function fmtHours(minutes) {
  const h = Math.round(((Number(minutes) || 0) / 60) * 100) / 100;
  const [whole, frac] = h.toFixed(2).split('.');
  const lead = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const tail = frac.replace(/0+$/, '');
  return tail ? `${lead}.${tail}` : lead;
}
export const hoursWord = (minutes) => `${fmtHours(minutes)} ${minutes === 60 ? 'hour' : 'hours'}`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function fmtClock(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
}
export function fmtStamp(isoText) {
  const d = new Date(isoText);
  if (Number.isNaN(d.getTime())) return '';
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
const validClock = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));
// Minutes from a start time to an end time. An end before the start means past midnight.
export function minutesBetween(start, end) {
  if (!validClock(start) || !validClock(end)) return 0;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 1440;
  return diff;
}
export const roundMinutes = (minutes, step) => (step > 1 ? Math.max(step, Math.round(minutes / step) * step) : Math.max(1, Math.round(minutes)));

let idCount = 0;
export function newId(now = new Date()) {
  idCount = (idCount + 1) % 1296;
  return `${now.getTime().toString(36)}${idCount.toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- the record ----------

const blankProfile = () => ({ name: '', school: '', gradYear: '', email: '', phone: '', statement: '', updatedAt: '' });
const blankSettings = () => ({ goals: { ...DEFAULT_GOALS }, roundTo: 15, customTasks: [], updatedAt: '' });
const blankTimer = () => ({ placeId: '', startedAt: '', updatedAt: '' });

export function emptyState() {
  return { schema: SCHEMA, profile: blankProfile(), settings: blankSettings(), places: [], entries: [], signoffs: [], timer: blankTimer() };
}

const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const longText = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const stampOf = (x) => Date.parse(x && x.updatedAt) || 0;
export const live = (list) => list.filter((x) => !x.deleted);

function cleanGoals(raw) {
  const goals = {};
  for (const id of CATEGORY_IDS) {
    const n = Math.round(Number(raw && raw[id]));
    if (Number.isFinite(n) && n > 0) goals[id] = Math.min(n, 20000);
  }
  return goals;
}
function cleanCustomTasks(raw) {
  const seen = new Set();
  const out = [];
  for (const t of Array.isArray(raw) ? raw : []) {
    const name = text(t && t.name, LIMITS.short);
    const category = CATEGORY_IDS.includes(t && t.category) ? t.category : '';
    const key = `${category}|${name.toLowerCase()}`;
    if (!name || !category || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, category });
  }
  return out.slice(0, 120);
}
function cleanStrokes(raw) {
  const out = [];
  for (const s of Array.isArray(raw) ? raw : []) {
    if (!Array.isArray(s) || s.length < 2) continue;
    const pts = s.map((n) => Math.round(Math.min(1, Math.max(0, Number(n) || 0)) * 1000) / 1000);
    out.push(pts.length % 2 ? pts.slice(0, -1) : pts);
  }
  return out.slice(0, 200);
}
function tombstone(rec) {
  return { id: rec.id, deleted: true, updatedAt: rec.updatedAt, ...(rec.sample ? { sample: true } : {}) };
}
function cleanPlace(p) {
  if (!p || !p.id) return null;
  if (p.deleted) return tombstone(p);
  const sup = p.supervisor || {};
  return {
    id: String(p.id),
    name: text(p.name, LIMITS.name) || 'Unnamed place',
    type: PLACE_TYPES.some((t) => t.name === p.type) ? p.type : 'Other',
    city: text(p.city, LIMITS.short),
    region: text(p.region, 30),
    category: CATEGORY_IDS.includes(p.category) ? p.category : 'animal',
    role: text(p.role, LIMITS.name),
    recognition: RECOGNITION.some(([id]) => id === p.recognition) ? p.recognition : 'volunteer',
    supervisor: { name: text(sup.name, LIMITS.name), title: text(sup.title, LIMITS.name), email: text(sup.email, 120), phone: text(sup.phone, 40) },
    duties: longText(p.duties, LIMITS.duties),
    createdAt: p.createdAt || p.updatedAt || '',
    updatedAt: p.updatedAt || '',
    ...(p.sample ? { sample: true } : {}),
  };
}
function cleanTasks(raw) {
  const seen = new Set();
  const out = [];
  for (const t of Array.isArray(raw) ? raw : []) {
    const name = text(t, LIMITS.short);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out.slice(0, LIMITS.tasks);
}
function cleanEntry(e) {
  if (!e || !e.id) return null;
  if (e.deleted) return tombstone(e);
  const minutes = Math.round(Number(e.minutes));
  if (!parseYmd(e.date) || !(minutes > 0)) return null;
  return {
    id: String(e.id),
    date: e.date,
    start: validClock(e.start) ? e.start : '',
    end: validClock(e.end) ? e.end : '',
    minutes: Math.min(minutes, LIMITS.dayMinutes),
    placeId: String(e.placeId || ''),
    category: CATEGORY_IDS.includes(e.category) ? e.category : 'animal',
    animals: [...new Set((Array.isArray(e.animals) ? e.animals : []).filter((a) => ANIMAL_IDS.includes(a)))],
    tasks: cleanTasks(e.tasks),
    notes: longText(e.notes, LIMITS.notes),
    highlight: Boolean(e.highlight),
    createdAt: e.createdAt || e.updatedAt || '',
    updatedAt: e.updatedAt || '',
    ...(e.sample ? { sample: true } : {}),
  };
}
function cleanSignoff(s) {
  if (!s || !s.id) return null;
  if (s.deleted) return tombstone(s);
  const items = (Array.isArray(s.items) ? s.items : [])
    .filter((it) => it && it.id && parseYmd(it.date) && Number(it.minutes) > 0)
    .map((it) => ({ id: String(it.id), date: it.date, minutes: Math.round(Number(it.minutes)) }));
  if (!items.length) return null;
  return {
    id: String(s.id),
    placeId: String(s.placeId || ''),
    signer: text(s.signer, LIMITS.name),
    title: text(s.title, LIMITS.name),
    signedAt: s.signedAt || s.updatedAt || '',
    items,
    strokes: cleanStrokes(s.strokes),
    ratio: Math.min(8, Math.max(1, Number(s.ratio) || 3)),
    createdAt: s.createdAt || s.updatedAt || '',
    updatedAt: s.updatedAt || '',
    ...(s.sample ? { sample: true } : {}),
  };
}

// Whatever comes in (an old save, a backup file, the synced copy), hand back a well-formed record.
export function normalize(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  const p = raw.profile || {};
  s.profile = {
    name: text(p.name, LIMITS.name),
    school: text(p.school, LIMITS.name),
    gradYear: String(p.gradYear == null ? '' : p.gradYear).replace(/\D/g, '').slice(0, 4),
    email: text(p.email, 120),
    phone: text(p.phone, 40),
    statement: longText(p.statement, LIMITS.statement),
    updatedAt: p.updatedAt || '',
  };
  const st = raw.settings || {};
  s.settings = {
    goals: st.goals && typeof st.goals === 'object' ? cleanGoals(st.goals) : { ...DEFAULT_GOALS },
    roundTo: [1, 5, 15, 30].includes(Number(st.roundTo)) ? Number(st.roundTo) : 15,
    customTasks: cleanCustomTasks(st.customTasks),
    updatedAt: st.updatedAt || '',
  };
  const unique = (list, clean) => {
    const byId = new Map();
    for (const item of Array.isArray(list) ? list : []) {
      const c = clean(item);
      if (c && (!byId.has(c.id) || stampOf(c) >= stampOf(byId.get(c.id)))) byId.set(c.id, c);
    }
    return [...byId.values()];
  };
  s.places = unique(raw.places, cleanPlace);
  s.entries = unique(raw.entries, cleanEntry);
  s.signoffs = unique(raw.signoffs, cleanSignoff);
  const t = raw.timer || {};
  const started = Date.parse(t.startedAt);
  s.timer = t.placeId && Number.isFinite(started) ? { placeId: String(t.placeId), startedAt: iso(started), updatedAt: t.updatedAt || '' } : { ...blankTimer(), updatedAt: t.updatedAt || '' };
  return s;
}

export const serialize = (state) => `${JSON.stringify({ app: 'vet-rounds', ...normalize(state) }, null, 1)}\n`;

// Two copies of the record become one. Each place, entry and sign-off carries its own
// last-edited time, and the newest edit of each wins. Deleted items stay behind as
// markers so a delete on one device is not undone by an older copy on another.
export function merge(local, remote) {
  if (!remote) return { state: local, pushNeeded: true, pullChanged: false };
  let pushNeeded = false;
  let pullChanged = false;
  const mergeList = (a, b) => {
    const pairs = new Map();
    for (const r of b) pairs.set(r.id, { r });
    for (const l of a) pairs.set(l.id, { ...(pairs.get(l.id) || {}), l });
    const out = [];
    for (const { l, r } of pairs.values()) {
      if (l && !r) {
        out.push(l);
        pushNeeded = true;
      } else if (r && !l) {
        out.push(r);
        pullChanged = true;
      } else if (stampOf(l) > stampOf(r)) {
        out.push(l);
        pushNeeded = true;
      } else {
        out.push(r);
        if (stampOf(r) > stampOf(l)) pullChanged = true;
      }
    }
    return out;
  };
  const mergeOne = (l, r) => {
    if (stampOf(l) > stampOf(r)) {
      pushNeeded = true;
      return l;
    }
    if (stampOf(r) > stampOf(l)) pullChanged = true;
    return r;
  };
  const state = {
    schema: SCHEMA,
    profile: { ...mergeOne(local.profile, remote.profile) },
    settings: { ...mergeOne(local.settings, remote.settings) },
    places: mergeList(local.places, remote.places),
    entries: mergeList(local.entries, remote.entries),
    signoffs: mergeList(local.signoffs, remote.signoffs),
    timer: { ...mergeOne(local.timer, remote.timer) },
  };
  return { state, pushNeeded, pullChanged };
}

export const hasSample = (state) => [...state.places, ...state.entries, ...state.signoffs].some((x) => x.sample);
export const hasRealData = (state) => [...live(state.places), ...live(state.entries)].some((x) => !x.sample);
// Sample items never sync, so they can be dropped outright with no markers left behind.
export function clearSample(state) {
  state.places = state.places.filter((x) => !x.sample);
  state.entries = state.entries.filter((x) => !x.sample);
  state.signoffs = state.signoffs.filter((x) => !x.sample);
  if (state.timer.placeId && !state.places.some((p) => p.id === state.timer.placeId)) state.timer = blankTimer();
}

// ---------- changes ----------

const fail = (error) => ({ ok: false, error });
export const findPlace = (state, id) => state.places.find((p) => p.id === id && !p.deleted) || null;
export const findEntry = (state, id) => state.entries.find((e) => e.id === id && !e.deleted) || null;

export function setProfile(state, patch, now = new Date()) {
  state.profile = normalize({ profile: { ...state.profile, ...patch } }).profile;
  state.profile.updatedAt = iso(now);
  return { ok: true };
}
export function setSettings(state, patch, now = new Date()) {
  const next = { ...state.settings, ...patch };
  state.settings = normalize({ settings: next }).settings;
  state.settings.updatedAt = iso(now);
  return { ok: true };
}
export function rememberTask(state, name, category, now = new Date()) {
  const clean = text(name, LIMITS.short);
  if (!clean || !CATEGORY_IDS.includes(category)) return fail('name');
  const known = [...TASKS[category], ...state.settings.customTasks.filter((t) => t.category === category).map((t) => t.name)];
  const match = known.find((k) => k.toLowerCase() === clean.toLowerCase());
  if (match) return { ok: true, name: match };
  setSettings(state, { customTasks: [...state.settings.customTasks, { name: clean, category }] }, now);
  return { ok: true, name: clean };
}
export const tasksFor = (state, category) => [...(TASKS[category] || []), ...state.settings.customTasks.filter((t) => t.category === category).map((t) => t.name)];

export function savePlace(state, input, now = new Date()) {
  const name = text(input.name, LIMITS.name);
  if (!name) return fail('name');
  const stamp = iso(now);
  const existing = input.id ? findPlace(state, input.id) : null;
  if (input.id && !existing) return fail('missing');
  const type = PLACE_TYPES.find((t) => t.name === input.type) || PLACE_TYPES[PLACE_TYPES.length - 1];
  const place = cleanPlace({
    ...existing,
    ...input,
    id: existing ? existing.id : newId(now),
    createdAt: existing ? existing.createdAt : stamp,
    name,
    type: type.name,
    category: CATEGORY_IDS.includes(input.category) ? input.category : type.category,
    updatedAt: stamp,
  });
  if (existing) state.places[state.places.indexOf(existing)] = place;
  else state.places.push(place);
  return { ok: true, place };
}
export function removePlace(state, id, now = new Date()) {
  const place = findPlace(state, id);
  if (!place) return fail('missing');
  const stamp = iso(now);
  let removed = 0;
  state.entries = state.entries.map((e) => {
    if (e.deleted || e.placeId !== id) return e;
    removed += 1;
    return tombstone({ ...e, updatedAt: stamp });
  });
  state.signoffs = state.signoffs.map((s) => (s.deleted || s.placeId !== id ? s : tombstone({ ...s, updatedAt: stamp })));
  state.places[state.places.indexOf(place)] = tombstone({ ...place, updatedAt: stamp });
  if (state.timer.placeId === id) state.timer = { ...blankTimer(), updatedAt: stamp };
  return { ok: true, removed };
}

export function saveEntry(state, input, now = new Date()) {
  const place = findPlace(state, input.placeId);
  if (!place) return fail('place');
  if (!parseYmd(input.date)) return fail('date');
  if (input.date > ymd(now)) return fail('future');
  const minutes = Math.round(Number(input.minutes));
  if (!(minutes > 0)) return fail('minutes');
  if (minutes > LIMITS.dayMinutes) return fail('long');
  const stamp = iso(now);
  const existing = input.id ? findEntry(state, input.id) : null;
  if (input.id && !existing) return fail('missing');
  const entry = cleanEntry({
    ...existing,
    ...input,
    id: existing ? existing.id : newId(now),
    createdAt: existing ? existing.createdAt : stamp,
    minutes,
    category: CATEGORY_IDS.includes(input.category) ? input.category : place.category,
    updatedAt: stamp,
  });
  if (!categoryOf(entry.category).animals) entry.animals = [];
  if (existing) state.entries[state.entries.indexOf(existing)] = entry;
  else state.entries.push(entry);
  return { ok: true, entry };
}
export function removeEntry(state, id, now = new Date()) {
  const entry = findEntry(state, id);
  if (!entry) return fail('missing');
  state.entries[state.entries.indexOf(entry)] = tombstone({ ...entry, updatedAt: iso(now) });
  return { ok: true, entry };
}
// Puts back an entry that was just removed, for the Undo button.
export function restoreEntry(state, entry, now = new Date()) {
  const i = state.entries.findIndex((e) => e.id === entry.id);
  const back = { ...entry, updatedAt: iso(now) };
  if (i >= 0) state.entries[i] = back;
  else state.entries.push(back);
  return { ok: true };
}

// A sign-off keeps the date and length of every entry it covers, as they were when the
// supervisor signed. If an entry is changed later, it no longer matches and stops counting as signed.
export function addSignoff(state, input, now = new Date()) {
  const place = findPlace(state, input.placeId);
  if (!place) return fail('place');
  const signer = text(input.signer, LIMITS.name);
  if (!signer) return fail('signer');
  const strokes = cleanStrokes(input.strokes);
  if (strokes.reduce((n, s) => n + s.length / 2, 0) < 6) return fail('signature');
  const signed = signedIndex(state);
  const items = (input.entryIds || [])
    .map((id) => findEntry(state, id))
    .filter((e) => e && e.placeId === place.id && !signed.has(e.id))
    .map((e) => ({ id: e.id, date: e.date, minutes: e.minutes }));
  if (!items.length) return fail('entries');
  const stamp = iso(now);
  const signoff = cleanSignoff({ id: newId(now), placeId: place.id, signer, title: input.title, signedAt: stamp, items, strokes, ratio: input.ratio, createdAt: stamp, updatedAt: stamp, ...(input.sample ? { sample: true } : {}) });
  state.signoffs.push(signoff);
  return { ok: true, signoff, minutes: items.reduce((n, it) => n + it.minutes, 0) };
}
export function removeSignoff(state, id, now = new Date()) {
  const s = state.signoffs.find((x) => x.id === id && !x.deleted);
  if (!s) return fail('missing');
  state.signoffs[state.signoffs.indexOf(s)] = tombstone({ ...s, updatedAt: iso(now) });
  return { ok: true };
}
// Entry id -> the sign-off that still covers it.
export function signedIndex(state) {
  const byId = new Map(live(state.entries).map((e) => [e.id, e]));
  const out = new Map();
  for (const s of live(state.signoffs).sort((a, b) => String(a.signedAt).localeCompare(String(b.signedAt)))) {
    for (const it of s.items) {
      const e = byId.get(it.id);
      if (e && e.date === it.date && e.minutes === it.minutes && e.placeId === s.placeId) out.set(e.id, s);
    }
  }
  return out;
}
// True when an entry was signed once and has been changed since.
export function changedSinceSigned(state, entry, signed = signedIndex(state)) {
  return !signed.has(entry.id) && live(state.signoffs).some((s) => s.items.some((it) => it.id === entry.id));
}
// What a sign-off still vouches for: the minutes of its entries that have not changed.
export function signoffMinutes(state, signoff, signed = signedIndex(state)) {
  return signoff.items.reduce((n, it) => n + (signed.get(it.id) === signoff ? it.minutes : 0), 0);
}

export const timerOn = (state) => Boolean(state.timer && state.timer.placeId && state.timer.startedAt);
export function startTimer(state, placeId, now = new Date()) {
  if (!findPlace(state, placeId)) return fail('place');
  state.timer = { placeId, startedAt: iso(now), updatedAt: iso(now) };
  return { ok: true };
}
export function cancelTimer(state, now = new Date()) {
  state.timer = { ...blankTimer(), updatedAt: iso(now) };
  return { ok: true };
}
// The draft entry a running shift would make if it ended now. Nothing changes until the draft
// is saved, so closing the form by accident does not lose the shift.
export function timerDraft(state, now = new Date()) {
  if (!timerOn(state)) return null;
  const started = new Date(state.timer.startedAt);
  const raw = Math.max(0, Math.round((now.getTime() - started.getTime()) / 60000));
  const tooLong = raw > 16 * 60;
  return {
    placeId: state.timer.placeId,
    date: ymd(started),
    start: `${pad2(started.getHours())}:${pad2(started.getMinutes())}`,
    end: tooLong ? '' : `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
    minutes: tooLong ? 0 : roundMinutes(raw, state.settings.roundTo),
    tooLong,
  };
}
export function timerElapsed(state, now = new Date()) {
  if (!timerOn(state)) return '';
  const mins = Math.max(0, Math.floor((now.getTime() - Date.parse(state.timer.startedAt)) / 60000));
  return `${Math.floor(mins / 60)}:${pad2(mins % 60)}`;
}

// The most recent entry at a place, used to prefill the next one.
export function lastEntryAt(state, placeId) {
  return live(state.entries)
    .filter((e) => e.placeId === placeId)
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null;
}
export function placesByRecent(state) {
  const last = new Map();
  for (const e of live(state.entries)) if (!last.has(e.placeId) || e.date > last.get(e.placeId)) last.set(e.placeId, e.date);
  return live(state.places).sort((a, b) => String(last.get(b.id) || '').localeCompare(String(last.get(a.id) || '')) || a.name.localeCompare(b.name));
}

// ---------- sums ----------

const byDateAsc = (a, b) => a.date.localeCompare(b.date) || String(a.start).localeCompare(String(b.start)) || String(a.createdAt).localeCompare(String(b.createdAt));
const REMOVED_PLACE = Object.freeze({ id: '', name: 'Removed place', type: 'Other', city: '', region: '', category: 'animal', role: '', recognition: 'volunteer', supervisor: { name: '', title: '', email: '', phone: '' }, duties: '' });
export const placeLine = (p) => [p.city, p.region].filter(Boolean).join(', ');

export function summarize(state, { from = '', to = '', categories = null } = {}) {
  const places = new Map(live(state.places).map((p) => [p.id, p]));
  const signed = signedIndex(state);
  const entries = live(state.entries)
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to) && (!categories || categories.includes(e.category)))
    .sort(byDateAsc);

  const cat = new Map(CATEGORIES.map((c) => [c.id, { id: c.id, name: c.name, minutes: 0, sessions: 0, places: new Set() }]));
  const animal = new Map(ANIMALS.map((a) => [a.id, { id: a.id, name: a.name, minutes: 0, sessions: 0 }]));
  const month = new Map();
  const perPlace = new Map();
  const dates = new Set();
  let totalMinutes = 0;
  let signedMinutes = 0;

  for (const e of entries) {
    const place = places.get(e.placeId) || REMOVED_PLACE;
    const isSigned = signed.has(e.id);
    totalMinutes += e.minutes;
    if (isSigned) signedMinutes += e.minutes;
    dates.add(e.date);

    const c = cat.get(e.category);
    c.minutes += e.minutes;
    c.sessions += 1;
    c.places.add(place.id);

    for (const a of e.animals) {
      animal.get(a).minutes += e.minutes;
      animal.get(a).sessions += 1;
    }

    const ym = monthKey(e.date);
    if (!month.has(ym)) month.set(ym, { ym, total: 0, parts: {} });
    month.get(ym).total += e.minutes;
    month.get(ym).parts[e.category] = (month.get(ym).parts[e.category] || 0) + e.minutes;

    if (!perPlace.has(place.id)) perPlace.set(place.id, { place, minutes: 0, sessions: 0, first: e.date, last: e.date, signedMinutes: 0, parts: new Map(), animals: new Map(), tasks: new Map() });
    const pp = perPlace.get(place.id);
    pp.minutes += e.minutes;
    pp.sessions += 1;
    if (e.date < pp.first) pp.first = e.date;
    if (e.date > pp.last) pp.last = e.date;
    if (isSigned) pp.signedMinutes += e.minutes;
    if (!pp.parts.has(e.category)) pp.parts.set(e.category, { id: e.category, minutes: 0, sessions: 0, first: e.date, last: e.date, tasks: new Map(), animals: new Map() });
    const part = pp.parts.get(e.category);
    part.minutes += e.minutes;
    part.sessions += 1;
    if (e.date < part.first) part.first = e.date;
    if (e.date > part.last) part.last = e.date;
    for (const t of e.tasks) {
      pp.tasks.set(t, (pp.tasks.get(t) || 0) + 1);
      part.tasks.set(t, (part.tasks.get(t) || 0) + 1);
    }
    for (const a of e.animals) {
      pp.animals.set(a, (pp.animals.get(a) || 0) + e.minutes);
      part.animals.set(a, (part.animals.get(a) || 0) + e.minutes);
    }
  }

  const first = entries.length ? entries[0].date : '';
  const last = entries.length ? entries[entries.length - 1].date : '';
  const byMonth = [];
  if (first) {
    for (let ym = monthKey(first); ym <= monthKey(last); ym = addMonths(ym, 1)) byMonth.push(month.get(ym) || { ym, total: 0, parts: {} });
  }
  const ranked = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  const byPlace = [...perPlace.values()]
    .map((pp) => {
      const weeks = weeksInclusive(pp.first, pp.last);
      return {
        place: pp.place,
        minutes: pp.minutes,
        sessions: pp.sessions,
        first: pp.first,
        last: pp.last,
        weeks,
        weeklyMinutes: pp.minutes / weeks,
        signedMinutes: pp.signedMinutes,
        unsignedMinutes: pp.minutes - pp.signedMinutes,
        animals: ranked(pp.animals).map(([id]) => id),
        tasks: ranked(pp.tasks),
        parts: CATEGORIES.filter((c) => pp.parts.has(c.id)).map((c) => {
          const part = pp.parts.get(c.id);
          const w = weeksInclusive(part.first, part.last);
          return { id: c.id, minutes: part.minutes, sessions: part.sessions, first: part.first, last: part.last, weeks: w, weeklyMinutes: part.minutes / w, tasks: ranked(part.tasks), animals: ranked(part.animals).map(([id]) => id) };
        }),
      };
    })
    .sort((a, b) => b.minutes - a.minutes || a.place.name.localeCompare(b.place.name));

  const supervisors = new Set(byPlace.map((p) => p.place.supervisor.name.toLowerCase()).filter(Boolean));
  return {
    entries,
    signed,
    totalMinutes,
    signedMinutes,
    sessions: entries.length,
    days: dates.size,
    first,
    last,
    byCategory: CATEGORIES.map((c) => ({ id: c.id, name: c.name, minutes: cat.get(c.id).minutes, sessions: cat.get(c.id).sessions, places: cat.get(c.id).places.size })),
    byAnimal: [...animal.values()].filter((a) => a.minutes > 0).sort((a, b) => b.minutes - a.minutes),
    byMonth,
    byPlace,
    placeCount: byPlace.length,
    supervisorCount: supervisors.size,
    highlights: entries.filter((e) => e.highlight && e.notes).reverse(),
  };
}

// One row per place and experience type, the way an application asks for them.
// VMCAS wants hours split when one place covers two types, never counted twice.
export function experiences(summary) {
  const rows = [];
  for (const pp of summary.byPlace) {
    for (const part of pp.parts) {
      const tasks = part.tasks.slice(0, 8).map(([name]) => name);
      rows.push({
        key: `${pp.place.id}|${part.id}`,
        place: pp.place,
        category: part.id,
        title: pp.place.role || defaultRole(pp.place, part.id),
        first: part.first,
        last: part.last,
        minutes: part.minutes,
        sessions: part.sessions,
        weeks: part.weeks,
        weeklyMinutes: part.weeklyMinutes,
        animals: part.animals,
        tasks,
        description: pp.place.duties && pp.parts.length === 1 ? pp.place.duties : dutiesFromTasks(tasks),
      });
    }
  }
  const order = (id) => CATEGORY_IDS.indexOf(id);
  return rows.sort((a, b) => order(a.category) - order(b.category) || b.minutes - a.minutes);
}
function defaultRole(place, category) {
  if (category === 'employment') return 'Employee';
  if (category === 'extracurricular') return 'Member';
  if (category === 'research') return 'Research assistant';
  return place.recognition === 'paid' ? 'Assistant' : 'Volunteer';
}
export function dutiesFromTasks(tasks) {
  if (!tasks.length) return '';
  const lower = tasks.map((t, i) => (i ? t.charAt(0).toLowerCase() + t.slice(1) : t));
  return `${lower.length > 1 ? `${lower.slice(0, -1).join(', ')} and ${lower[lower.length - 1]}` : lower[0]}.`;
}

// Hours a week, to one decimal, the figure VMCAS asks for beside the dates.
export const fmtWeekly = (weeklyMinutes) => {
  const h = weeklyMinutes / 60;
  return h >= 10 ? String(Math.round(h)) : (Math.round(h * 10) / 10).toFixed(1).replace(/\.0$/, '');
};

export const weeklyWord = (weeklyMinutes) => `${fmtWeekly(weeklyMinutes)} ${fmtWeekly(weeklyMinutes) === '1' ? 'hour' : 'hours'}`;

// ---------- spreadsheet export ----------

const csvCell = (v) => {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(state) {
  const s = summarize(state);
  const places = new Map(live(state.places).map((p) => [p.id, p]));
  const head = ['Date', 'Start', 'End', 'Hours', 'Experience type', 'Place', 'City', 'State', 'Supervisor', 'Animal types', 'What I did', 'Notes', 'Highlight', 'Signed by', 'Signed on'];
  const rows = s.entries.map((e) => {
    const p = places.get(e.placeId) || REMOVED_PLACE;
    const so = s.signed.get(e.id);
    return [
      e.date,
      e.start,
      e.end,
      (Math.round((e.minutes / 60) * 100) / 100).toString(),
      categoryOf(e.category).name,
      p.name,
      p.city,
      p.region,
      p.supervisor.name,
      e.animals.map((a) => animalOf(a).name).join('; '),
      e.tasks.join('; '),
      e.notes,
      e.highlight ? 'Yes' : '',
      so ? so.signer : '',
      so ? String(so.signedAt).slice(0, 10) : '',
    ];
  });
  return `${[head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

// A safe file name from the person's name: "Avery Lane" -> "Avery-Lane".
export function fileStem(name) {
  const clean = String(name || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return clean || 'Vet-Rounds';
}

// Preset date ranges for the PDF.
export function rangeFor(preset, now = new Date()) {
  const today = ymd(now);
  if (preset === 'year') return { from: `${now.getFullYear()}-01-01`, to: today };
  if (preset === '12m') return { from: ymd(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() + 1)), to: today };
  return { from: '', to: '' };
}

// ---------- chart helpers, shared by the screen and the PDF ----------

// Columns for the time chart: months up to two years, then quarters, then years.
export function bucket(byMonth) {
  const monthItem = (m) => {
    const [yy, mm] = m.ym.split('-').map(Number);
    return { key: m.ym, label: MONTHS[mm - 1], mark: mm === 1 ? String(yy) : '', name: fmtMonth(m.ym), total: m.total, parts: { ...m.parts } };
  };
  if (byMonth.length <= 24) {
    const items = byMonth.map(monthItem);
    if (items.length && !items[0].mark) items[0].mark = byMonth[0].ym.slice(0, 4);
    return { unit: 'month', items };
  }
  const group = (keyOf, labelOf) => {
    const map = new Map();
    for (const m of byMonth) {
      const key = keyOf(m.ym);
      if (!map.has(key)) map.set(key, { key, ...labelOf(m.ym), total: 0, parts: {} });
      const g = map.get(key);
      g.total += m.total;
      for (const [id, v] of Object.entries(m.parts)) g.parts[id] = (g.parts[id] || 0) + v;
    }
    const items = [...map.values()];
    if (items.length && !items[0].mark) items[0].mark = byMonth[0].ym.slice(0, 4);
    return items;
  };
  const quarter = (ym) => Math.floor((Number(ym.slice(5, 7)) - 1) / 3) + 1;
  if (byMonth.length <= 72) {
    return { unit: 'quarter', items: group((ym) => `${ym.slice(0, 4)}-Q${quarter(ym)}`, (ym) => ({ label: `Q${quarter(ym)}`, mark: quarter(ym) === 1 ? ym.slice(0, 4) : '', name: `Q${quarter(ym)} ${ym.slice(0, 4)}` })) };
  }
  return { unit: 'year', items: group((ym) => ym.slice(0, 4), (ym) => ({ label: ym.slice(0, 4), mark: ' ', name: ym.slice(0, 4) })).map((g) => ({ ...g, mark: '' })) };
}

// The newest months for a time chart. A young log is padded on the left with empty months,
// so its first weeks do not show as one lonely bar.
export function recentMonths(byMonth, count = 12, min = 6) {
  const list = Number.isFinite(count) ? byMonth.slice(-count) : [...byMonth];
  if (!list.length) return list;
  while (list.length < min) list.unshift({ ym: addMonths(list[0].ym, -1), total: 0, parts: {} });
  return list;
}

// Round axis steps: at most five ticks, ending at or above the peak.
export function niceScale(peakHours) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  const step = steps.find((x) => peakHours / x <= 4) || 10000;
  const max = Math.max(step, Math.ceil(peakHours / step) * step);
  const ticks = [];
  for (let t = 0; t <= max; t += step) ticks.push(t);
  return { max, step, ticks };
}
