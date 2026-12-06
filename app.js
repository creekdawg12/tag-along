// Tag Along app: the screens, the copy kept on this device, and the sync.
// The rules and the sums live in core.js.
import * as ta from './core.js';
import { el, icon, filledStar, tag, toast, openSheet, confirmSheet, field, group, input, btn, linkBtn, choice, toggles, copyText, canShareFile, download } from './ui.js';

const DEFAULT_REPO = 'creekdawg12/tag-along-data';
const DEFAULT_PATH = 'log.json';
const API = 'https://api.github.com';
// GitHub fills in the token form from this link: name, one year, and Contents: Read and write.
const TOKEN_LINK =
  'https://github.com/settings/personal-access-tokens/new?name=Tag+Along&description=Tag+Along+app%3A+read+and+write+the+hours+log&expires_in=365&contents=write';
const KEY = { state: 'ta.state', cfg: 'ta.cfg', meta: 'ta.meta', ui: 'ta.ui' };
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const TOUCH = window.matchMedia('(pointer: coarse)').matches;

// ---------- storage ----------
// The record is kept twice on the device: in localStorage, which loads at once, and in
// IndexedDB as a spare. Every app on creekdawg12.github.io shares one storage area, so a
// second copy protects the log if another app ever clears the first.

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked. Keep running from memory; the spare copy still gets written.
  }
}

const hadLocal = load(KEY.state, null) !== null;
let state = ta.normalize(load(KEY.state, null));
const cfg = { repo: DEFAULT_REPO, path: DEFAULT_PATH, branch: 'main', token: '', ...load(KEY.cfg, {}) };
const meta = { rev: 0, dirty: false, lastSyncAt: null, problem: '', problemKind: '', lastBackupAt: null, ...load(KEY.meta, {}) };
const ui = { installHidden: false, backupSnoozedAt: null, ...load(KEY.ui, {}) };
let syncing = false;
let syncAgain = false;
let syncTimer = 0;

const spare = (() => {
  let opening = null;
  const open = () =>
    opening ||
    (opening = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open('tag-along', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    }));
  const run = (mode, work) =>
    open().then(
      (db) =>
        new Promise((resolve, reject) => {
          const req = work(db.transaction('kv', mode).objectStore('kv'));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        }),
    );
  return { get: (key) => run('readonly', (s) => s.get(key)), put: (key, value) => run('readwrite', (s) => s.put(value, key)) };
})();
let spareTimer = 0;
function spareSoon() {
  clearTimeout(spareTimer);
  spareTimer = setTimeout(() => {
    spare.put('copy', { rev: meta.rev, state, cfg: { ...cfg }, meta: { ...meta } }).catch(() => {});
  }, 400);
}

function persist() {
  meta.rev = (meta.rev || 0) + 1;
  meta.dirty = true;
  save(KEY.state, state);
  save(KEY.meta, meta);
  spareSoon();
}
function changed({ sync: wantSync = true } = {}) {
  persist();
  render();
  if (wantSync) queueSync();
}

// ---------- small helpers ----------

const ERR = {
  place: 'Pick a place first.',
  date: 'Pick the date.',
  future: 'That date is still ahead. Log hours after they happen.',
  minutes: 'Enter how many hours.',
  long: 'That is more than 24 hours a day.',
  name: 'Give it a name first.',
  signer: 'The supervisor needs to enter a name.',
  signature: 'The signature is missing.',
  entries: 'Pick at least one entry to sign.',
  range: 'The last day comes before the first.',
  missing: 'That item is no longer there.',
};
const firstName = () => state.profile.name.trim().split(/\s+/)[0] || '';
const possessive = (name) => (name ? `${name}${/s$/i.test(name) ? "'" : "'s"}` : 'Your');
const placeName = (id) => {
  const p = ta.findPlace(state, id);
  return p ? p.name : 'Removed place';
};
const key = (category, size = 14) => tag(category, '', size);
const sectionHead = (title, extra = null) => el('div', { class: 'section-head' }, el('h2', {}, title), extra);

