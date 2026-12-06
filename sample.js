// Made-up hours for trying the app out. Every place and person here is invented,
// every item is marked as a sample, and the PDF stamps "Sample" across each page.
import * as vr from './core.js';

export const SAMPLE_PROFILE = Object.freeze({
  name: vr.SAMPLE_NAME,
  school: 'Sample High School',
  gradYear: '',
  email: 'student@example.com',
  phone: '',
  statement:
    'I grew up around cattle and rescue dogs, and I want to practice mixed animal medicine in a rural community. These hours are how I am finding out what that work really takes.',
});

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A pen-like scribble, so a sample sign-off has something on its line.
function scribble(seed) {
  const r = rng(seed);
  const first = [];
  const loops = 3 + Math.floor(r() * 2);
  const lean = 0.05 + r() * 0.05;
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const x = 0.08 + t * 0.7 + Math.sin(t * Math.PI * 2 * loops) * lean;
    const y = 0.52 - Math.sin(t * Math.PI * 2 * loops + 0.6) * (0.3 - t * 0.2) - (i < 12 ? (12 - i) * 0.012 : 0);
    first.push(x, y);
  }
  const under = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    under.push(0.2 + t * 0.7, 0.8 - Math.sin(t * Math.PI) * 0.05 + t * 0.03);
  }
  return [first, under];
}

const NOTES = {
  clinic: [
    ['Watched a spay from prep to recovery. Dr. Hale explained each layer as she closed.', true],
    ['Held for nail trims and blood draws. Learned the side restraint for cats.', false],
    ['Ran fecal floats and found roundworm eggs under the scope on my own.', true],
    ['Dental day. Charted while the tech scaled and polished.', false],
    ['A dog came in after eating chocolate. Watched the team work the case from start to finish.', true],
    ['Helped position a hip series for radiographs and saw how sedation changes the plan.', false],
    ['Sat in on a hard talk about end of life care. Learned how much listening matters.', true],
    ['Counted and labeled prescriptions with the tech, then restocked exam rooms.', false],
    ['Puppy visits all morning. Practiced reading body language before reaching in.', false],
    ['Watched an ultrasound on a cat with kidney trouble and learned what the vet was looking for.', false],
    ['Prepped surgical packs and learned why every instrument has its place.', false],
    ['Shadowed a senior dog wellness exam and saw how bloodwork guides the plan.', false],
    ['Helped calm a frightened cat with a towel wrap. It worked better than more hands.', true],
  ],
  shelter: [
    ['Worked with a shy hound until she took treats from my hand.', true],
    ['Intake day. Weighed and scanned eleven new dogs for microchips.', false],
    ['Adoption event at the feed store. Three dogs went home.', true],
    ['Deep cleaned the cat room and learned the order that keeps illness from spreading.', false],
    ['Walked the long term dogs and wrote notes for their adoption cards.', false],
    ['Helped with a vaccine clinic line and kept the paperwork straight.', false],
  ],
  farm: [
    ['Worked calves through the chute for tags and vaccines.', false],
    ['Bottle fed a twin calf and walked the fence line.', false],
    ['Moved the herd to the back pasture and checked water.', false],
  ],
  farmVet: [
    ['Herd health day. Dr. Boone checked forty cows for pregnancy and I recorded every result.', true],
    ['Helped Dr. Boone treat a calf with pinkeye and learned to spot it early.', true],
  ],
  barn: [
    ['Groomed and tacked up for lessons, then walked beside a rider for an hour.', false],
    ['Learned to pick hooves and check for heat in the legs.', false],
  ],
  lab: [
    ['Ran egg counts on goat samples and entered the results.', false],
    ['Presented our counts to the lab group on the last day.', true],
  ],
};

const SHOWS = [
  'District livestock show. Showed two heifers and helped younger members get ready for the ring.',
  'Winter show. Placed third in showmanship and learned more from the judge than from the ribbon.',
  'Fall show. Ran the wash rack schedule for the whole club this time.',
];

