# Tag Along

An experience log for a high school student who is thinking about vet school. It keeps camp days, shadowing, service hours, clubs and jobs in one place, collects supervisor signatures, and turns the record into a PDF worth handing to a counselor, a scholarship committee or a college.

Live at https://creekdawg12.github.io/tag-along/ (add it to the iPhone home screen).

## What it does

- **Log an entry in a few taps.** Pick the place, the hours and what you did. The next entry at the same place comes prefilled from the last one.
- **Or run a timer.** Start it on arrival, stop it on the way out. It keeps running with the app closed and rounds to the quarter hour.
- **More than one day at once.** A camp week, a trip, or a season of past hours can go in as one entry with a first day, a last day and the total hours.
- **Six experience types in plain words.** With a vet, With animals, Camps and programs, Community service, Jobs, Clubs and teams. Animal types are tracked too.
- **Supervisor sign-off.** Hand the phone over. The supervisor sees the unsigned entries, unticks anything that is wrong, and signs with a finger. If a signed entry is edited later, it stops counting as signed.
- **The PDF record.** A summary page, each place with its supervisor, duties and signatures, the full log, and highlights in the student's own words. Built on the device, so it works with no signal.
- **Application helper, two views.** The college view lists one activity per place the way the Common App asks: position, organization, a description that fits 150 characters, grades, timing, hours per week and weeks per year. The vet school view is for later. It splits the same hours by type the way VMCAS asks, with dates, a weekly average and the supervisor. Each block copies in one tap.
- **Spreadsheet export** (CSV), **backup files**, and optional **sync** to a private GitHub repo.

## How the numbers are worked out

- Hours are stored as whole minutes. Dates are local calendar days.
- An entry that covers several days is spread evenly over its days for the monthly chart. It can hold at most 24 hours for each day it covers.
- For a college application, hours per week is the total at a place divided by the weeks that had any hours. Weeks per year is those weeks divided by the school years they fall in. A camp week reads as 40 hours a week for 1 week.
- A school year turns over on June 1 here, because the Common App counts a summer toward the grade that follows it. Grades come from the graduation year in the profile.
- For a vet school application, the weekly average is the total divided by every week between the first and last entry. Where one place covers two types, the hours are split and never counted twice.
- VMCAS has no type for camps. The vet school view lists them as Extracurricular Activities. A camp day spent under a veterinarian can be logged as With a vet instead.
- No hours goal is set until the student adds one in Settings.

## The six colors

Each experience type has one color, and hours ride on an ear tag in that color. The order and the hex values are fixed: they were checked for color-blind separation as a set, in light and dark. Do not swap, add or re-tint them. The same six are in `styles.css` and `report.js`.

## Where the hours live

- On the device, twice: in `localStorage` and in IndexedDB as a spare. Every app on creekdawg12.github.io shares one storage area, so the spare protects the log if another app clears the first copy, and it brings the log back if Safari empties it.
- Safari clears a website's data after about a week without a visit. An app on the home screen is spared that, which is why the app asks to be added there.
- **Sync is optional.** With it on, the log is kept as `log.json` in a private repo (`tag-along-data` by default) through the GitHub API, using a fine-grained token that stays on the device. Each place, entry and sign-off carries its own last-edited time; when two devices changed things, the newest edit of each item wins, and deleted items leave a marker so an old copy cannot bring them back.
- Keep the token scoped to the one log repo, with Contents access and nothing more.
- Nothing is sent anywhere else. There is no account, no analytics and no outside script.

## Sample data

"Try it with sample data" loads about 16 months of made-up entries for a high school junior: Saturday mornings at a clinic, a shelter, a cattle farm, a riding barn, a week of vet camp, a livestock club, a food pantry and a summer job. Every sample item is marked, sample place names end in "(sample)", sample data never syncs, and a PDF made from it is stamped "Sample" across each page.

## How it is put together

- Plain HTML, CSS and JavaScript. No build step, no outside scripts.
- `core.js` holds the record, its rules and its sums, with no browser code in it, so Node tests it.
- `report.js` lays out the PDF. It is handed the PDF library and the fonts, so the same code runs in the browser and in Node.
- `app.js` is the screens, the copies kept on the device, and the sync. `ui.js` has the small building blocks.
- `sample.js` builds the sample data.
- `sw.js` keeps a copy of the app on the device so it opens, logs hours and builds the PDF with no signal.
- `vendor/jspdf.umd.min.js` is jsPDF 4.2.1 (MIT license, in `vendor/`). It loads only when a PDF is asked for.
- Fonts are Besley and Libre Franklin, under the SIL Open Font License (`fonts/OFL-*.txt`). The `.woff2` files are for the screen. The `.ttf` files are cut down to Latin letters and are embedded in the PDF.

## Working on it

    node --test tests/core.test.mjs tests/report.test.mjs
    TZ=Pacific/Honolulu node --test tests/core.test.mjs
    TA_PDF_OUT=/tmp/pdfs node --test tests/report.test.mjs      # keeps the PDFs for a look

`tests/browser/` has two browser runs against a fake GitHub:

    python3 tests/browser/chrome_flow.py . /tmp/shots       # Playwright and Chrome, phone sized, every flow end to end
    xvfb-run -a python3 tests/browser/webkit_smoke.py . /tmp/shots    # WebKitGTK through WebDriver, the engine family behind iPhone Safari

The page forbids `eval`, so the Chrome run waits with its own `wait_js` helper, not Playwright's `wait_for_function`. Everything typed in the tests is made-up sample data.

To release: bump `VERSION` in both `core.js` and `sw.js` (a test checks they match), commit, push to `main`. GitHub Pages serves `main`. Phones pick up the new files the next time the app is opened with a signal.

## What it is not

- It does not verify anyone's identity. A signature shows that someone signed on the student's phone; the supervisor's contact details are there so a school can check.
- It is not an application. The helper gets the figures ready to copy. The student still decides what to list and how to word it.
- Application forms change. The Common App limits and the VMCAS types here were checked in December 2026. Check the form itself before relying on them.