function signatureSvg(s, height = 40) {
  const w = 100 * s.ratio;
  return el(
    'svg',
    { class: 'sig', viewBox: `0 0 ${w} 100`, width: Math.round(height * s.ratio), height, role: 'img', 'aria-label': `Signature of ${s.signer}` },
    s.strokes.map((pts) => {
      let d = '';
      for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : 'M'}${(pts[i] * w).toFixed(1)} ${(pts[i + 1] * 100).toFixed(1)}`;
      return el('path', { d });
    }),
  );
}

async function shareOrDownload(blob, name, title) {
  const file = new File([blob], name, { type: blob.type });
  if (TOUCH && canShareFile(file)) {
    try {
      await navigator.share({ files: [file], title });
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
    }
  }
  download(blob, name);
  return true;
}

// ---------- rows ----------

function entryRow(e, sum, { byDate = false } = {}) {
  const d = ta.parseYmd(e.date);
  const signed = sum.signed.has(e.id);
  const stale = !signed && ta.changedSinceSigned(state, e, sum.signed);
  const cat = ta.categoryOf(e.category);
  const stretch = e.endDate ? `${ta.daysInclusive(e.date, e.endDate)} days, through ${ta.fmtDate(e.endDate, { year: false })}` : '';
  const detail = [stretch, [cat.name, e.tasks.slice(0, 3).join(', ')].filter(Boolean).join(': ')].filter(Boolean).join('. ');
  return el(
    'li',
    {},
    el(
      'button',
      { class: 'entry', type: 'button', onclick: () => openEntry({ id: e.id }), 'aria-label': `${ta.fmtEntryDate(e)}, ${placeName(e.placeId)}, ${cat.name}, ${ta.hoursWord(e.minutes)}${signed ? ', signed off' : ''}` },
      el('span', { class: 'when' }, el('small', {}, ta.MONTHS[d.getMonth()]), el('b', {}, d.getDate())),
      el('span', { class: 'what' }, el('b', {}, byDate ? (e.endDate ? ta.fmtEntryDate(e) : `${ta.DAYS[d.getDay()]}, ${ta.fmtDate(e.date)}`) : placeName(e.placeId)), el('small', {}, detail)),
      el(
        'span',
        { class: 'marks' },
        e.highlight ? filledStar(15) : null,
        signed ? el('span', { class: 'signed', title: 'Signed off' }, icon('check', 15, 2.8)) : null,
        stale ? el('span', { class: 'stale', title: 'Changed since it was signed' }, icon('warn', 15, 2)) : null,
      ),
      tag(e.category, ta.fmtHours(e.minutes), 42),
    ),
  );
}

// ---------- home ----------

function welcome() {
  return el(
    'section',
    { class: 'welcome' },
    el('div', { class: 'welcome-tags', 'aria-hidden': 'true' }, tag('vet', '4', 64), tag('animal', '2.5', 64), tag('program', '8', 64), tag('volunteer', '3', 64)),
    el('h1', {}, 'Every hour, on the record'),
    el('p', { class: 'lede' }, 'Camp days, shadowing, service hours, clubs and jobs. Log each one in a few taps. Tag Along adds them up, collects supervisor signatures, and turns it all into a record you can hand to a counselor, a scholarship committee or a college.'),
    el('div', { class: 'actions' }, btn('Log your first hours', () => openEntry(), '', icon('plus', 20, 2.4)), cfg.token ? null : btn('Try it with sample data', loadSample, 'quiet')),
  );
}

function sampleBanner() {
  return el('section', { class: 'banner' }, el('p', {}, el('b', {}, 'Sample data is loaded.'), ' Nothing on these screens is real. Clear it before logging your own hours.'), btn('Clear sample data', clearSample, 'small'));
}

function shiftCard(now) {
  const started = new Date(state.timer.startedAt);
  return el(
    'section',
    { class: 'shift' },
    el('p', {}, 'Timer running at ', el('b', {}, placeName(state.timer.placeId))),
    el('p', { class: 'shift-time' }, el('b', { id: 'elapsed' }, ta.timerElapsed(state, now)), el('span', {}, ` since ${ta.fmtClock(`${ta.pad2(started.getHours())}:${ta.pad2(started.getMinutes())}`)}`)),
    el(
      'div',
      { class: 'actions' },
      btn('Stop and log it', endShift, 'light'),
      linkBtn('Discard', () =>
        confirmSheet({
          title: 'Discard this timer?',
          message: 'The running timer is thrown away and nothing is logged.',
          yes: 'Discard',
          danger: true,
          onYes: () => {
            ta.cancelTimer(state);
            changed();
          },
        }),
      ),
    ),
  );
}

function typesSection(sum) {
  const goals = state.settings.goals;
  const rows = sum.byCategory.filter((c) => c.minutes > 0 || goals[c.id]);
  const parts = sum.byCategory.filter((c) => c.minutes > 0);
  return el(
    'section',
    {},
    sectionHead('By experience type'),
    parts.length > 1
      ? el(
          'div',
          { class: 'split', role: 'img', 'aria-label': parts.map((c) => `${c.name} ${Math.round((c.minutes / sum.totalMinutes) * 100)}%`).join(', ') },
          parts.map((c) => el('i', { class: `c-${c.id}`, vars: { '--grow': String(c.minutes) } })),
        )
      : null,
    el(
      'ul',
      { class: 'types' },
      rows.map((c) => {
        const goal = goals[c.id] ? goals[c.id] * 60 : 0;
        const pct = goal ? Math.min(100, Math.round((c.minutes / goal) * 100)) : 0;
        return el(
          'li',
          {},
          key(c.id, 22),
          el('span', { class: 'type-name' }, el('b', {}, c.name), el('small', {}, c.sessions ? `${ta.plural(c.sessions, 'entry', 'entries')} at ${ta.plural(c.places, 'place')}` : 'Nothing logged yet')),
          el('span', { class: 'type-num' }, el('b', {}, ta.fmtHours(c.minutes)), el('small', {}, goal ? `of ${ta.fmtHours(goal)}` : c.minutes === 60 ? 'hour' : 'hours')),
          goal
            ? el('div', { class: `meter c-${c.id}`, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': goals[c.id], 'aria-valuenow': Math.round(c.minutes / 60), 'aria-label': `${c.name} goal` }, el('i', { vars: { '--w': `${pct}%` } }))
            : null,
          goal ? el('small', { class: 'meter-note' }, c.minutes >= goal ? 'Goal reached' : `${pct}% of the goal, ${ta.hoursWord(goal - c.minutes)} to go`) : null,
        );
      }),
    ),
  );
}

const topRound = (x, y, w, h, r) => {
  const q = Math.min(r, w / 2, h);
  return `M${x} ${y + h}V${y + q}Q${x} ${y} ${x + q} ${y}H${x + w - q}Q${x + w} ${y} ${x + w} ${y + q}V${y + h}Z`;
};

function monthChart(sum) {
  const series = ta.bucket(ta.recentMonths(sum.byMonth, 12, 6));
  const items = series.items;
  const cats = ta.CATEGORIES.filter((c) => items.some((m) => m.parts[c.id] > 0));
  const VW = 360;
  const top = 8;
  const plotH = 132;
  const axisW = 30;
  const bottomH = 32;
  const scale = ta.niceScale(Math.max(...items.map((m) => m.total), 60) / 60);
  const slot = (VW - axisW) / items.length;
  const cw = Math.min(24, slot * 0.62);
  const yOf = (hours) => top + plotH - (hours / scale.max) * plotH;
  const readout = el('div', { class: 'readout', 'aria-live': 'polite' });
  const cols = [];
  const show = (i) => {
    cols.forEach((g, k) => g.classList.toggle('on', k === i));
    const m = items[i];
    readout.replaceChildren(
      el('p', {}, el('b', {}, ta.hoursWord(m.total)), ` in ${m.name}`),
      el('ul', {}, cats.map((c) => el('li', {}, key(c.id, 13), el('b', {}, ta.fmtHours(m.parts[c.id] || 0)), ` ${c.name}`))),
    );
  };
  const chart = el(
    'svg',
    { class: 'chart', viewBox: `0 0 ${VW} ${top + plotH + bottomH}`, role: 'group', 'aria-label': `Hours by ${series.unit}, stacked by experience type` },
    scale.ticks.map((t) => [el('line', { class: t ? 'grid' : 'base', x1: axisW, x2: VW, y1: yOf(t), y2: yOf(t) }), el('text', { class: 'axis', x: axisW - 6, y: yOf(t) + 3.5, 'text-anchor': 'end' }, t)]),
    items.map((m, i) => {
      const x = axisW + i * slot + (slot - cw) / 2;
      let base = top + plotH;
      const stack = cats.filter((c) => m.parts[c.id] > 0);
      const segs = stack.map((c, k) => {
        const h = (m.parts[c.id] / 60 / scale.max) * plotH;
        const yTop = base - h;
        base = yTop;
        const hh = Math.max(1, h - (k > 0 && h > 3 ? 2 : 0));
        return k === stack.length - 1 ? el('path', { class: `seg c-${c.id}`, d: topRound(x, yTop, cw, hh, 4) }) : el('rect', { class: `seg c-${c.id}`, x, y: yTop, width: cw, height: hh });
      });
      const said = `${m.name}: ${ta.hoursWord(m.total)}${stack.length ? `. ${stack.map((c) => `${c.name} ${ta.fmtHours(m.parts[c.id])}`).join(', ')}` : ''}`;
      const g = el(
        'g',
        { class: 'col', tabindex: 0, role: 'img', 'aria-label': said, onpointerenter: () => show(i), onfocus: () => show(i), onclick: () => show(i) },
        el('rect', { class: 'hit', x: axisW + i * slot, y: top, width: slot, height: plotH + bottomH }),
        segs,
        el('text', { class: 'axis', x: x + cw / 2, y: top + plotH + 14, 'text-anchor': 'middle' }, m.label),
        m.mark ? el('text', { class: 'axis', x: x + cw / 2, y: top + plotH + 26, 'text-anchor': 'middle' }, m.mark) : null,
      );
      cols.push(g);
      return g;
    }),
  );
  show(items.length - 1);
  const table = el(
    'details',
    { class: 'tableview' },
    el('summary', {}, 'Show as a table'),
    el(
      'div',
      { class: 'scroll' },
      el(
        'table',
        {},
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Month'), cats.map((c) => el('th', { scope: 'col' }, c.name)), el('th', { scope: 'col' }, 'Total'))),
        el('tbody', {}, items.map((m) => el('tr', {}, el('th', { scope: 'row' }, m.name), cats.map((c) => el('td', {}, ta.fmtHours(m.parts[c.id] || 0))), el('td', {}, el('b', {}, ta.fmtHours(m.total)))))),
      ),
    ),
  );
  return el('section', {}, sectionHead(`Hours by ${series.unit}`, sum.byMonth.length > 12 ? el('small', {}, 'Last 12 months') : null), el('figure', { class: 'figure' }, chart, readout), table);
}

function animalsSection(sum) {
  if (!sum.byAnimal.length) return null;
  const max = sum.byAnimal[0].minutes;
  return el(
    'section',
    {},
    sectionHead('Animal types'),
    el(
      'ul',
      { class: 'bars' },
      sum.byAnimal.map((a) => el('li', {}, el('span', { class: 'bar-name' }, a.name), el('span', { class: 'bar-track' }, el('i', { vars: { '--f': (a.minutes / max).toFixed(3) } }), el('b', {}, ta.fmtHours(a.minutes))))),
    ),
    el('p', { class: 'fine' }, 'Hours of every entry that involved the animal type. An entry can count toward more than one.'),
  );
}

function unsignedSection(sum) {
  const waiting = sum.byPlace.filter((p) => p.unsignedMinutes > 0 && p.place.id).slice(0, 4);
  if (!waiting.length || sum.totalMinutes === 0) return null;
  return el(
    'section',
    {},
    sectionHead('Waiting for a signature'),
    el(
      'ul',
      { class: 'rows' },
      waiting.map((p) =>
        el(
          'li',
          {},
          el(
            'button',
            { class: 'row', type: 'button', onclick: () => openSignoff(p.place.id) },
            el('span', { class: 'row-main' }, el('b', {}, p.place.name), el('small', {}, `${ta.hoursWord(p.unsignedMinutes)} not signed yet`)),
            el('span', { class: 'row-act' }, icon('pen', 20), 'Get it signed'),
          ),
        ),
      ),
    ),
    el('p', { class: 'fine' }, 'Hand the phone to your supervisor. They check the entries and sign with a finger.'),
  );
}

function backupNudge(sum) {
  if (cfg.token || ta.hasSample(state) || sum.sessions < 5) return null;
  const last = Math.max(Date.parse(meta.lastBackupAt) || 0, Date.parse(ui.backupSnoozedAt) || 0);
  if (Date.now() - last < 21 * 86400000) return null;
  return el(
    'section',
    { class: 'banner' },
    el('p', {}, el('b', {}, 'These hours live only on this device.'), ' Save a backup file now and then, or turn on sync so a lost phone does not take the log with it.'),
    el(
      'div',
      { class: 'actions' },
      btn('Save a backup', saveBackup, 'small'),
      btn('Set up sync', openSync, 'small quiet'),
      linkBtn('Later', () => {
        ui.backupSnoozedAt = new Date().toISOString();
        save(KEY.ui, ui);
        render();
      }),
    ),
  );
}

function installHint() {
  if (!IOS || STANDALONE || ui.installHidden) return null;
  return el(
    'section',
    { class: 'banner' },
    el('p', {}, el('b', {}, 'Add Tag Along to your home screen.'), ' Tap the Share button in Safari, then Add to Home Screen. It opens like an app, and Safari stops clearing its data after a week away.'),
    linkBtn('Got it', () => {
      ui.installHidden = true;
      save(KEY.ui, ui);
      render();
    }),
  );
}

function homeView(sum, now) {
  if (!sum.sessions && !ta.live(state.places).length) return [welcome(), installHint()];
  const name = firstName();
  const recent = [...sum.entries].reverse().slice(0, 4);
  return [
    ta.hasSample(state) ? sampleBanner() : null,
    ta.timerOn(state) ? shiftCard(now) : null,
    el(
      'section',
      { class: 'hero' },
      el('h1', { class: 'hero-figure' }, el('b', {}, ta.fmtHours(sum.totalMinutes)), el('span', {}, sum.totalMinutes === 60 ? ' hour' : ' hours')),
      el(
        'p',
        { class: 'hero-sub' },
        sum.sessions ? `${name ? `${possessive(name)} record: ` : ''}${ta.plural(sum.sessions, 'entry', 'entries')} at ${ta.plural(sum.placeCount, 'place')} since ${ta.fmtMonth(ta.monthKey(sum.first))}` : 'Nothing logged yet. Your first entry starts the record.',
      ),
      el('div', { class: 'actions' }, btn('Log hours', () => openEntry(), '', icon('plus', 20, 2.4)), ta.timerOn(state) ? null : btn('Start a timer', startShift, 'quiet', icon('clock', 20))),
    ),
    sum.sessions ? typesSection(sum) : null,
    sum.sessions ? monthChart(sum) : null,
    animalsSection(sum),
    unsignedSection(sum),
    recent.length ? el('section', {}, sectionHead('Latest entries', el('a', { class: 'link', href: '#/log' }, 'See the whole log')), el('ul', { class: 'entries' }, recent.map((e) => entryRow(e, sum)))) : null,
    backupNudge(sum),
    installHint(),
  ];
}

// ---------- log ----------

const logUi = { cat: 'all', q: '', limit: 150 };

function logView(sum) {
  const list = el('div', { class: 'log-list' });
  const fillList = () => {
    const q = logUi.q.trim().toLowerCase();
    const all = [...sum.entries].reverse().filter((e) => {
      if (logUi.cat !== 'all' && e.category !== logUi.cat) return false;
      if (!q) return true;
      return [placeName(e.placeId), e.notes, e.tasks.join(' '), ta.categoryOf(e.category).name, ta.fmtDate(e.date)].join(' ').toLowerCase().includes(q);
    });
    if (!all.length) {
      list.replaceChildren(el('p', { class: 'empty' }, sum.sessions ? 'Nothing matches. Clear the search or pick another type.' : 'Nothing here yet. Log hours and they show up here, newest first.'));
      return;
    }
    const shown = all.slice(0, logUi.limit);
    const groups = new Map();
    for (const e of shown) {
      const ym = ta.monthKey(e.date);
      if (!groups.has(ym)) groups.set(ym, []);
      groups.get(ym).push(e);
    }
    const monthTotal = (ym) => all.filter((e) => ta.monthKey(e.date) === ym).reduce((n, e) => n + e.minutes, 0);
    list.replaceChildren(
      el('p', { class: 'fine count' }, `${ta.plural(all.length, 'entry', 'entries')}, ${ta.hoursWord(all.reduce((n, e) => n + e.minutes, 0))}`),
      ...[...groups.entries()].map(([ym, rows]) => el('section', { class: 'month' }, el('h2', {}, ta.fmtMonth(ym, { long: true }), el('small', {}, ta.hoursWord(monthTotal(ym)))), el('ul', { class: 'entries' }, rows.map((e) => entryRow(e, sum))))),
      all.length > shown.length
        ? btn(`Show ${Math.min(200, all.length - shown.length)} older entries`, () => {
            logUi.limit += 200;
            fillList();
          }, 'quiet wide')
        : null,
    );
  };
  const used = sum.byCategory.filter((c) => c.minutes > 0);
  const search = input({ type: 'search', placeholder: 'Search places, tasks and notes', value: logUi.q, 'aria-label': 'Search the log', enterkeyhint: 'search' });
  search.addEventListener('input', () => {
    logUi.q = search.value;
    fillList();
  });
  fillList();
  return [
    el('div', { class: 'view-head' }, el('h1', {}, 'Log'), btn('Log hours', () => openEntry(), 'small', icon('plus', 18, 2.4))),
    sum.sessions
      ? el(
          'div',
          { class: 'filters' },
          el('label', { class: 'searchbox' }, icon('search', 18), search),
          used.length > 1
            ? choice('log-type', [['all', 'All'], ...used.map((c) => [c.id, c.name, key(c.id, 13)])], logUi.cat, (v) => {
                logUi.cat = v;
                fillList();
              })
            : null,
        )
      : null,
    list,
  ];
}

// ---------- places ----------

function placesView(sum) {
  const totals = new Map(sum.byPlace.map((p) => [p.place.id, p]));
  const places = ta.placesByRecent(state);
  return [
    el('div', { class: 'view-head' }, el('h1', {}, 'Places'), btn('Add a place', () => openPlace(), 'small', icon('plus', 18, 2.4))),
    places.length
      ? el(
          'ul',
          { class: 'rows' },
          places.map((p) => {
            const t = totals.get(p.id);
            return el(
              'li',
              {},
              el(
                'a',
                { class: 'row', href: `#/places/${p.id}` },
                key(p.category, 22),
                el('span', { class: 'row-main' }, el('b', {}, p.name), el('small', {}, [p.type, ta.placeLine(p)].filter(Boolean).join(', '))),
                el('span', { class: 'row-num' }, el('b', {}, t ? ta.fmtHours(t.minutes) : '0'), el('small', {}, t ? ta.plural(t.sessions, 'entry', 'entries') : 'no entries')),
                icon('chevron', 18),
              ),
            );
          }),
        )
      : el('p', { class: 'empty' }, 'A place is anywhere you put in hours: a clinic, a shelter, a camp, a club, a job. Add one and its supervisor, and logging hours there takes three taps.'),
  ];
}

