// Tag Along PDF: lays the record out on letter pages.
// jsPDF and the font files are handed in, so the same code runs in the browser and in Node tests.
import * as ta from './core.js';

export const FONTS = Object.freeze([
  { file: 'Besley-Bold.ttf', family: 'Besley', style: 'bold' },
  { file: 'LibreFranklin-Regular.ttf', family: 'Franklin', style: 'normal' },
  { file: 'LibreFranklin-SemiBold.ttf', family: 'Franklin', style: 'bold' },
  { file: 'LibreFranklin-Italic.ttf', family: 'Franklin', style: 'italic' },
]);

export const DEFAULT_OPTIONS = Object.freeze({ from: '', to: '', places: true, log: true, notes: true, highlights: true, contacts: true, signatures: true });

const PAGE = { w: 612, h: 792, left: 48, right: 48, top: 52, bottom: 56 };
const W = PAGE.w - PAGE.left - PAGE.right;
const RIGHT = PAGE.w - PAGE.right;
const FLOOR = PAGE.h - PAGE.bottom;

const INK = [23, 25, 28];
const SECOND = [92, 99, 106];
const HAIR = [222, 226, 229];
const RULE = [176, 182, 188];
const WHITE = [255, 255, 255];
const DARK = [11, 11, 11];
const PEN = [26, 34, 82];
const NEUTRAL_BAR = [92, 99, 106];
// The same six colors the app uses, in the same fixed order. Text on a color is white or near black, whichever reads better.
const CAT = { vet: [37, 125, 224], animal: [244, 114, 48], program: [0, 184, 148], volunteer: [242, 166, 0], employment: [238, 127, 172], extracurricular: [0, 138, 23] };
const ON = { vet: WHITE, animal: WHITE, program: DARK, volunteer: DARK, employment: WHITE, extracurricular: WHITE };

// The fonts carry Latin letters only. Anything else (emoji and the like) is dropped so it cannot print as an empty box.
const DROP = /[^ -~ -ſ‐-―‘-„•…′″€™\n]/g;
export const pdfText = (s) => String(s == null ? '' : s).normalize('NFC').replace(/\t/g, ' ').replace(DROP, '').replace(/ {2,}/g, ' ');

const F = {
  name: { font: 'Besley', style: 'bold', size: 27 },
  h2: { font: 'Besley', style: 'bold', size: 13.5 },
  body: { font: 'Franklin', style: 'normal', size: 9.5 },
  bodyBold: { font: 'Franklin', style: 'bold', size: 9.5 },
  small: { font: 'Franklin', style: 'normal', size: 8.5 },
  smallBold: { font: 'Franklin', style: 'bold', size: 8.5 },
  tiny: { font: 'Franklin', style: 'normal', size: 7.5 },
  quote: { font: 'Franklin', style: 'italic', size: 9.5 },
};
const lead = (f) => f.size * 1.36;