export function buildSample(now = new Date()) {
  const state = vr.emptyState();
  const r = rng(20261);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = vr.addDays(today, -7 * 68);
  const at = (d, h = 18) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0);
  const place = (input) => vr.savePlace(state, { ...input, sample: true }, at(start, 9)).place;

  const clinic = place({
    name: 'Pine Hollow Animal Clinic (sample)', type: 'Veterinary clinic', city: 'Pine Hollow', region: 'MS', category: 'vet', role: 'Volunteer assistant',
    supervisor: { name: 'Dr. Morgan Hale', title: 'DVM, owner', email: 'mhale@example.com', phone: '555-0142' },
    duties: 'Shadowed and assisted in a three doctor small animal practice: restraint, kennel care, lab work, radiograph positioning, and observing exams, surgery and dentistry.',
  });
  const shelter = place({
    name: 'Second Chance Animal Shelter (sample)', type: 'Animal shelter or rescue', city: 'Pine Hollow', region: 'MS', category: 'animal', role: 'Kennel volunteer',
    supervisor: { name: 'Jamie Ortiz', title: 'Shelter manager', email: 'jortiz@example.com', phone: '555-0118' },
  });
  const farm = place({
    name: 'Twin Creeks Cattle Farm (sample)', type: 'Farm or ranch', city: 'Creekside', region: 'MS', category: 'animal', role: 'Farm hand',
    supervisor: { name: 'Chris Dalton', title: 'Owner', email: 'cdalton@example.com', phone: '555-0167' },
  });
  const barn = place({
    name: 'Bright Path Therapeutic Riding (sample)', type: 'Stable or barn', city: 'Creekside', region: 'MS', category: 'animal', role: 'Barn volunteer',
    supervisor: { name: 'Pat Sullivan', title: 'Program director', email: 'psullivan@example.com', phone: '' },
  });
  const lab = place({
    name: 'University Summer Parasitology Program (sample)', type: 'Research lab', city: 'College Town', region: 'MS', category: 'research', role: 'Summer research student',
    supervisor: { name: 'Dr. Sam Whitfield', title: 'PhD, lab director', email: 'swhitfield@example.com', phone: '' },
  });
  const pantry = place({
    name: 'County Food Pantry (sample)', type: 'Community organization', city: 'Pine Hollow', region: 'MS', category: 'volunteer', role: 'Volunteer',
    supervisor: { name: 'Dana Price', title: 'Volunteer coordinator', email: '', phone: '555-0190' },
  });
  const club = place({
    name: 'County Livestock Club (sample)', type: 'School or club', city: 'Pine Hollow', region: 'MS', category: 'extracurricular', role: 'Member, club secretary',
    supervisor: { name: 'Lee Carter', title: 'Club advisor', email: '', phone: '' },
  });

  const pick = (list, n) => {
    const pool = [...list];
    const out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    return out;
  };
  // Each note is used once, so the sample log never repeats itself.
  const unused = Object.fromEntries(Object.entries(NOTES).map(([key, list]) => [key, [...list]]));
  const note = (key, chance) => {
    if (r() > chance || !unused[key].length) return {};
    const [notes, highlight] = unused[key].splice(Math.floor(r() * unused[key].length), 1)[0];
    return { notes, highlight };
  };
  const add = (p, d, fields) => {
    const res = vr.saveEntry(state, { placeId: p.id, date: vr.ymd(d), sample: true, ...fields }, at(d));
    return res.ok ? res.entry : null;
  };
  const clock = (h, m = 0) => `${vr.pad2(h)}:${vr.pad2(m)}`;
  let shows = 0;

  for (let d = start; d <= today; d = vr.addDays(d, 1)) {
    const dow = d.getDay();
    const month = d.getMonth();
    const week = Math.floor((d - start) / (7 * 86400000));
    const summer = month === 5 || month === 6;

    // Saturday mornings at the clinic, most weeks.
    if (dow === 6 && r() < 0.8) {
      const long = r() < 0.25;
      add(clinic, d, { start: clock(8), end: clock(long ? 13 : 12), minutes: long ? 300 : 240, category: 'vet', animals: r() < 0.15 ? ['small', 'exotic'] : ['small'], tasks: pick(vr.TASKS.vet.slice(0, 11), 3 + Math.floor(r() * 2)), ...note('clinic', 0.16) });
    }
    // Two summer weekdays at the clinic.
    if (summer && (dow === 2 || dow === 4) && r() < 0.8) {
      add(clinic, d, { start: clock(8), end: clock(14), minutes: 360, category: 'vet', animals: ['small'], tasks: pick(vr.TASKS.vet, 4), ...note('clinic', 0.2) });
    }
    // Shelter on Wednesday evenings during school.
    if (!summer && dow === 3 && r() < 0.72) {
      add(shelter, d, { start: clock(16, 30), end: clock(18, 30), minutes: 120, category: 'animal', animals: ['small'], tasks: pick(vr.TASKS.animal.slice(0, 8), 3), ...note('shelter', 0.12) });
    }
    // A farm work day about once a month, and a herd health day with the vet twice a year.
    if (dow === 0 && week % 4 === 1 && r() < 0.9) {
      const withVet = week % 24 === 5;
      if (withVet) add(farm, d, { start: clock(7), end: clock(13), minutes: 360, category: 'vet', animals: ['food'], tasks: ['Farm calls', 'Animal restraint', 'Vaccines and treatments', 'Records and front desk'], ...note('farmVet', 1) });
      else add(farm, d, { start: clock(7), end: clock(12), minutes: 300, category: 'animal', animals: ['food'], tasks: pick(['Feeding and watering', 'Herd work', 'Handling and restraint', 'Giving medication', 'Transport'], 3), ...note('farm', 0.3) });
    }
    // The riding program runs in spring and fall.
    if (dow === 0 && week % 2 === 0 && [2, 3, 4, 8, 9, 10].includes(month) && r() < 0.8) {
      add(barn, d, { start: clock(14), end: clock(17), minutes: 180, category: 'animal', animals: ['equine'], tasks: pick(['Grooming', 'Riding and groundwork', 'Feeding and watering', 'Cleaning enclosures', 'Handling and restraint'], 3), ...note('barn', 0.2) });
    }
    // Two weeks of summer research.
    if (month === 6 && d.getDate() >= 8 && d.getDate() <= 19 && dow >= 1 && dow <= 5) {
      add(lab, d, { start: clock(9), end: clock(15), minutes: 360, category: 'research', animals: ['food', 'lab'], tasks: pick(vr.TASKS.research, 3), ...note('lab', 0.35) });
    }
    // Food pantry on the second Saturday afternoon.
    if (dow === 6 && d.getDate() >= 8 && d.getDate() <= 14 && r() < 0.85) {
      add(pantry, d, { start: clock(13), end: clock(16), minutes: 180, category: 'volunteer', tasks: pick(vr.TASKS.volunteer, 2) });
    }
    // Club meeting on the first Monday, plus two show days a year.
    if (dow === 1 && d.getDate() <= 7 && !summer) {
      add(club, d, { start: clock(18), end: clock(19, 30), minutes: 90, category: 'extracurricular', tasks: r() < 0.4 ? ['Meeting', 'Leadership role'] : ['Meeting'] });
    }
    if (dow === 5 && (month === 1 || month === 9) && d.getDate() >= 15 && d.getDate() <= 21) {
      add(club, d, { start: clock(7), end: clock(15), minutes: 480, category: 'extracurricular', tasks: ['Competition', 'Community project'], notes: SHOWS[shows % SHOWS.length], highlight: shows === 0 });
      shows += 1;
    }
  }

  // Sign-offs: the clinic twice, the shelter and the barn once each. Recent hours stay unsigned.
  const sign = (p, signer, title, from, to, seed) => {
    const ids = vr.live(state.entries).filter((e) => e.placeId === p.id && e.date >= vr.ymd(from) && e.date <= vr.ymd(to)).map((e) => e.id);
    if (ids.length) vr.addSignoff(state, { placeId: p.id, entryIds: ids, signer, title, strokes: scribble(seed), ratio: 3, sample: true }, at(vr.addDays(to, 1), 12));
  };
  sign(clinic, 'Dr. Morgan Hale', 'DVM, owner', start, vr.addDays(today, -7 * 30), 11);
  sign(clinic, 'Dr. Morgan Hale', 'DVM, owner', vr.addDays(today, -7 * 30 + 1), vr.addDays(today, -7 * 5), 12);
  sign(shelter, 'Jamie Ortiz', 'Shelter manager', start, vr.addDays(today, -7 * 12), 21);
  sign(barn, 'Pat Sullivan', 'Program director', start, vr.addDays(today, -7 * 8), 31);
  sign(farm, 'Chris Dalton', 'Owner', start, vr.addDays(today, -7 * 20), 41);

  return state;
}