function placeView(id, sum, now) {
  const p = ta.findPlace(state, id);
  if (!p) return [el('p', { class: 'empty' }, 'That place is no longer here.'), el('a', { class: 'link', href: '#/places' }, 'Back to places')];
  const t = sum.byPlace.find((x) => x.place.id === id);
  const entries = sum.entries.filter((e) => e.placeId === id).reverse();
  const signoffs = ta
    .live(state.signoffs)
    .filter((s) => s.placeId === id)
    .sort((a, b) => String(b.signedAt).localeCompare(String(a.signedAt)));
  const sup = p.supervisor;
  return [
    el('a', { class: 'backlink', href: '#/places' }, icon('back', 18), 'Places'),
    el('div', { class: 'view-head' }, el('h1', {}, p.name), btn('Edit', () => openPlace({ id }), 'small quiet', icon('pencil', 17))),
    el(
      'p',
      { class: 'hero-sub' },
      [p.type, ta.placeLine(p), p.role].filter(Boolean).join(', '),
      ta.placeLine(p) ? [' ', el('a', { class: 'maplink', href: `https://maps.apple.com/?q=${encodeURIComponent([p.name.replace(/\s*\(sample\)$/, ''), ta.placeLine(p)].join(', '))}`, target: '_blank', rel: 'noopener' }, 'Map')] : null,
    ),
    t
      ? el(
          'ul',
          { class: 'place-parts' },
          t.parts.map((part) => el('li', {}, tag(part.id, ta.fmtHours(part.minutes), 46), el('span', {}, el('b', {}, ta.categoryOf(part.id).name), el('small', {}, `${ta.plural(part.sessions, 'entry', 'entries')}, about ${ta.weeklyWord(part.activeWeeklyMinutes)} a week in ${ta.plural(part.activeWeeks, 'week')}`), el('small', {}, ta.fmtDateSpan(part.first, part.last))))),
        )
      : el('p', { class: 'empty' }, 'Nothing logged here yet.'),
    el('div', { class: 'actions' }, btn('Log hours', () => openEntry({ draft: { placeId: id } }), '', icon('plus', 20, 2.4)), ta.timerOn(state) ? null : btn('Start a timer', () => beginShift(id), 'quiet', icon('clock', 20))),
    el(
      'section',
      {},
      sectionHead('Supervisor'),
      sup.name
        ? el(
            'p',
            { class: 'contact' },
            el('b', {}, sup.name),
            sup.title ? el('span', {}, sup.title) : null,
            sup.email ? el('a', { href: `mailto:${sup.email}` }, sup.email) : null,
            sup.phone ? el('a', { href: `tel:${sup.phone.replace(/[^\d+]/g, '')}` }, sup.phone) : null,
          )
        : el('p', { class: 'empty' }, 'No supervisor yet. Applications ask for someone who can confirm your hours, so add a name and a way to reach them.'),
    ),
    el(
      'section',
      {},
      sectionHead('Sign-offs'),
      t && t.unsignedMinutes > 0 ? el('div', { class: 'banner plain' }, el('p', {}, el('b', {}, ta.hoursWord(t.unsignedMinutes)), ' here are not signed yet.'), btn('Get them signed', () => openSignoff(id), 'small', icon('pen', 18))) : null,
      signoffs.length
        ? el(
            'ul',
            { class: 'signoffs' },
            signoffs.map((s) => {
              const minutes = ta.signoffMinutes(state, s, sum.signed);
              return el(
                'li',
                {},
                signatureSvg(s, 40),
                el('span', {}, el('b', {}, [s.signer, s.title].filter(Boolean).join(', ')), el('small', {}, `${ta.fmtStamp(s.signedAt)}, ${ta.hoursWord(minutes)}${minutes < s.items.reduce((n, it) => n + it.minutes, 0) ? ' still standing' : ''}`)),
                el(
                  'button',
                  {
                    class: 'iconbtn',
                    type: 'button',
                    'aria-label': 'Remove this sign-off',
                    onclick: () =>
                      confirmSheet({
                        title: 'Remove this sign-off?',
                        message: `The entries ${s.signer} signed go back to unsigned. The entries themselves stay.`,
                        yes: 'Remove',
                        danger: true,
                        onYes: () => {
                          ta.removeSignoff(state, s.id);
                          changed();
                        },
                      }),
                  },
                  icon('trash', 18),
                ),
              );
            }),
          )
        : t && t.unsignedMinutes > 0
          ? null
          : el('p', { class: 'empty' }, 'Signatures show up here once a supervisor signs for your hours.'),
    ),
    entries.length ? el('section', {}, sectionHead('Entries', el('small', {}, ta.hoursWord(t.minutes))), el('ul', { class: 'entries' }, entries.slice(0, 200).map((e) => entryRow(e, sum, { byDate: true })))) : null,
  ];
}

// ---------- share ----------

const pdfUi = { preset: 'all', from: '', to: '', places: true, log: true, notes: true, highlights: true, contacts: true, signatures: true, busy: false, error: '', result: null };
let pdfKit = null;

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
// The PDF library and its fonts load the first time a PDF is asked for, not at startup.
function loadPdfKit() {
  if (!pdfKit) {
    pdfKit = (async () => {
      if (!window.jspdf) {
        await new Promise((resolve, reject) => {
          const s = el('script', { src: 'vendor/jspdf.umd.min.js' });
          s.addEventListener('load', resolve);
          s.addEventListener('error', () => reject(new Error('script')));
          document.head.append(s);
        });
      }
      const report = await import('./report.js');
      const fonts = {};
      await Promise.all(
        report.FONTS.map(async (f) => {
          const res = await fetch(`fonts/${f.file}`);
          if (!res.ok) throw new Error('font');
          fonts[f.file] = toBase64(new Uint8Array(await res.arrayBuffer()));
        }),
      );
      return { jsPDF: window.jspdf.jsPDF, report, fonts };
    })().catch((err) => {
      pdfKit = null;
      throw err;
    });
  }
  return pdfKit;
}
async function makePdf() {
  if (pdfUi.busy) return;
  pdfUi.busy = true;
  pdfUi.error = '';
  render();
  try {
    const kit = await loadPdfKit();
    const now = new Date();
    const range = pdfUi.preset === 'custom' ? { from: pdfUi.from, to: pdfUi.to } : ta.rangeFor(pdfUi.preset, now);
    const { doc, pages, fileName } = kit.report.buildReport({
      jsPDF: kit.jsPDF,
      fonts: kit.fonts,
      state,
      now,
      options: { ...range, places: pdfUi.places, log: pdfUi.log, notes: pdfUi.notes, highlights: pdfUi.highlights, contacts: pdfUi.contacts, signatures: pdfUi.signatures },
    });
    const blob = doc.output('blob');
    if (pdfUi.result) URL.revokeObjectURL(pdfUi.result.url);
    pdfUi.result = { blob, url: URL.createObjectURL(blob), fileName, pages, rev: meta.rev, file: new File([blob], fileName, { type: 'application/pdf' }) };
  } catch {
    pdfUi.error = 'The PDF could not be built. Check the connection and try again.';
  }
  pdfUi.busy = false;
  render();
}

