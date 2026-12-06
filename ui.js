// Vet Rounds building blocks: elements, icons, the ear tag, sheets and toasts.
// Nothing in here knows about the record.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'circle', 'rect', 'line', 'text', 'g', 'title']);

export function el(tag, props, ...kids) {
  const svg = SVG_TAGS.has(tag);
  const node = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'value' && !svg) node.value = v;
    else if (k === 'checked' || k === 'disabled') node[k] = Boolean(v);
    else if (k === 'vars') for (const [name, val] of Object.entries(v)) node.style.setProperty(name, val); // CSS variables, set through the style object so the page's security policy allows it
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === '') continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

// ---------- icons: 24 by 24, drawn with one stroke ----------

const ICONS = {
  home: 'M4 11.5 12 4l8 7.5M6.5 9.8v9.7h11V9.8',
  log: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01',
  plus: 'M12 5v14M5 12h14',
  places: 'M12 21s-6.5-5.4-6.5-10.4a6.5 6.5 0 0 1 13 0C18.5 15.6 12 21 12 21zM12 12.6a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
  share: 'M12 15V4M8 7.6 12 4l4 3.6M5 12.5V20h14v-7.5',
  settings: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.5 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
  clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6 6 18',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7',
  pen: 'M3.5 18.5c2.5-4.5 4.2-8.5 6-8.5 1.8 0 .8 5.5 3 5.5 1.8 0 2.4-3 4-3 1.3 0 1.5 2 4 2',
  copy: 'M9 9h10.5v11.5H9zM5 15V3.5h10',
  warn: 'M12 4 2.8 19.5h18.4L12 4zM12 10v4.5M12 17.2v.3',
  play: 'M8 5.5v13l10.5-6.5z',
  download: 'M12 4v11M8 11.5l4 3.5 4-3.5M5 19.5h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.8-3.8',
  sync: 'M4.5 12a7.5 7.5 0 0 1 13-5M19.5 12a7.5 7.5 0 0 1-13 5M17.5 3v4h-4M6.5 21v-4h4',
  minus: 'M5 12h14',
  doc: 'M7 3.5h7l4 4V20.5H7zM14 3.5V8h4M10 12.5h5M10 16h5',
  table: 'M4 5.5h16v13H4zM4 10h16M4 14.5h16M10 5.5v13',
  shield: 'M12 3.5 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-2.5z',
};
export function icon(name, size = 22, width = 2) {
  return el(
    'svg',
    { class: 'icon', viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' },
    el('path', { d: ICONS[name], fill: name === 'play' ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  );
}
export const filledStar = (size = 18) =>
  el('svg', { class: 'icon star', viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' }, el('path', { d: ICONS.star, fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));

// ---------- the ear tag ----------

// The same outline the PDF draws: a body, a neck and a punched hole.
const TAG_PATH =
  'M13 5Q13 .5 20 .5Q27 .5 27 5V10.5Q27 14 31 15.2L33.5 16Q38.5 17.6 38.5 23V40.5Q38.5 47.5 31.5 47.5H8.5Q1.5 47.5 1.5 40.5V23Q1.5 17.6 6.5 16L9 15.2Q13 14 13 10.5ZM20 3.6a2.6 2.6 0 1 0 .01 0Z';
// A tag in a category's color. With a label it carries a number; without, it is a color key.
export function tag(category, label = '', size = 40) {
  const text = String(label);
  const scale = text.length <= 2 ? 17 : text.length === 3 ? 14.5 : text.length === 4 ? 12 : text.length === 5 ? 10 : 8.4;
  return el(
    'svg',
    { class: `tag c-${category}`, viewBox: '0 0 40 48', width: size, height: Math.round(size * 1.2), 'aria-hidden': 'true' },
    el('path', { d: TAG_PATH, 'fill-rule': 'evenodd' }),
    text ? el('text', { x: 20, y: 31.5 + scale * 0.36, 'text-anchor': 'middle', 'font-size': scale }, text) : null,
  );
}

// ---------- toasts ----------

let toastTimer = 0;
export function toast(message, action = null, ms = 5000) {
  const box = document.getElementById('toasts');
  const node = el('div', { class: 'toast' }, el('span', {}, message));
  const gone = () => {
    node.remove();
    if (!box.childElementCount && box.hidePopover && box.matches(':popover-open')) box.hidePopover();
  };
  if (action) {
    node.append(
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            gone();
            action.run();
          },
        },
        action.label,
      ),
    );
  }
  box.replaceChildren(node);
  // The popover layer keeps a toast above any open sheet.
  if (box.showPopover) {
    try {
      if (!box.hasAttribute('popover')) box.setAttribute('popover', 'manual');
      if (box.matches(':popover-open')) box.hidePopover();
      box.showPopover();
    } catch {
      // Older browsers: the plain fixed position still works when no sheet is open.
    }
  }
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(gone, ms);
}

// ---------- sheets ----------

// A sheet slides up from the bottom on a phone and sits in the middle on a wide screen.
// build(close, fill) returns { title, body, foot }. fill() redraws it in place.
// A sheet marked easy also closes on a tap outside it; forms are not, so a stray tap loses nothing.
export function openSheet(build, { full = false, label = '', easy = false } = {}) {
  const body = el('div', { class: 'sheet-body', tabindex: '-1' });
  const dlg = el('dialog', { class: `sheet${full ? ' full' : ''}`, 'aria-label': label }, body);
  let onClose = null;
  const close = () => {
    if (dlg.open) dlg.close();
  };
  const fill = () => {
    const parts = build(close, fill);
    const keep = body.scrollTop;
    body.replaceChildren(
      el(
        'header',
        { class: 'sheet-head' },
        el('h2', {}, parts.title),
        el('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Close', onclick: close }, icon('close')),
      ),
      el('div', { class: 'sheet-main' }, parts.body),
      parts.foot ? el('footer', { class: 'sheet-foot' }, parts.foot) : null,
    );
    body.scrollTop = keep;
    onClose = parts.onClose || null;
  };
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (onClose) onClose();
  });
  if (easy) {
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) close();
    });
  }
  fill();
  document.body.append(dlg);
  dlg.showModal();
  body.focus({ preventScroll: true });
  return { dlg, close, fill };
}