export function buildReport({ jsPDF, fonts, state, options = {}, now = new Date() }) {
  const opt = { ...DEFAULT_OPTIONS, ...options };
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true, putOnlyUsedFonts: true });
  for (const f of FONTS) {
    doc.addFileToVFS(f.file, fonts[f.file]);
    doc.addFont(f.file, f.family, f.style);
  }
  doc.setLineJoin('round');

  const sum = ta.summarize(state, { from: opt.from, to: opt.to });
  const sample = ta.hasSample(state);
  const who = pdfText(state.profile.name) || 'Experience record';
  let y = PAGE.top;

  // ----- small drawing helpers -----
  const use = (f, color = INK) => {
    doc.setFont(f.font, f.style);
    doc.setFontSize(f.size);
    doc.setTextColor(color[0], color[1], color[2]);
  };
  const put = (str, x, yy, f = F.body, color = INK, align = 'left') => {
    use(f, color);
    doc.text(pdfText(str), x, yy, { align });
  };
  const widthOf = (str, f) => {
    use(f);
    return doc.getTextWidth(pdfText(str));
  };
  const wrap = (str, width, f) => {
    use(f);
    return pdfText(str)
      .split('\n')
      .flatMap((line) => (line ? doc.splitTextToSize(line, width) : ['']));
  };
  // Shortens one line to fit, ending in an ellipsis.
  const fit = (str, width, f) => {
    let s = pdfText(str);
    if (widthOf(s, f) <= width) return s;
    while (s.length > 1 && widthOf(`${s}…`, f) > width) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  };
  const fill = (c) => doc.setFillColor(c[0], c[1], c[2]);
  const stroke = (c, w = 0.5) => {
    doc.setDrawColor(c[0], c[1], c[2]);
    doc.setLineWidth(w);
  };
  const hair = (yy, x1 = PAGE.left, x2 = RIGHT, c = HAIR, w = 0.6) => {
    stroke(c, w);
    doc.line(x1, yy, x2, yy);
  };
  const newPage = () => {
    doc.addPage();
    y = PAGE.top;
  };
  const need = (h) => {
    if (y + h <= FLOOR) return false;
    newPage();
    return true;
  };
  const heading = (title, sub = '') => {
    need(64);
    put(title, PAGE.left, y + 10, F.h2);
    if (sub) put(sub, PAGE.left, y + 24, F.small, SECOND);
    y += sub ? 46 : 26;
  };
  // The ear tag: the shape hours ride on in the app, here as a small color key.
  const tag = (x, yy, w, h, color) => {
    const sx = w / 40;
    const sy = h / 48;
    const P = (px, py) => [x + px * sx, yy + py * sy];
    const quad = (from, c, to) => {
      const [x0, y0] = P(...from);
      const [cx, cy] = P(...c);
      const [x1, y1] = P(...to);
      doc.curveTo(x0 + (2 / 3) * (cx - x0), y0 + (2 / 3) * (cy - y0), x1 + (2 / 3) * (cx - x1), y1 + (2 / 3) * (cy - y1), x1, y1);
    };
    const line = (px, py) => doc.lineTo(...P(px, py));
    fill(color);
    doc.moveTo(...P(13, 5));
    quad([13, 5], [13, 0.5], [20, 0.5]);
    quad([20, 0.5], [27, 0.5], [27, 5]);
    line(27, 10.5);
    quad([27, 10.5], [27, 14], [31, 15.2]);
    line(33.5, 16);
    quad([33.5, 16], [38.5, 17.6], [38.5, 23]);
    line(38.5, 40.5);
    quad([38.5, 40.5], [38.5, 47.5], [31.5, 47.5]);
    line(8.5, 47.5);
    quad([8.5, 47.5], [1.5, 47.5], [1.5, 40.5]);
    line(1.5, 23);
    quad([1.5, 23], [1.5, 17.6], [6.5, 16]);
    line(9, 15.2);
    quad([9, 15.2], [13, 14], [13, 10.5]);
    doc.close();
    // The hole, wound the same way and cut out by the even-odd rule.
    const k = 0.5523 * 2.6;
    doc.moveTo(...P(20, 3.6));
    doc.curveTo(...P(20 + k, 3.6), ...P(22.6, 6.2 - k), ...P(22.6, 6.2));
    doc.curveTo(...P(22.6, 6.2 + k), ...P(20 + k, 8.8), ...P(20, 8.8));
    doc.curveTo(...P(20 - k, 8.8), ...P(17.4, 6.2 + k), ...P(17.4, 6.2));
    doc.curveTo(...P(17.4, 6.2 - k), ...P(20 - k, 3.6), ...P(20, 3.6));
    doc.close();
    doc.fillEvenOdd();
  };
  const check = (x, yy, size = 7, color = INK) => {
    stroke(color, 1.3);
    doc.setLineCap('round');
    doc.moveTo(x, yy + size * 0.55);
    doc.lineTo(x + size * 0.36, yy + size * 0.9);
    doc.lineTo(x + size, yy + size * 0.12);
    doc.stroke();
    doc.setLineCap('butt');
  };
  const signature = (s, x, yy, h) => {
    const w = h * s.ratio;
    stroke(PEN, 0.95);
    doc.setLineCap('round');
    for (const pts of s.strokes) {
      if (pts.length < 4) continue;
      doc.moveTo(x + pts[0] * w, yy + pts[1] * h);
      for (let i = 2; i < pts.length; i += 2) doc.lineTo(x + pts[i] * w, yy + pts[i + 1] * h);
      doc.stroke();
    }
    doc.setLineCap('butt');
    return w;
  };
  // A block with a rounded top and a square bottom, for the data end of a column.
  const column = (x, top, w, h, color, round) => {
    if (h <= 0) return;
    fill(color);
    const r = round ? Math.min(3, w / 2, h) : 0;
    if (r > 0.5) {
      doc.roundedRect(x, top, w, h, r, r, 'F');
      if (h > r) doc.rect(x, top + r, w, h - r, 'F');
    } else doc.rect(x, top, w, h, 'F');
  };

  // ----- page one: who, and the record at a glance -----
  const total = sum.totalMinutes;
  // The two experience types with the most hours get a headline figure each.
  const lead = [...sum.byCategory].filter((c) => c.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, 2);

  put(fit(who, W, F.name), PAGE.left, y + 22, F.name);
  y += 40;
  put('Experience record', PAGE.left, y, { font: 'Franklin', style: 'normal', size: 11.5 }, INK);
  const span = sum.first ? ta.fmtSpan(sum.first, sum.last) : '';
  if (span) put(span, RIGHT, y, { font: 'Franklin', style: 'normal', size: 11.5 }, SECOND, 'right');
  y += 15;
  const p = state.profile;
  const idLine = [[p.school, p.gradYear ? `Class of ${p.gradYear}` : ''].filter(Boolean).join(', '), opt.contacts ? p.email : '', opt.contacts ? p.phone : ''].filter(Boolean);
  if (idLine.length) {
    let x = PAGE.left;
    for (const part of idLine) {
      put(part, x, y, F.small, SECOND);
      x += widthOf(part, F.small) + 18;
    }
    y += 12;
  }
  y += 2;
  hair(y, PAGE.left, RIGHT, INK, 1.1);
  y += 18;

  if (p.statement) {
    const lines = wrap(p.statement, W - 60, { font: 'Franklin', style: 'italic', size: 10.5 }).slice(0, 5);
    for (const line of lines) {
      put(line, PAGE.left, y, { font: 'Franklin', style: 'italic', size: 10.5 }, INK);
      y += 14.5;
    }
    y += 8;
  }

  if (!sum.sessions) {
    put('No hours are logged in this date range.', PAGE.left, y + 8, F.body, SECOND);
    y += 30;
  } else {
    // Headline figures.
    const tiles = [
      [ta.fmtHours(total), 'Total hours'],
      ...lead.map((c) => [ta.fmtHours(c.minutes), c.full]),
      [String(sum.placeCount), sum.placeCount === 1 ? 'Place' : 'Places'],
      [ta.fmtHours(sum.signedMinutes), 'Signed off'],
    ];
    const tw = W / tiles.length;
    tiles.forEach(([value, label], i) => {
      const x = PAGE.left + i * tw + (i ? 12 : 0);
      if (i) {
        stroke(HAIR, 0.6);
        doc.line(PAGE.left + i * tw, y - 4, PAGE.left + i * tw, y + 34);
      }
      put(value, x, y + 16, { font: 'Franklin', style: 'bold', size: 21 });
      put(label, x, y + 30, F.small, SECOND);
    });
    y += 52;
    const months = ta.monthKey(sum.first) === ta.monthKey(sum.last) ? 1 : sum.byMonth.length;
    const glance = `${ta.plural(sum.sessions, 'entry', 'entries')} over ${ta.plural(months, 'month')}` +
      (sum.byAnimal.length ? `, across ${ta.plural(sum.byAnimal.length, 'animal type')}` : '') +
      `. ${sum.signedMinutes > 0 ? `${Math.round((sum.signedMinutes / total) * 100)}% of the hours carry a supervisor's signature.` : ''}`;
    put(glance, PAGE.left, y, F.body, SECOND);
    y += 28;

    // One whole, split by experience type.
    put('Hours by experience type', PAGE.left, y + 10, F.h2);
    y += 22;
    const parts = sum.byCategory.filter((c) => c.minutes > 0);
    const gap = 2;
    const barH = 22;
    const usable = W - gap * (parts.length - 1);
    let bx = PAGE.left;
    for (const c of parts) {
      const w = Math.max(3, (c.minutes / total) * usable);
      fill(CAT[c.id]);
      doc.roundedRect(bx, y, w, barH, 3, 3, 'F');
      const share = `${Math.round((c.minutes / total) * 100)}%`;
      if (widthOf(share, F.smallBold) + 12 <= w) put(share, bx + 6, y + 14.5, F.smallBold, ON[c.id]);
      bx += w + gap;
    }
    y += barH + 14;
    const colW = W / 3;
    parts.forEach((c, i) => {
      const x = PAGE.left + (i % 3) * colW;
      const yy = y + Math.floor(i / 3) * 27;
      tag(x, yy - 9.5, 9.5, 11.4, CAT[c.id]);
      put(c.full, x + 15, yy, F.bodyBold);
      put(`${ta.hoursWord(c.minutes)}, ${ta.plural(c.sessions, 'entry', 'entries')}`, x + 15, yy + 11.5, F.small, SECOND);
    });
    y += Math.ceil(parts.length / 3) * 27 + 14;

    // Hours over time, stacked by type.
    need(160);
    const series = ta.bucket(ta.recentMonths(sum.byMonth, Infinity, 6));
    put(`Hours by ${series.unit}`, PAGE.left, y + 10, F.h2);
    y += 24;
    const plotH = 112;
    const axisW = 26;
    const plotX = PAGE.left + axisW;
    const plotW = W - axisW;
    const peak = Math.max(...series.items.map((m) => m.total), 60);
    const scale = ta.niceScale(peak / 60);
    for (const t of scale.ticks) {
      const ty = y + plotH - (t / scale.max) * plotH;
      hair(ty, plotX, RIGHT, t === 0 ? RULE : HAIR, t === 0 ? 0.7 : 0.5);
      put(String(t), plotX - 6, ty + 2.6, F.tiny, SECOND, 'right');
    }
    const slot = plotW / series.items.length;
    const cw = Math.min(22, slot * 0.64);
    const everyOther = slot < 17;
    series.items.forEach((m, i) => {
      const x = plotX + i * slot + (slot - cw) / 2;
      let base = y + plotH;
      const stack = ta.CATEGORIES.filter((c) => m.parts[c.id] > 0);
      stack.forEach((c, k) => {
        const h = (m.parts[c.id] / 60 / scale.max) * plotH;
        const trim = k > 0 && h > 2.4 ? 1.4 : 0;
        column(x, base - h, cw, Math.max(0.8, h - trim), CAT[c.id], k === stack.length - 1);
        base -= h;
      });
      if (!everyOther || i % 2 === 0) put(m.label, x + cw / 2, y + plotH + 11, F.tiny, SECOND, 'center');
      if (m.mark) put(m.mark, x + cw / 2, y + plotH + 20.5, F.tiny, SECOND, 'center');
    });
    y += plotH + 40;

    // Animal types on the left, places on the right. A record with no animal hours
    // (clubs, service and jobs only) gives the places the whole width.
    need(150);
    const withAnimals = sum.byAnimal.length > 0;
    const half = withAnimals ? (W - 28) / 2 : W;
    const top = y;
    if (withAnimals) put('Animal types', PAGE.left, y + 10, F.h2);
    let ly = y + 28;
    const maxAnimal = Math.max(...sum.byAnimal.map((a) => a.minutes), 1);
    const labelW = 96;
    const valueW = 34;
    for (const a of sum.byAnimal) {
      put(a.name, PAGE.left, ly, F.small);
      const bw = Math.max(2, (a.minutes / maxAnimal) * (half - labelW - valueW));
      fill(NEUTRAL_BAR);
      doc.roundedRect(PAGE.left + labelW, ly - 7, bw, 8, 2, 2, 'F');
      doc.rect(PAGE.left + labelW, ly - 7, Math.min(2, bw), 8, 'F');
      put(ta.fmtHours(a.minutes), PAGE.left + labelW + bw + 5, ly, F.smallBold);
      ly += 15.5;
    }
    if (sum.byAnimal.length) {
      ly += 2;
      for (const line of wrap('Hours of every entry that involved the animal type. An entry can count toward more than one.', half, F.tiny)) {
        put(line, PAGE.left, ly, F.tiny, SECOND);
        ly += 9.5;
      }
    }

    const rx = withAnimals ? PAGE.left + half + 28 : PAGE.left;
    put('Places', rx, top + 10, F.h2);
    let ry = top + 28;
    const shown = sum.byPlace.slice(0, sum.byPlace.length <= 8 ? 8 : 7);
    for (const pp of shown) {
      const hours = ta.fmtHours(pp.minutes);
      put(fit(pp.place.name, half - widthOf(hours, F.smallBold) - 12, F.small), rx, ry, F.small);
      put(hours, rx + half, ry, F.smallBold, INK, 'right');
      ry += 15.5;
    }
    if (sum.byPlace.length > shown.length) {
      const rest = sum.byPlace.slice(shown.length);
      put(`and ${ta.plural(rest.length, 'more place')}`, rx, ry, F.small, SECOND);
      put(ta.fmtHours(rest.reduce((n, x) => n + x.minutes, 0)), rx + half, ry, F.smallBold, INK, 'right');
      ry += 15.5;
    }
    y = Math.max(ly, ry) + 6;
  }

  // ----- each place: who supervised, what was done, and the sign-offs -----
  if (opt.places && sum.byPlace.length) {
    newPage();
    heading('Experience by place', 'Each place, with who supervised, what the work was, and the hours by type.');
    const signoffs = ta.live(state.signoffs);
    for (const pp of sum.byPlace) {
      const pl = pp.place;
      const sup = pl.supervisor;
      const supLine = [[sup.name, sup.title].filter(Boolean).join(', '), opt.contacts ? sup.email : '', opt.contacts ? sup.phone : ''].filter(Boolean);
      const duties = pl.duties || ta.dutiesFromTasks(pp.tasks.slice(0, 8).map(([name]) => name));
      const dutyLines = duties ? wrap(duties, W - 76, F.small) : [];
      const animals = pp.animals.map((id) => ta.animalOf(id).name).join(', ');
      const signs = signoffs
        .filter((s) => s.placeId === pl.id)
        .map((s) => ({ s, minutes: ta.signoffMinutes(state, s, sum.signed), count: s.items.filter((it) => sum.signed.get(it.id) === s).length }))
        .filter((x) => x.minutes > 0)
        .sort((a, b) => String(a.s.signedAt).localeCompare(String(b.s.signedAt)));
      const signH = opt.signatures ? signs.length * 34 : signs.length ? 13 : 0;
      const rows = 1 + (pl.role ? 1 : 0) + (supLine.length ? 1 : 0) + (animals ? 1 : 0);
      const blockH = 30 + pp.parts.length * 13 + rows * 12.5 + dutyLines.length * 11.5 + signH + 22;
      need(Math.min(blockH, FLOOR - PAGE.top));

      const hours = ta.hoursWord(pp.minutes);
      put(fit(pl.name, W - widthOf(hours, { font: 'Franklin', style: 'bold', size: 11.5 }) - 16, { font: 'Franklin', style: 'bold', size: 11.5 }), PAGE.left, y + 9, { font: 'Franklin', style: 'bold', size: 11.5 });
      put(hours, RIGHT, y + 9, { font: 'Franklin', style: 'bold', size: 11.5 }, INK, 'right');
      y += 22;
      put([pl.type, ta.placeLine(pl)].filter(Boolean).join(', '), PAGE.left, y, F.small, SECOND);
      put(`${ta.plural(pp.sessions, 'entry', 'entries')}, ${ta.fmtDateSpan(pp.first, pp.last)}`, RIGHT, y, F.small, SECOND, 'right');
      y += 15;
      for (const part of pp.parts) {
        tag(PAGE.left, y - 8.4, 8.4, 10, CAT[part.id]);
        put(ta.categoryOf(part.id).full, PAGE.left + 13, y, F.smallBold);
        put(`${ta.hoursWord(part.minutes)}, about ${ta.weeklyWord(part.activeWeeklyMinutes)} a week in ${ta.plural(part.activeWeeks, 'week')}`, PAGE.left + 13 + widthOf(ta.categoryOf(part.id).full, F.smallBold) + 9, y, F.small, SECOND);
        y += 13;
      }
      y += 2;
      const row = (label, value) => {
        put(label, PAGE.left, y, F.small, SECOND);
        let x = PAGE.left + 76;
        for (const piece of [value].flat()) {
          put(fit(piece, RIGHT - x, F.small), x, y, F.small);
          x += widthOf(piece, F.small) + 16;
        }
        y += 12.5;
      };
      if (pl.role) row('Role', pl.role);
      if (supLine.length) row('Supervisor', supLine);
      if (animals) row('Animal types', animals);
      if (dutyLines.length) {
        put('Work', PAGE.left, y, F.small, SECOND);
        for (const line of dutyLines) {
          put(line, PAGE.left + 76, y, F.small);
          y += 11.5;
        }
        y += 1;
      }
      if (signs.length && opt.signatures) {
        for (const { s, minutes, count } of signs) {
          need(34);
          put('Signed off', PAGE.left, y + 16, F.small, SECOND);
          const sw = signature(s, PAGE.left + 76, y + 1, 24);
          hair(y + 27, PAGE.left + 76, PAGE.left + 76 + Math.max(sw, 84), RULE, 0.5);
          const tx = PAGE.left + 76 + Math.max(sw, 84) + 14;
          put(fit([s.signer, s.title].filter(Boolean).join(', '), RIGHT - tx, F.smallBold), tx, y + 12, F.smallBold);
          put(`${ta.fmtStamp(s.signedAt)}, for ${ta.hoursWord(minutes)} across ${ta.plural(count, 'entry', 'entries')}`, tx, y + 23.5, F.small, SECOND);
          y += 34;
        }
      } else if (signs.length) {
        row('Signed off', `${ta.hoursWord(pp.signedMinutes)} of ${ta.fmtHours(pp.minutes)}`);
      }
      y += 8;
      hair(y);
      y += 14;
    }
  }

  // ----- the full log -----
  if (opt.log && sum.entries.length) {
    newPage();
    heading('Detailed log', `${ta.plural(sum.sessions, 'entry', 'entries')}, oldest first. A check marks hours the supervisor signed off.`);
    const places = new Map(ta.live(state.places).map((pl) => [pl.id, pl]));
    const col = { date: PAGE.left, place: PAGE.left + 60, type: PAGE.left + 182, what: PAGE.left + 262, hours: RIGHT - 44, signed: RIGHT - 9 };
    const widths = { place: 114, type: 62, what: col.hours - 32 - col.what };
    const head = () => {
      put('Date', col.date, y, F.smallBold, SECOND);
      put('Place', col.place, y, F.smallBold, SECOND);
      put('Type', col.type, y, F.smallBold, SECOND);
      put('What I did', col.what, y, F.smallBold, SECOND);
      put('Hours', col.hours, y, F.smallBold, SECOND, 'right');
      put('Signed', RIGHT, y, F.smallBold, SECOND, 'right');
      y += 6;
      hair(y, PAGE.left, RIGHT, RULE, 0.7);
      y += 13;
    };
    y += 4;
    head();
    const LH = 10.6;
    for (const e of sum.entries) {
      const pl = places.get(e.placeId);
      const placeLines = wrap(pl ? pl.name : 'Removed place', widths.place, F.small).slice(0, 3);
      const taskLines = e.tasks.length ? wrap(e.tasks.join(', '), widths.what, F.small) : [];
      const noteLines = opt.notes && e.notes ? wrap(e.notes, widths.what, { ...F.quote, size: 8.5 }) : [];
      const typeLines = wrap(ta.categoryOf(e.category).name, widths.type, F.small);
      const dateLines = e.endDate ? [`${ta.fmtDate(e.date, { year: e.date.slice(0, 4) !== e.endDate.slice(0, 4) })} to`, ta.fmtDate(e.endDate)] : [ta.fmtDate(e.date)];
      const lines = Math.max(placeLines.length, typeLines.length, dateLines.length, taskLines.length + noteLines.length, 1);
      if (need((lines - 1) * LH + 9)) {
        y += 8;
        head();
      }
      dateLines.forEach((line, i) => put(line, col.date, y + i * LH, F.small));
      placeLines.forEach((line, i) => put(line, col.place, y + i * LH, F.small));
      tag(col.type, y - 7.8, 7.6, 9.1, CAT[e.category]);
      typeLines.forEach((line, i) => put(line, col.type + 11.5, y + i * LH, F.small));
      taskLines.forEach((line, i) => put(line, col.what, y + i * LH, F.small));
      noteLines.forEach((line, i) => put(line, col.what, y + (taskLines.length + i) * LH, { ...F.quote, size: 8.5 }, SECOND));
      put(ta.fmtHours(e.minutes), col.hours, y, F.smallBold, INK, 'right');
      if (sum.signed.has(e.id)) check(col.signed - 8, y - 7, 7.5);
      const bottom = y + (lines - 1) * LH + 6;
      hair(bottom);
      y = bottom + 12;
    }
    y += 2;
    need(16);
    put('Total', col.date, y, F.bodyBold);
    put(ta.fmtHours(sum.totalMinutes), col.hours, y, F.bodyBold, INK, 'right');
    y += 18;
  }

  // ----- highlights, in the student's own words, and the closing note -----
  const picks = opt.highlights ? sum.highlights.slice(0, 10) : [];
  const places = new Map(ta.live(state.places).map((pl) => [pl.id, pl]));
  const items = picks.map((e) => {
    const lines = wrap(e.notes, W - 110, F.quote);
    return { e, lines, height: Math.max(lines.length * 13, 24) + 10 };
  });
  const note =
    sum.signedMinutes > 0
      ? wrap(
          'About sign-offs: each supervisor reviewed a list of entries in the Tag Along app and signed on the screen. An entry that is edited afterward no longer counts as signed.' +
            (opt.contacts ? ' Supervisors can be reached at the contacts listed with each place.' : ''),
          W,
          F.tiny,
        )
      : [];
  const noteH = note.length ? note.length * 10 + 20 : 0;
  if (items.length) {
    // Keep the section whole: if it will not fit under what is already on the page, it starts a fresh one.
    const sectionH = 62 + items.reduce((n, it) => n + it.height, 0) + noteH;
    if (y + sectionH > FLOOR && sectionH <= FLOOR - PAGE.top) newPage();
    else y += 8;
    heading('Highlights', 'Moments marked as highlights, in my own words. Newest first.');
    for (const { e, lines, height } of items) {
      need(height);
      put(ta.fmtDate(e.date), PAGE.left, y, F.smallBold);
      const pl = places.get(e.placeId);
      wrap(pl ? pl.name : '', 96, F.tiny)
        .slice(0, 2)
        .forEach((line, i) => put(line, PAGE.left, y + 10.5 + i * 9.5, F.tiny, SECOND));
      lines.forEach((line, i) => put(line, PAGE.left + 110, y + i * 13, F.quote));
      y += height;
    }
  }
  if (note.length) {
    need(noteH);
    y += 6;
    note.forEach((line, i) => put(line, PAGE.left, y + i * 10, F.tiny, SECOND));
    y += note.length * 10;
  }

  const pages = doc.getNumberOfPages();
  const stamp = `Prepared ${ta.fmtDate(ta.ymd(now))}`;
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    hair(PAGE.h - 38, PAGE.left, RIGHT, HAIR, 0.6);
    put(i === 1 ? stamp : `${who}, experience record`, PAGE.left, PAGE.h - 26, F.tiny, SECOND);
    put(`Page ${i} of ${pages}`, RIGHT, PAGE.h - 26, F.tiny, SECOND, 'right');
    if (sample) {
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.07 }));
      use({ font: 'Franklin', style: 'bold', size: 96 }, INK);
      doc.text('Sample', PAGE.w / 2, PAGE.h / 2 + 40, { align: 'center', angle: 32 });
      doc.restoreGraphicsState();
    }
  }
  doc.setProperties({ title: `Experience record${state.profile.name ? `: ${pdfText(state.profile.name)}` : ''}`, author: pdfText(state.profile.name), subject: 'Experience record', creator: `Tag Along ${ta.VERSION}` });

  const fileName = `${sample ? 'Sample' : ta.fileStem(state.profile.name)}-experience-record-${ta.ymd(now)}.pdf`;
  return { doc, pages, fileName, summary: sum };
}