function pdfSection(sum) {
  const r = pdfUi.result && pdfUi.result.rev === meta.rev ? pdfUi.result : null;
  const check = (prop, label) => {
    const box = el('input', { type: 'checkbox', checked: pdfUi[prop] });
    box.addEventListener('change', () => {
      pdfUi[prop] = box.checked;
      pdfUi.result = null;
      render();
    });
    return el('label', { class: 'check' }, box, el('span', {}, label));
  };
  const from = input({ type: 'date', value: pdfUi.from, max: ta.ymd(new Date()), 'aria-label': 'From' });
  const to = input({ type: 'date', value: pdfUi.to, max: ta.ymd(new Date()), 'aria-label': 'To' });
  from.addEventListener('change', () => {
    pdfUi.from = from.value;
    pdfUi.result = null;
  });
  to.addEventListener('change', () => {
    pdfUi.to = to.value;
    pdfUi.result = null;
  });
  return el(
    'section',
    {},
    sectionHead('The PDF record'),
    el('p', { class: 'lede' }, 'A designed record of your hours: a summary page, each place with its supervisor and signatures, the full log, and your highlights. Hand it to a counselor or a club sponsor, send it with scholarship forms, or give it to the people writing your recommendations.'),
    state.profile.name ? null : el('div', { class: 'banner plain' }, el('p', {}, 'Your name is not set yet, so the record would print without one.'), btn('Add your name', openProfile, 'small')),
    group(
      'Dates to include',
      choice(
        'pdf-range',
        [
          ['all', 'Everything'],
          ['12m', 'Last 12 months'],
          ['year', 'This year'],
          ['custom', 'Pick dates'],
        ],
        pdfUi.preset,
        (v) => {
          pdfUi.preset = v;
          pdfUi.result = null;
          render();
        },
      ),
    ),
    pdfUi.preset === 'custom' ? el('div', { class: 'pair dates' }, field('From', from), field('To', to)) : null,
    group('What goes in', el('div', { class: 'checks' }, check('places', 'Each place, with supervisor and duties'), check('signatures', 'Supervisor signatures'), check('contacts', 'Emails and phone numbers'), check('log', 'The full log'), check('notes', 'Notes in the log'), check('highlights', 'Highlights'))),
    pdfUi.error ? el('p', { class: 'msg err', role: 'alert' }, pdfUi.error) : null,
    r
      ? el(
          'div',
          { class: 'result' },
          el('span', { class: 'result-icon' }, icon('doc', 26, 1.8)),
          el('p', {}, el('b', {}, r.fileName), el('small', {}, `${ta.plural(r.pages, 'page')}, ${Math.max(1, Math.round(r.blob.size / 1024))} KB`)),
          el(
            'div',
            { class: 'actions' },
            TOUCH && canShareFile(r.file)
              ? btn(
                  'Share or save',
                  async () => {
                    try {
                      await navigator.share({ files: [r.file], title: 'Experience record' });
                    } catch (err) {
                      if (!err || err.name !== 'AbortError') toast('Sharing did not work here. Use Download instead.');
                    }
                  },
                  '',
                  icon('share', 20),
                )
              : null,
            STANDALONE && IOS ? null : el('a', { class: 'btn quiet', href: r.url, target: '_blank', rel: 'noopener' }, 'Open'),
            btn('Download', () => download(r.blob, r.fileName), 'quiet', icon('download', 20)),
          ),
        )
      : el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', disabled: pdfUi.busy || !sum.sessions, onclick: makePdf }, icon('doc', 20), pdfUi.busy ? 'Building the PDF' : 'Create the PDF')),
    sum.sessions ? null : el('p', { class: 'fine' }, 'Log some hours first. There is nothing to print yet.'),
  );
}

function shareView(sum, now) {
  const lastBackup = meta.lastBackupAt ? `Last backup saved ${ta.fmtStamp(meta.lastBackupAt)}.` : 'No backup saved from this device yet.';
  return [
    el('div', { class: 'view-head' }, el('h1', {}, 'Share')),
    ta.hasSample(state) ? sampleBanner() : null,
    pdfSection(sum),
    el(
      'section',
      {},
      sectionHead('For applications'),
      el('p', { class: 'lede' }, 'College applications ask for each activity as hours a week and weeks a year, with a short description. This works those out from your log, ready to copy across. A vet school view is there too, for later.'),
      el('div', { class: 'actions' }, btn('Open the application helper', () => openHelper(sum), 'quiet', icon('table', 20))),
    ),
    el(
      'section',
      {},
      sectionHead('Spreadsheet'),
      el('p', { class: 'lede' }, 'Every entry as one row, for Excel, Google Sheets or a scholarship form that wants its own format.'),
      el('div', { class: 'actions' }, el('button', { class: 'btn quiet', type: 'button', disabled: !sum.sessions, onclick: exportCsv }, icon('download', 20), 'Export a CSV file')),
    ),
    el(
      'section',
      {},
      sectionHead('Backup'),
      el('p', { class: 'lede' }, cfg.token ? 'Sync is on, so the log is also kept in your private GitHub repo. A backup file is still a good spare.' : 'The log lives on this device. A backup file is how it survives a lost or replaced phone, unless you turn on sync in Settings.'),
      el('div', { class: 'actions' }, btn('Save a backup file', saveBackup, 'quiet', icon('download', 20)), btn('Restore from a backup', restoreBackup, 'quiet')),
      el('p', { class: 'fine' }, lastBackup),
    ),
  ];
}

function exportCsv() {
  const blob = new Blob([`﻿${ta.toCsv(state)}`], { type: 'text/csv' });
  shareOrDownload(blob, `tag-along-log-${ta.ymd(new Date())}.csv`, 'Tag Along log');
}
function realOnly() {
  const copy = ta.normalize(JSON.parse(JSON.stringify(state)));
  ta.clearSample(copy);
  if (copy.profile.name === ta.SAMPLE_NAME) copy.profile = ta.emptyState().profile;
  return copy;
}
async function saveBackup() {
  const copy = realOnly();
  if (!ta.live(copy.places).length && !ta.live(copy.entries).length) {
    toast('There is nothing of yours to back up yet.');
    return;
  }
  const blob = new Blob([ta.serialize(copy)], { type: 'text/plain' }); // phones share plain text files; many refuse application/json
  const done = await shareOrDownload(blob, `tag-along-backup-${ta.ymd(new Date())}.json`, 'Tag Along backup');
  if (!done) return;
  meta.lastBackupAt = new Date().toISOString();
  save(KEY.meta, meta);
  spareSoon();
  render();
}
function restoreBackup() {
  const picker = el('input', { type: 'file', accept: '.json,application/json,text/plain', class: 'offscreen' });
  picker.addEventListener('change', async () => {
    const file = picker.files && picker.files[0];
    picker.remove();
    if (!file) return;
    let parsed = null;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      parsed = null;
    }
    if (!parsed || !Array.isArray(parsed.entries) || !Array.isArray(parsed.places)) {
      toast('That file is not a Tag Along backup.');
      return;
    }
    const incoming = ta.normalize(parsed);
    ta.clearSample(incoming);
    confirmSheet({
      title: 'Restore this backup?',
      message: `It holds ${ta.plural(ta.live(incoming.entries).length, 'entry', 'entries')} at ${ta.plural(ta.live(incoming.places).length, 'place')}. They are added to what is already here. Where both have the same entry, the newer edit wins.`,
      yes: 'Restore',
      onYes: () => {
        const before = state;
        const base = realOnly();
        state = ta.merge(base, incoming).state;
        changed();
        toast('Backup restored.', {
          label: 'Undo',
          run: () => {
            state = before;
            changed();
          },
        });
      },
    });
  });
  document.body.append(picker);
  picker.click();
}

let helperView = 'college';
function openHelper(sum) {
  const activities = ta.activities(sum); // one per place, the way a college application lists them
  const experiences = ta.experiences(sum); // one per place and type, the way a vet school application does
  const copyBtn = (label, text) => btn(label, async () => toast((await copyText(text)) ? 'Copied.' : 'Copying did not work here.'), 'small quiet', label === 'Copy all' ? icon('copy', 17) : null);
  // A line is [label, value, note]. The note shows under the value and stays out of what gets copied.
  const counted = (label, text, limit) => [label, text || 'Not entered yet', text ? `${text.length} of ${limit} characters${text.length > limit ? ', so it needs trimming' : ''}` : ''];
  const draw = (x, lines, description) =>
    el(
      'article',
      { class: 'helper' },
      el('h3', {}, (x.categories || [x.category]).map((c) => key(c, 16)), x.place.name),
      el('dl', {}, lines.map(([k, v, note]) => [el('dt', {}, k), el('dd', {}, v, note ? el('small', { class: note.includes('trimming') ? 'over' : '' }, note) : null)])),
      el('div', { class: 'actions' }, copyBtn('Copy all', lines.map(([k, v]) => `${k}: ${v}`).join('\n')), description ? copyBtn('Copy the description', description) : null),
    );
  // The Common App asks for a role, an organization, 150 characters on what you did,
  // the grades you took part, and the time as hours a week and weeks a year.
  const college = (x) => {
    const g = ta.gradesFor(x.years, state.profile.gradYear);
    const grades = !g.known ? 'Add your graduation year in Settings to see these' : [g.before ? 'before grade 9' : '', g.grades.join(', '), g.after ? 'after grade 12' : ''].filter(Boolean).join(', ');
    return draw(
      x,
      [
        counted('Position', x.title, ta.ACTIVITY_LIMITS.position),
        counted('Organization', x.place.name, ta.ACTIVITY_LIMITS.organization),
        counted('Description', x.description, ta.ACTIVITY_LIMITS.description),
        ['Grades', grades],
        ['Timing', ta.TIMING[x.timing]],
        ['Hours per week', `${x.hoursPerWeek}`],
        ['Weeks per year', `${x.weeksPerYear}`],
        ['Total so far', ta.hoursWord(x.minutes), `In ${ta.plural(x.activeWeeks, 'week')} that had any hours, ${ta.fmtDateSpan(x.first, x.last)}`],
      ],
      x.description,
    );
  };
  // VMCAS asks for each experience by type, with dates, a weekly average and a supervisor.
  const vetSchool = (x) => {
    const sup = x.place.supervisor;
    return draw(
      x,
      [
        ['Experience type', ta.categoryOf(x.category).vmcas],
        ['Title', x.title],
        ['Paid or volunteer', (ta.RECOGNITION.find(([id]) => id === x.place.recognition) || ta.RECOGNITION[0])[1]],
        ['Organization', [x.place.name, ta.placeLine(x.place)].filter(Boolean).join(', ')],
        ['Supervisor', [sup.name, sup.title, sup.email, sup.phone].filter(Boolean).join(', ') || 'Not entered yet'],
        ['Dates', ta.fmtDateSpan(x.first, x.last)],
        ['Average weekly hours', ta.fmtWeekly(x.weeklyMinutes)],
        ['Total hours', ta.fmtHours(x.minutes)],
        ['Description', x.description || 'Not entered yet'],
      ],
      x.description,
    );
  };
  openSheet(
    (close, fill) => ({
      title: 'Application helper',
      body: [
        choice(
          'helper-view',
          [
            ['college', 'College apps'],
            ['vet', 'Vet school, later'],
          ],
          helperView,
          (v) => {
            helperView = v;
            fill();
          },
        ),
        helperView === 'college'
          ? el('p', { class: 'lede' }, 'The Common App takes up to ten activities. For each it asks your role, the organization, 150 characters on what you did, the grades you took part, and the time as hours a week and weeks a year. A summer counts toward the grade that follows it. Best guesses are fine there, so round these the way that feels honest.')
          : el('p', { class: 'lede' }, 'Vet school applications (VMCAS) take experiences from high school on, by type, with dates, a weekly average and a supervisor who can confirm them. There is nothing to do with this for years. It is here so the hours you log now are ready if that day comes.'),
        !activities.length ? el('p', { class: 'empty' }, 'Log some hours and they show up here.') : helperView === 'college' ? activities.map(college) : experiences.map(vetSchool),
        helperView === 'college'
          ? el('p', { class: 'fine' }, 'One activity per place, biggest first. Hours per week is your total there divided by the weeks that had any hours. Weeks per year is those weeks divided by the school years they fall in. Descriptions come from the duties saved with each place, or from your most common tasks where a place has none.')
          : el('p', { class: 'fine' }, 'Where one place covers two types, the hours are split and never counted twice. VMCAS has no type for camps, so they are listed here as Extracurricular Activities. A camp day spent under a veterinarian can be logged as With a vet instead. The weekly average is the total divided by every week between the first and last entry.'),
      ],
    }),
    { full: true, label: 'Application helper', easy: true },
  );
}