// A short yes or no question.
export function confirmSheet({ title, message, yes, danger = false, onYes }) {
  openSheet(
    (close) => ({
      title,
      body: el('p', { class: 'lede' }, message),
      foot: [
        el('button', { class: 'btn quiet', type: 'button', onclick: close }, 'Cancel'),
        el(
          'button',
          {
            class: `btn${danger ? ' danger' : ''}`,
            type: 'button',
            onclick: () => {
              close();
              onYes();
            },
          },
          yes,
        ),
      ],
    }),
    { label: title, easy: true },
  );
}

// ---------- form pieces ----------

export const field = (label, control, hint) => el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), control, hint ? el('span', { class: 'hint' }, hint) : null);
export const group = (label, control, hint) => el('div', { class: 'field', role: 'group', 'aria-label': label }, el('span', { class: 'field-label' }, label), control, hint ? el('span', { class: 'hint' }, hint) : null);
export const input = (props) => el('input', { type: 'text', autocomplete: 'off', ...props });
export const btn = (label, onclick, kind = '', lead = null) => el('button', { class: `btn ${kind}`.trim(), type: 'button', onclick }, lead, label);
export const linkBtn = (label, onclick, kind = '') => el('button', { class: `link ${kind}`.trim(), type: 'button', onclick }, label);

// One choice out of a few, as a row of pills.
export function choice(name, options, value, onChange) {
  return el(
    'div',
    { class: 'chips', role: 'radiogroup' },
    options.map(([val, label, lead]) => {
      const radio = el('input', { type: 'radio', name, value: val, checked: val === value });
      radio.addEventListener('change', () => onChange(val));
      return el('label', { class: 'chip' }, radio, el('span', {}, lead || null, label));
    }),
  );
}
// Any number of choices, as pills that toggle.
export function toggles(options, picked, onChange) {
  return el(
    'div',
    { class: 'chips' },
    options.map(([val, label]) => {
      const box = el('input', { type: 'checkbox', value: val, checked: picked.includes(val) });
      box.addEventListener('change', () => onChange(val, box.checked));
      return el('label', { class: 'chip' }, box, el('span', {}, label));
    }),
  );
}

// Copies text, with a fallback for browsers that refuse the clipboard call.
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = el('textarea', { class: 'offscreen', readonly: true });
    area.value = text;
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

// Hands a file to the phone's share sheet when there is one, and downloads it otherwise.
export function canShareFile(file) {
  try {
    return Boolean(navigator.canShare && navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name, class: 'offscreen' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