// ---------- logging an entry ----------

function openEntry({ id = '', draft = null, fromTimer = false } = {}) {
  const existing = id ? ta.findEntry(state, id) : null;
  if (id && !existing) return;
  if (!ta.live(state.places).length) {
    openPlace({ first: true, then: (p) => openEntry({ draft: { ...draft, placeId: p.id }, fromTimer }) });
    return;
  }
  const today = ta.ymd(new Date());
  const d = existing
    ? { ...existing, animals: [...existing.animals], tasks: [...existing.tasks] }
    : { placeId: ta.placesByRecent(state)[0].id, date: today, endDate: '', minutes: 0, start: '', end: '', category: '', animals: [], tasks: [], notes: '', highlight: false, ...draft };
  let prefilled = false;
  let multi = Boolean(d.endDate); // the entry covers a stretch of days
  let ownHours = Boolean(existing || fromTimer || (draft && draft.minutes)); // the hours came from the student, not from a guess
  // A usual day here: the same hours as last time, or two.
  const usualMinutes = () => {
    const last = ta.lastEntryAt(state, d.placeId);
    return last && !last.endDate && last.minutes <= 720 ? last.minutes : 120;
  };
  // The guess only makes sense for one day. A stretch of days starts empty so the total gets typed.
  const guessHours = () => {
    if (!ownHours) d.minutes = multi ? 0 : usualMinutes();
  };
  const prefill = () => {
    const place = ta.findPlace(state, d.placeId);
    const last = ta.lastEntryAt(state, d.placeId);
    d.category = last ? last.category : place.category;
    d.animals = last ? [...last.animals] : [];
    d.tasks = last ? [...last.tasks] : [];
    guessHours();
    prefilled = Boolean(last);
  };
  if (!existing) prefill();
  let showTimes = Boolean(d.start || d.end);
  let showAllPlaces = false;
  const sum = ta.summarize(state);
  const signedBy = existing ? sum.signed.get(existing.id) : null;

  openSheet(
    (close, fill) => {
      const places = ta.placesByRecent(state);
      const shownPlaces = showAllPlaces || places.length <= 5 ? places : [...places.slice(0, 4), ...places.filter((p) => p.id === d.placeId && places.indexOf(p) >= 4)];
      const cat = ta.categoryOf(d.category);
      const err = el('p', { class: 'msg err', role: 'alert', hidden: true });
      const fail = (code) => {
        err.textContent = ERR[code] || 'That did not save.';
        err.hidden = false;
        err.scrollIntoView({ block: 'nearest' });
      };

      const hours = input({ type: 'number', class: 'hours-input', inputmode: 'decimal', step: '0.25', min: '0.25', max: multi ? '9999' : '24', value: d.minutes ? ta.fmtHours(d.minutes).replace(/,/g, '') : '', 'aria-label': 'Hours', placeholder: '0' });
      const quick = el('div', { class: 'picks' });
      const drawQuick = () =>
        quick.replaceChildren(
          ...[1, 2, 3, 4, 6, 8].map((n) =>
            el('button', { class: `pick${d.minutes === n * 60 ? ' on' : ''}`, type: 'button', onclick: () => setMinutes(n * 60) }, n),
          ),
        );
      const setMinutes = (m, fromInput = false) => {
        ownHours = true;
        d.minutes = Math.max(0, Math.min(multi ? 600000 : 1440, Math.round(m)));
        if (!fromInput) hours.value = d.minutes ? ta.fmtHours(d.minutes).replace(/,/g, '') : '';
        drawQuick();
      };
      hours.addEventListener('input', () => setMinutes((Number(hours.value) || 0) * 60, true));
      drawQuick();
      const startIn = input({ type: 'time', value: d.start, 'aria-label': 'Start time' });
      const endIn = input({ type: 'time', value: d.end, 'aria-label': 'End time' });
      const timesChanged = () => {
        d.start = startIn.value;
        d.end = endIn.value;
        const between = ta.minutesBetween(d.start, d.end);
        if (between) setMinutes(between);
      };
      startIn.addEventListener('change', timesChanged);
      endIn.addEventListener('change', timesChanged);

      const date = input({ type: 'date', value: d.date, max: today, 'aria-label': multi ? 'First day' : 'Date' });
      const through = input({ type: 'date', value: d.endDate || d.date, min: d.date, max: today, 'aria-label': 'Last day' });
      date.addEventListener('change', () => {
        // The last day follows the first until it has been set, so its picker opens in the right month.
        const follows = multi && (!d.endDate || d.endDate === d.date || d.endDate < date.value);
        d.date = date.value;
        through.min = d.date;
        if (follows) {
          d.endDate = d.date;
          through.value = d.date;
        }
      });
      through.addEventListener('change', () => {
        d.endDate = through.value;
      });
      const setDate = (v) => {
        d.date = v;
        date.value = v;
      };

      const taskList = [...new Set([...ta.tasksFor(state, d.category), ...d.tasks])];
      const own = input({ placeholder: 'Add your own', maxlength: ta.LIMITS.short, 'aria-label': 'Add your own task', enterkeyhint: 'done' });
      const addOwn = () => {
        const res = ta.rememberTask(state, own.value, d.category);
        if (!res.ok) return;
        if (!d.tasks.includes(res.name)) d.tasks.push(res.name);
        persist();
        fill();
      };
      own.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          addOwn();
        }
      });

      const notes = el('textarea', { rows: 3, maxlength: ta.LIMITS.notes, placeholder: 'What you saw, did or learned' });
      notes.value = d.notes;
      notes.addEventListener('input', () => {
        d.notes = notes.value;
      });
      const star = el('input', { type: 'checkbox', checked: d.highlight });
      star.addEventListener('change', () => {
        d.highlight = star.checked;
      });

      const saveIt = () => {
        const res = ta.saveEntry(state, { ...d, endDate: multi ? d.endDate : '', id: existing ? existing.id : undefined }, new Date());
        if (!res.ok) return fail(res.error);
        if (fromTimer) ta.cancelTimer(state);
        changed();
        close();
        toast(existing ? 'Saved.' : `Logged ${ta.hoursWord(res.entry.minutes)} at ${placeName(res.entry.placeId)}.`);
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        return null;
      };

      return {
        title: existing ? 'Edit this entry' : fromTimer ? 'Log this time' : 'Log hours',
        body: [
          signedBy ? el('p', { class: 'msg' }, `${signedBy.signer} signed off on this entry on ${ta.fmtStamp(signedBy.signedAt)}. Changing the dates, the hours or the place clears that signature for this entry.`) : null,
          fromTimer && draft && draft.tooLong ? el('p', { class: 'msg err' }, 'The timer ran longer than 16 hours, so it was probably left on. Enter the hours you were there.') : null,
          group(
            'Where',
            [
              choice(
                'entry-place',
                shownPlaces.map((p) => [p.id, p.name]),
                d.placeId,
                (v) => {
                  d.placeId = v;
                  if (!existing) prefill();
                  fill();
                },
              ),
              el('div', { class: 'inline' }, !showAllPlaces && places.length > shownPlaces.length ? linkBtn(`Show all ${places.length} places`, () => { showAllPlaces = true; fill(); }) : null, linkBtn('Add a new place', () => openPlace({ then: (p) => { d.placeId = p.id; if (!existing) prefill(); fill(); } }))),
            ],
            prefilled && !existing ? 'Filled in from your last entry here. Change anything that was different.' : null,
          ),
          multi
            ? group(
                'When',
                [
                  el('div', { class: 'pair dates' }, field('First day', date), field('Last day', through)),
                  linkBtn('Just one day', () => {
                    multi = false;
                    d.endDate = '';
                    guessHours();
                    fill();
                  }),
                ],
                'For a camp week, a trip, or past hours you are adding after the fact. Enter the total hours for the whole stretch.',
              )
            : group('When', [
                date,
                el(
                  'div',
                  { class: 'picks' },
                  el('button', { class: 'pick', type: 'button', onclick: () => setDate(today) }, 'Today'),
                  el('button', { class: 'pick', type: 'button', onclick: () => setDate(ta.ymd(ta.addDays(new Date(), -1))) }, 'Yesterday'),
                  fromTimer
                    ? null
                    : el(
                        'button',
                        {
                          class: 'pick',
                          type: 'button',
                          onclick: () => {
                            multi = true;
                            showTimes = false;
                            d.start = '';
                            d.end = '';
                            d.endDate = d.date;
                            guessHours();
                            fill();
                          },
                        },
                        'More than one day',
                      ),
                ),
              ]),
          group(multi ? 'Total hours' : 'Hours', [
            el(
              'div',
              { class: 'stepper' },
              el('button', { class: 'step', type: 'button', 'aria-label': 'Quarter hour less', onclick: () => setMinutes(Math.max(15, d.minutes - 15)) }, icon('minus', 22, 2.4)),
              hours,
              el('button', { class: 'step', type: 'button', 'aria-label': 'Quarter hour more', onclick: () => setMinutes(d.minutes + 15) }, icon('plus', 22, 2.4)),
            ),
            multi ? null : quick,
            multi ? null : showTimes ? el('div', { class: 'pair' }, field('Start', startIn), field('End', endIn)) : linkBtn('Add start and end times', () => { showTimes = true; fill(); }),
          ]),
          group(
            'Experience type',
            choice(
              'entry-type',
              ta.CATEGORIES.map((c) => [c.id, c.name, key(c.id, 13)]),
              d.category,
              (v) => {
                d.category = v;
                fill();
              },
            ),
            cat.blurb,
          ),
          cat.animals
            ? group(
                'Animal types',
                toggles(
                  ta.ANIMALS.map((a) => [a.id, a.name]),
                  d.animals,
                  (v, on) => {
                    d.animals = on ? [...d.animals, v] : d.animals.filter((a) => a !== v);
                  },
                ),
              )
            : null,
          group('What you did', [
            toggles(
              taskList.map((t) => [t, t]),
              d.tasks,
              (v, on) => {
                d.tasks = on ? [...d.tasks, v] : d.tasks.filter((t) => t !== v);
              },
            ),
            el('div', { class: 'addrow' }, own, btn('Add', addOwn, 'small quiet')),
          ]),
          field('Notes', notes, d.category === 'vet' ? 'Leave out client names and anything that identifies a patient.' : null),
          el('label', { class: 'check star-check' }, star, el('span', {}, filledStar(17), 'Mark as a highlight'), el('small', {}, 'Highlights with notes get their own section in the PDF.')),
          err,
        ],
        foot: [existing ? btn('Delete', removeIt, 'quiet danger-text', icon('trash', 18)) : null, btn(existing ? 'Save changes' : 'Save', saveIt, 'grow')],
      };

      function removeIt() {
        const res = ta.removeEntry(state, existing.id);
        if (!res.ok) return;
        changed();
        close();
        toast('Entry deleted.', {
          label: 'Undo',
          run: () => {
            ta.restoreEntry(state, existing);
            changed();
          },
        });
      }
    },
    { label: existing ? 'Edit this entry' : 'Log hours' },
  );
}

// ---------- the shift timer ----------

function beginShift(placeId) {
  const res = ta.startTimer(state, placeId);
  if (!res.ok) return;
  changed();
  toast(`Timer started at ${placeName(placeId)}.`);
  if (location.hash !== '#/home' && location.hash !== '') location.hash = '#/home';
}
function startShift() {
  const places = ta.placesByRecent(state);
  if (!places.length) {
    openPlace({ first: true, then: (p) => beginShift(p.id) });
    return;
  }
  if (places.length === 1) {
    beginShift(places[0].id);
    return;
  }
  openSheet(
    (close) => ({
      title: 'Start a timer',
      body: [
        el('p', { class: 'lede' }, 'Tap where you are. The timer runs until you stop it, even with the app closed.'),
        el(
          'ul',
          { class: 'rows' },
          places.map((p) =>
            el(
              'li',
              {},
              el(
                'button',
                {
                  class: 'row',
                  type: 'button',
                  onclick: () => {
                    close();
                    beginShift(p.id);
                  },
                },
                key(p.category, 22),
                el('span', { class: 'row-main' }, el('b', {}, p.name), el('small', {}, [p.type, ta.placeLine(p)].filter(Boolean).join(', '))),
                icon('play', 18),
              ),
            ),
          ),
        ),
      ],
    }),
    { label: 'Start a timer', easy: true },
  );
}
function endShift() {
  const draft = ta.timerDraft(state, new Date());
  if (!draft) return;
  openEntry({ draft, fromTimer: true });
}

// ---------- places ----------

function openPlace({ id = '', then = null, first = false } = {}) {
  const existing = id ? ta.findPlace(state, id) : null;
  if (id && !existing) return;
  const d = existing
    ? { ...existing, supervisor: { ...existing.supervisor } }
    : { name: '', type: ta.PLACE_TYPES[0].name, city: '', region: '', category: ta.PLACE_TYPES[0].category, role: '', recognition: 'volunteer', supervisor: { name: '', title: '', email: '', phone: '' }, duties: '' };
  let categoryTouched = Boolean(existing);

  openSheet(
    (close, fill) => {
      const err = el('p', { class: 'msg err', role: 'alert', hidden: true });
      const bind = (obj, prop, props = {}) => {
        const node = input({ value: obj[prop], ...props });
        node.addEventListener('input', () => {
          obj[prop] = node.value;
        });
        return node;
      };
      const type = el('select', { 'aria-label': 'Kind of place' }, ta.PLACE_TYPES.map((t) => el('option', { value: t.name, selected: t.name === d.type }, t.name)));
      type.value = d.type;
      type.addEventListener('change', () => {
        d.type = type.value;
        if (!categoryTouched) {
          d.category = ta.PLACE_TYPES.find((t) => t.name === d.type).category;
          fill();
        }
      });
      const duties = el('textarea', { rows: 3, maxlength: ta.LIMITS.duties, placeholder: 'Two or three sentences on what you do here' });
      duties.value = d.duties;
      const count = el('span', { class: 'hint' }, `${d.duties.length} of ${ta.LIMITS.duties} characters`);
      duties.addEventListener('input', () => {
        d.duties = duties.value;
        count.textContent = `${d.duties.length} of ${ta.LIMITS.duties} characters`;
      });
      const saveIt = () => {
        const res = ta.savePlace(state, { ...d, id: existing ? existing.id : undefined }, new Date());
        if (!res.ok) {
          err.textContent = ERR[res.error] || 'That did not save.';
          err.hidden = false;
          return;
        }
        changed();
        close();
        if (then) then(res.place);
        else toast(existing ? 'Saved.' : `${res.place.name} added.`);
      };
      const removeIt = () => {
        const n = ta.live(state.entries).filter((e) => e.placeId === existing.id).length;
        confirmSheet({
          title: 'Delete this place?',
          message: n ? `${existing.name} goes away, along with its ${ta.plural(n, 'entry', 'entries')} and any signatures for them. This cannot be undone.` : `${existing.name} goes away. Nothing is logged there.`,
          yes: 'Delete',
          danger: true,
          onYes: () => {
            ta.removePlace(state, existing.id);
            close();
            location.hash = '#/places';
            changed();
          },
        });
      };
      return {
        title: existing ? 'Edit this place' : 'Add a place',
        body: [
          first ? el('p', { class: 'lede' }, 'Start with where you put in hours. You only enter a place once.') : null,
          field('Name', bind(d, 'name', { maxlength: ta.LIMITS.name, placeholder: 'Clinic, shelter, camp, club', autocapitalize: 'words' })),
          field('Kind of place', type),
          el('div', { class: 'pair' }, field('City', bind(d, 'city', { maxlength: ta.LIMITS.short, autocapitalize: 'words' })), field('State', bind(d, 'region', { maxlength: 30, autocapitalize: 'characters' }))),
          group(
            'Hours here usually count as',
            choice(
              'place-type',
              ta.CATEGORIES.map((c) => [c.id, c.name, key(c.id, 13)]),
              d.category,
              (v) => {
                d.category = v;
                categoryTouched = true;
                fill();
              },
            ),
            `${ta.categoryOf(d.category).blurb} You can change the type on any single entry.`,
          ),
          field('Your role', bind(d, 'role', { maxlength: ta.LIMITS.name, placeholder: 'Volunteer, camper, member, shadow' })),
          group('You are there as', choice('place-recognition', ta.RECOGNITION, d.recognition, (v) => { d.recognition = v; })),
          el('h3', {}, 'Supervisor'),
          el('p', { class: 'fine' }, 'The adult who can confirm your hours: a veterinarian, a director, an advisor, a boss. Applications and scholarships ask for a name and a way to reach them.'),
          field('Name', bind(d.supervisor, 'name', { maxlength: ta.LIMITS.name, placeholder: 'Dr. Jane Smith', autocapitalize: 'words' })),
          field('Title or credentials', bind(d.supervisor, 'title', { maxlength: ta.LIMITS.name, placeholder: 'DVM, director, advisor' })),
          el('div', { class: 'pair' }, field('Email', bind(d.supervisor, 'email', { type: 'email', maxlength: 120, autocapitalize: 'none', inputmode: 'email' })), field('Phone', bind(d.supervisor, 'phone', { type: 'tel', maxlength: 40, inputmode: 'tel' }))),
          el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'What you do here'), duties, count),
          err,
        ],
        foot: [existing ? btn('Delete', removeIt, 'quiet danger-text', icon('trash', 18)) : null, btn(existing ? 'Save changes' : 'Save place', saveIt, 'grow')],
      };
    },
    { label: existing ? 'Edit this place' : 'Add a place' },
  );
}

// ---------- supervisor sign-off ----------

function signaturePad(onChange) {
  const strokes = [];
  let current = null;
  let path = null;
  const svg = el('svg', { class: 'sigpad', viewBox: '0 0 300 100', role: 'img', 'aria-label': 'Sign here' }, el('line', { class: 'sigline', x1: 18, x2: 282, y1: 80, y2: 80 }));
  const point = (ev) => {
    const r = svg.getBoundingClientRect();
    return [Math.min(300, Math.max(0, ((ev.clientX - r.left) / r.width) * 300)), Math.min(100, Math.max(0, ((ev.clientY - r.top) / r.height) * 100))];
  };
  svg.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    try {
      svg.setPointerCapture(ev.pointerId);
    } catch {
      // Some browsers refuse capture on SVG; drawing still works while the pointer stays inside.
    }
    const [x, y] = point(ev);
    current = [x, y];
    path = el('path', { d: `M${x.toFixed(1)} ${y.toFixed(1)}l.1 .1` });
    svg.append(path);
  });
  svg.addEventListener('pointermove', (ev) => {
    if (!current) return;
    const [x, y] = point(ev);
    if (Math.hypot(x - current[current.length - 2], y - current[current.length - 1]) < 1.1) return;
    current.push(x, y);
    path.setAttribute('d', `${path.getAttribute('d')}L${x.toFixed(1)} ${y.toFixed(1)}`);
  });
  const end = () => {
    if (!current) return;
    if (current.length === 2) current.push(current[0] + 0.6, current[1] + 0.6);
    strokes.push(current);
    current = null;
    path = null;
    onChange();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  return {
    node: svg,
    isEmpty: () => strokes.reduce((n, s) => n + s.length / 2, 0) < 6,
    clear: () => {
      strokes.length = 0;
      for (const p of [...svg.querySelectorAll('path')]) p.remove();
      onChange();
    },
    strokes: () => strokes.map((s) => s.map((n, i) => (i % 2 ? n / 100 : n / 300))),
  };
}

function openSignoff(placeId) {
  const place = ta.findPlace(state, placeId);
  if (!place) return;
  const sum = ta.summarize(state);
  const waiting = sum.entries.filter((e) => e.placeId === placeId && !sum.signed.has(e.id));
  if (!waiting.length) {
    toast('Everything here is already signed.');
    return;
  }
  const picked = new Set(waiting.map((e) => e.id));
  const who = { signer: place.supervisor.name, title: place.supervisor.title };
  const student = state.profile.name || 'This student';

  openSheet(
    (close) => {
      const err = el('p', { class: 'msg err', role: 'alert', hidden: true });
      const tally = el('p', { class: 'tally' });
      const signBtn = btn('Sign and confirm', () => finish(), 'grow');
      const pad = signaturePad(() => refresh());
      const refresh = () => {
        const chosen = waiting.filter((e) => picked.has(e.id));
        const minutes = chosen.reduce((n, e) => n + e.minutes, 0);
        tally.replaceChildren(el('b', {}, ta.hoursWord(minutes)), ` across ${ta.plural(chosen.length, 'entry', 'entries')}${chosen.length ? `, ${ta.fmtDateSpan(chosen[0].date, chosen.reduce((m, e) => (ta.lastDay(e) > m ? ta.lastDay(e) : m), chosen[0].date))}` : ''}`);
      };
      const name = input({ value: who.signer, maxlength: ta.LIMITS.name, autocapitalize: 'words', placeholder: 'Full name' });
      name.addEventListener('input', () => {
        who.signer = name.value;
      });
      const title = input({ value: who.title, maxlength: ta.LIMITS.name, placeholder: 'DVM, director, advisor' });
      title.addEventListener('input', () => {
        who.title = title.value;
      });
      const finish = () => {
        const res = ta.addSignoff(state, { placeId, entryIds: [...picked], signer: who.signer, title: who.title, strokes: pad.strokes(), ratio: 3 }, new Date());
        if (!res.ok) {
          err.textContent = ERR[res.error] || 'That did not save.';
          err.hidden = false;
          err.scrollIntoView({ block: 'nearest' });
          return;
        }
        changed();
        close();
        toast(`Signed. ${ta.hoursWord(res.minutes)} confirmed by ${res.signoff.signer}.`);
      };
      refresh();
      return {
        title: 'Supervisor sign-off',
        body: [
          el('p', { class: 'lede' }, `${student} logged these hours at `, el('b', {}, place.name), '. Please look them over, untick anything that is not right, and sign below.'),
          el(
            'ul',
            { class: 'signlist' },
            waiting.map((e) => {
              const box = el('input', { type: 'checkbox', checked: true });
              box.addEventListener('change', () => {
                if (box.checked) picked.add(e.id);
                else picked.delete(e.id);
                refresh();
              });
              return el('li', {}, el('label', {}, box, el('span', { class: 'signlist-main' }, el('b', {}, ta.fmtEntryDate(e, { weekday: true })), el('small', {}, [e.start && e.end ? `${ta.fmtClock(e.start)} to ${ta.fmtClock(e.end)}` : '', e.tasks.slice(0, 4).join(', ')].filter(Boolean).join('. '))), el('span', { class: 'signlist-num' }, ta.fmtHours(e.minutes))));
            }),
          ),
          tally,
          el('div', { class: 'pair' }, field('Your name', name), field('Title or credentials', title)),
          el('div', { class: 'field' }, el('span', { class: 'field-label' }, 'Signature'), pad.node, el('div', { class: 'inline' }, el('span', { class: 'hint' }, 'Sign with a finger, inside the box.'), linkBtn('Clear', () => pad.clear()))),
          el('p', { class: 'fine' }, 'By signing, I confirm these hours were completed under my supervision or at my organization.'),
          err,
        ],
        foot: [signBtn],
      };
    },
    { full: true, label: 'Supervisor sign-off' },
  );
}

// ---------- settings ----------

function openProfile() {
  const d = { ...state.profile };
  openSheet(
    (close) => {
      const bind = (prop, props = {}) => {
        const node = input({ value: d[prop], ...props });
        node.addEventListener('input', () => {
          d[prop] = node.value;
        });
        return node;
      };
      const statement = el('textarea', { rows: 4, maxlength: ta.LIMITS.statement, placeholder: 'What you care about and what you are working toward' });
      statement.value = d.statement;
      const count = el('span', { class: 'hint' }, `${d.statement.length} of ${ta.LIMITS.statement} characters. Optional. It prints at the top of the PDF.`);
      statement.addEventListener('input', () => {
        d.statement = statement.value;
        count.textContent = `${d.statement.length} of ${ta.LIMITS.statement} characters. Optional. It prints at the top of the PDF.`;
      });
      return {
        title: 'About you',
        body: [
          field('Your name', bind('name', { maxlength: ta.LIMITS.name, autocomplete: 'name', autocapitalize: 'words' }), 'As it should print on the record.'),
          el('div', { class: 'pair' }, field('School', bind('school', { maxlength: ta.LIMITS.name, autocapitalize: 'words' })), field('Graduation year', bind('gradYear', { inputmode: 'numeric', maxlength: 4, placeholder: '2028' }))),
          el('div', { class: 'pair' }, field('Email', bind('email', { type: 'email', maxlength: 120, autocapitalize: 'none', inputmode: 'email', autocomplete: 'email' })), field('Phone', bind('phone', { type: 'tel', maxlength: 40, inputmode: 'tel', autocomplete: 'tel' }))),
          el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'A few words about your goal'), statement, count),
        ],
        foot: [
          btn(
            'Save',
            () => {
              ta.setProfile(state, d);
              changed();
              close();
              toast('Saved.');
            },
            'grow',
          ),
        ],
      };
    },
    { label: 'About you' },
  );
}

function openGoals() {
  const d = { ...state.settings.goals };
  let roundTo = state.settings.roundTo;
  openSheet(
    (close) => ({
      title: 'Goals and timer',
      body: [
        el('p', { class: 'lede' }, 'Set an hours goal for any experience type and the home screen shows how far along you are. Leave a box empty for no goal.'),
        el(
          'div',
          { class: 'goal-grid' },
          ta.CATEGORIES.map((c) => {
            const node = input({ type: 'number', inputmode: 'numeric', min: '0', max: '20000', step: '10', value: d[c.id] || '', placeholder: 'No goal', 'aria-label': `${c.name} goal in hours` });
            node.addEventListener('input', () => {
              d[c.id] = Number(node.value) || 0;
            });
            return el('label', { class: 'goal' }, key(c.id, 18), el('span', {}, c.name), node);
          }),
        ),
        el('p', { class: 'fine' }, "No goal is set until you add one. Some programs name a number: Mississippi State's Early Entry Program, for one, asks the students it accepts to document at least 480 hours of veterinary experience. A service club or a scholarship may ask for its own."),
        group(
          'Round timed hours to the nearest',
          choice(
            'round',
            [
              ['1', 'Minute'],
              ['5', '5 minutes'],
              ['15', '15 minutes'],
              ['30', '30 minutes'],
            ],
            String(roundTo),
            (v) => {
              roundTo = Number(v);
            },
          ),
        ),
      ],
      foot: [
        btn(
          'Save',
          () => {
            ta.setSettings(state, { goals: d, roundTo });
            changed();
            close();
            toast('Saved.');
          },
          'grow',
        ),
      ],
    }),
    { label: 'Goals and timer' },
  );
}

function openSettings() {
  openSheet(
    (close) => {
      const item = (lead, title, sub, run) =>
        el(
          'li',
          {},
          el(
            'button',
            {
              class: 'row',
              type: 'button',
              onclick: () => {
                close();
                run();
              },
            },
            icon(lead, 22),
            el('span', { class: 'row-main' }, el('b', {}, title), el('small', {}, sub)),
            icon('chevron', 18),
          ),
        );
      return {
        title: 'Settings',
        body: [
          el(
            'ul',
            { class: 'rows' },
            item('pencil', 'About you', state.profile.name || 'Your name, school and goal, for the PDF', openProfile),
            item('star', 'Goals and timer', Object.keys(state.settings.goals).length ? ta.CATEGORIES.filter((c) => state.settings.goals[c.id]).map((c) => `${c.name} ${state.settings.goals[c.id]}`).join(', ') : 'No goals set', openGoals),
            item('sync', 'Sync between devices', statusLong(), openSync),
            ta.hasSample(state) ? item('trash', 'Clear the sample data', 'Removes every made-up place and entry', clearSample) : null,
            item('warn', 'Erase everything on this device', 'For starting over. Asks first.', eraseAll),
          ),
          el('p', { class: 'fine' }, `Tag Along ${ta.VERSION}. Your hours stay on this device unless you turn on sync, and then they go only to your own private GitHub repo.`),
        ],
      };
    },
    { label: 'Settings', easy: true },
  );
}

async function loadSample() {
  const { buildSample, SAMPLE_PROFILE } = await import('./sample.js');
  const s = buildSample(new Date());
  state.places.push(...s.places);
  state.entries.push(...s.entries);
  state.signoffs.push(...s.signoffs);
  if (!state.profile.name) ta.setProfile(state, { ...SAMPLE_PROFILE, gradYear: String(new Date().getFullYear() + 2) });
  changed({ sync: false });
  toast('Sample data loaded. Look around, then clear it from the banner.');
}
function clearSample() {
  ta.clearSample(state);
  if (state.profile.name === ta.SAMPLE_NAME) state.profile = ta.emptyState().profile;
  pdfUi.result = null;
  changed({ sync: false });
  toast('Sample data cleared.');
}
function eraseAll() {
  confirmSheet({
    title: 'Erase everything?',
    message: `Every place, entry and signature on this device is removed${cfg.token ? ', and sync is turned off. The copy in your GitHub repo is not touched' : ''}. Save a backup first if there is any chance you want it back.`,
    yes: 'Erase',
    danger: true,
    onYes: () => {
      const before = state;
      const token = cfg.token;
      state = ta.emptyState();
      cfg.token = '';
      save(KEY.cfg, cfg);
      meta.problem = '';
      meta.problemKind = '';
      pdfUi.result = null;
      changed({ sync: false });
      toast(
        'Erased.',
        {
          label: 'Undo',
          run: () => {
            state = before;
            cfg.token = token;
            save(KEY.cfg, cfg);
            changed();
          },
        },
        10000,
      );
    },
  });
}

// ---------- sync with the private log repo ----------

const PROBLEMS = {
  auth: 'GitHub rejected the token. It may have expired. Paste a new one.',
  forbidden: 'The token cannot change this repo. It needs Contents: Read and write.',
  repo: 'Cannot find the log repo. Check the name, and that the token covers it.',
  rate: 'GitHub is rate limiting. It will try again on its own.',
  corrupt: 'The log file in the repo is not valid JSON. Nothing was overwritten.',
};
function statusLong() {
  if (!cfg.token) return 'Off. The log lives on this device only.';
  if (ta.hasSample(state)) return 'Waiting. Sample data never syncs, so clear it first.';
  if (syncing) return 'Syncing.';
  if (meta.problemKind === 'offline') return 'Offline. Changes are saved here and will sync later.';
  if (meta.problem) return meta.problem;
  if (meta.dirty) return 'Changes are waiting to sync.';
  return meta.lastSyncAt ? `On. Last synced ${ta.fmtStamp(meta.lastSyncAt)} at ${fmtTime(new Date(meta.lastSyncAt))}.` : 'On.';
}
const fmtTime = (d) => ta.fmtClock(`${ta.pad2(d.getHours())}:${ta.pad2(d.getMinutes())}`);

function openSync() {
  openSheet(
    (close, fill) => {
      const repo = input({ value: cfg.repo, autocapitalize: 'none', spellcheck: 'false', placeholder: 'owner/repo' });
      const token = input({ type: 'password', autocapitalize: 'none', spellcheck: 'false', placeholder: cfg.token ? 'Saved on this device' : 'Paste the token' });
      const out = el('p', { class: `msg${meta.problem && meta.problemKind !== 'offline' ? ' err' : ''}`, role: 'status' }, statusLong());
      const connect = async () => {
        const name = repo.value.trim();
        if (!/^[\w.-]+\/[\w.-]+$/.test(name)) {
          out.className = 'msg err';
          out.textContent = 'Write the repo as owner/name.';
          return;
        }
        cfg.repo = name;
        if (token.value.trim()) cfg.token = token.value.trim();
        save(KEY.cfg, cfg);
        if (!cfg.token) {
          out.className = 'msg err';
          out.textContent = 'Paste a token to connect.';
          return;
        }
        out.className = 'msg';
        out.textContent = 'Connecting.';
        meta.dirty = true;
        await sync();
        fill();
      };
      return {
        title: 'Sync between devices',
        body: [
          el('p', { class: 'lede' }, 'Sync keeps the log in a private GitHub repo of your own, so it survives a lost phone and stays the same on every device. The app works without it.'),
          out,
          el(
            'ol',
            { class: 'steps' },
            el('li', {}, 'On GitHub, make a new private repo for the log. It can stay empty. ', el('a', { href: 'https://github.com/new?name=tag-along-data&visibility=private', target: '_blank', rel: 'noopener' }, 'Open the new repo page')),
            el('li', {}, 'Make a token that can reach only that repo, with Contents set to Read and write. ', el('a', { href: TOKEN_LINK, target: '_blank', rel: 'noopener' }, 'Open the token page')),
            el('li', {}, 'Paste both here on each device that should share the log.'),
          ),
          field('Log repo', repo),
          field('Token', token, 'Kept on this device only. Give it access to the one log repo and nothing else.'),
        ],
        foot: [
          cfg.token
            ? btn(
                'Turn sync off',
                () => {
                  cfg.token = '';
                  save(KEY.cfg, cfg);
                  meta.problem = '';
                  meta.problemKind = '';
                  save(KEY.meta, meta);
                  spareSoon();
                  render();
                  close();
                  toast('Sync is off. The log stays on this device.');
                },
                'quiet',
              )
            : null,
          btn(cfg.token ? 'Save and sync now' : 'Connect', connect, 'grow'),
        ],
      };
    },
    { label: 'Sync between devices' },
  );
}

class SyncError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}
function encode(str) {
  const bytes = new TextEncoder().encode(str);
  return toBase64(bytes);
}
function decode(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function device() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'a browser';
}
async function gh(pathname, init = {}) {
  let res;
  try {
    res = await fetch(API + pathname, {
      ...init,
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch {
    throw new SyncError('offline', 'No connection');
  }
  if (res.status === 401) throw new SyncError('auth', PROBLEMS.auth);
  if (res.status === 403 || res.status === 429) {
    const limited = res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0';
    throw new SyncError(limited ? 'rate' : 'forbidden', limited ? PROBLEMS.rate : PROBLEMS.forbidden);
  }
  return res;
}
const filePath = (path) => `/repos/${cfg.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;

async function readRemote() {
  const res = await gh(`${filePath(cfg.path)}?ref=${encodeURIComponent(cfg.branch)}`);
  if (res.status === 404) {
    const repo = await gh(`/repos/${cfg.repo}`);
    if (repo.status === 404) throw new SyncError('repo', PROBLEMS.repo);
    if (!repo.ok) throw new SyncError('http', `GitHub answered ${repo.status}.`);
    return { state: null, sha: null };
  }
  if (!res.ok) throw new SyncError('http', `GitHub answered ${res.status}.`);
  const j = await res.json();
  let b64 = j.content;
  if (!b64 && j.sha) {
    // Files over 1 MB come back without their content; the blob call has it.
    const blob = await gh(`/repos/${cfg.repo}/git/blobs/${j.sha}`);
    if (!blob.ok) throw new SyncError('http', `GitHub answered ${blob.status}.`);
    b64 = (await blob.json()).content;
  }
  let parsed;
  try {
    parsed = JSON.parse(decode(b64 || ''));
  } catch {
    throw new SyncError('corrupt', PROBLEMS.corrupt);
  }
  return { state: ta.normalize(parsed), sha: j.sha };
}
async function writeRemote(next, sha) {
  const res = await gh(filePath(cfg.path), {
    method: 'PUT',
    body: JSON.stringify({ message: `Tag Along app: sync from ${device()}`, content: encode(ta.serialize(next)), branch: cfg.branch, ...(sha ? { sha } : {}) }),
  });
  if (res.status === 409 || res.status === 422) return false; // someone else wrote first: read again
  if (res.status === 404) throw new SyncError('forbidden', PROBLEMS.forbidden);
  if (!res.ok) throw new SyncError('http', `GitHub answered ${res.status}.`);
  return true;
}

async function sync() {
  if (!cfg.token || ta.hasSample(state)) {
    renderPilot();
    return;
  }
  if (syncing) {
    syncAgain = true;
    return;
  }
  clearTimeout(syncTimer);
  syncing = true;
  renderPilot();
  try {
    let settled = false;
    for (let attempt = 0; attempt < 4 && !settled; attempt++) {
      const remote = await readRemote();
      const m = ta.merge(state, remote.state);
      if (m.pullChanged) {
        state = m.state;
        meta.rev = (meta.rev || 0) + 1;
        save(KEY.state, state);
        render();
      }
      if (!m.pushNeeded) {
        meta.dirty = false;
        settled = true;
      } else if (await writeRemote(m.state, remote.sha)) {
        // Anything edited while the write was in flight is newer and survives this merge.
        const after = ta.merge(state, m.state);
        state = after.state;
        save(KEY.state, state);
        meta.dirty = after.pushNeeded;
        if (after.pushNeeded) syncAgain = true;
        settled = true;
      }
    }
    if (!settled) throw new SyncError('http', 'The log kept changing while syncing. It will try again.');
    meta.lastSyncAt = new Date().toISOString();
    meta.problem = '';
    meta.problemKind = '';
  } catch (err) {
    meta.problemKind = err.kind || 'http';
    meta.problem = err.kind === 'offline' ? '' : err.message || 'Sync did not work.';
  } finally {
    syncing = false;
    save(KEY.meta, meta);
    spareSoon();
    render();
    if (syncAgain) {
      syncAgain = false;
      queueSync(400);
    }
  }
}
function queueSync(ms = 1500) {
  clearTimeout(syncTimer);
  if (!cfg.token) return;
  syncTimer = setTimeout(sync, ms);
}

function renderPilot() {
  const pilot = document.getElementById('pilot');
  if (!cfg.token) {
    pilot.hidden = true;
    return;
  }
  pilot.hidden = false;
  let cls = '';
  let label = 'Synced';
  if (ta.hasSample(state)) label = 'Sync paused';
  else if (syncing) label = 'Syncing';
  else if (meta.problemKind === 'offline') {
    cls = 'off';
    label = 'Offline';
  } else if (meta.problem) {
    cls = 'bad';
    label = 'Sync problem';
  } else if (meta.dirty) label = 'Saving';
  else if (meta.lastSyncAt) label = `Synced ${fmtTime(new Date(meta.lastSyncAt))}`;
  pilot.className = `pilot ${cls}`.trim();
  pilot.textContent = label;
}

// ---------- routes and the frame ----------

const VIEWS = ['home', 'log', 'places', 'share'];
function route() {
  const [view, id] = location.hash.replace(/^#\/?/, '').split('/');
  return { view: VIEWS.includes(view) ? view : 'home', id: id || '' };
}
let lastRoute = '';
function render() {
  const r = route();
  const now = new Date();
  const sum = ta.summarize(state);
  const main = document.getElementById('app');
  const view = r.view === 'log' ? logView(sum) : r.view === 'places' ? (r.id ? placeView(r.id, sum, now) : placesView(sum)) : r.view === 'share' ? shareView(sum, now) : homeView(sum, now);
  main.replaceChildren(...[view].flat(Infinity).filter(Boolean));
  main.setAttribute('data-view', r.view);
  for (const a of document.querySelectorAll('#tabs a')) {
    if (a.getAttribute('data-view') === r.view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  renderPilot();
  const where = `${r.view}/${r.id}`;
  if (where !== lastRoute) {
    window.scrollTo(0, 0);
    lastRoute = where;
  }
}

function buildFrame() {
  const tab = (view, label, name) => el('a', { href: `#/${view}`, 'data-view': view }, icon(name, 24, 1.9), el('span', {}, label));
  document.getElementById('tabs').replaceChildren(
    tab('home', 'Home', 'home'),
    tab('log', 'Log', 'log'),
    el('button', { class: 'add', type: 'button', 'aria-label': 'Log hours', onclick: () => openEntry() }, icon('plus', 26, 2.6), el('span', {}, 'Log hours')),
    tab('places', 'Places', 'places'),
    tab('share', 'Share', 'share'),
  );
  document.getElementById('open-settings').append(icon('settings', 24, 1.9));
  document.getElementById('open-settings').addEventListener('click', openSettings);
  document.getElementById('pilot').addEventListener('click', () => (meta.problem || !cfg.token ? openSync() : sync()));
  document.getElementById('wordmark').prepend(tag('volunteer', '', 20));
}

// ---------- start ----------

if (window.visualViewport) {
  const fit = () => document.documentElement.style.setProperty('--vvh', `${Math.round(window.visualViewport.height)}px`);
  window.visualViewport.addEventListener('resize', fit);
  fit();
}
window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  render();
  const last = meta.lastSyncAt ? Date.parse(meta.lastSyncAt) : 0;
  if (Date.now() - last > 15000 || meta.dirty) sync();
});
window.addEventListener('online', () => sync());
window.addEventListener('offline', () => {
  meta.problemKind = 'offline';
  renderPilot();
});
// Keep the running shift's clock moving without redrawing the screen.
setInterval(() => {
  const node = document.getElementById('elapsed');
  if (node && ta.timerOn(state)) node.textContent = ta.timerElapsed(state, new Date());
}, 15000);

if ('serviceWorker' in navigator) {
  const had = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had) toast('Tag Along was updated.', { label: 'Reload', run: () => location.reload() }, 0);
  });
}

buildFrame();
render();
sync();

// If the first copy was cleared (Safari does this to sites left alone, and a sibling app
// could do it by mistake), bring the record back from the spare.
spare
  .get('copy')
  .then((copy) => {
    if (!copy || !copy.state) return;
    if (hadLocal && (copy.rev || 0) <= (meta.rev || 0)) return;
    state = ta.normalize(copy.state);
    if (!hadLocal) {
      Object.assign(cfg, copy.cfg || {});
      Object.assign(meta, copy.meta || {});
      save(KEY.cfg, cfg);
    }
    meta.rev = Math.max(meta.rev || 0, copy.rev || 0);
    save(KEY.state, state);
    save(KEY.meta, meta);
    render();
    sync();
  })
  .catch(() => {});
