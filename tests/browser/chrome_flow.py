"""End-to-end check of Tag Along in headless Chrome at phone size, against a fake GitHub contents API.

    python3 tests/browser/chrome_flow.py <app folder> <folder for screenshots and downloads>

Everything typed in here is made-up sample data.
"""
import base64
import hashlib
import json
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

APP_DIR = sys.argv[1]
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8765
BASE = f"http://localhost:{PORT}/"
REPO = "https://api.github.com/repos/creekdawg12/tag-along-data"
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, PUT, OPTIONS"}
PHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
results = []
problems = []


def check(name, ok, detail=""):
    results.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail and not ok else ""), flush=True)


class FakeGitHub:
    def __init__(self):
        self.files = {}
        self.puts = 0
        self.conflict_once = None  # a function that rewrites the file just before a PUT lands
        self.log = []

    @staticmethod
    def sha(text):
        return hashlib.sha1(text.encode()).hexdigest()

    def handle(self, route, request):
        method, url = request.method, request.url
        if method == "OPTIONS":
            return route.fulfill(status=204, headers=CORS)
        if request.headers.get("authorization") != "Bearer good-token":
            return route.fulfill(status=401, headers=CORS, json={"message": "Bad credentials"})
        m = re.match(re.escape(REPO) + r"/contents/([^?]+)", url)
        if m:
            path = m.group(1)
            if method == "GET":
                if path not in self.files:
                    return route.fulfill(status=404, headers=CORS, json={"message": "Not Found"})
                text = self.files[path]
                b64 = base64.encodebytes(text.encode()).decode()  # GitHub wraps base64 in newlines too
                return route.fulfill(status=200, headers=CORS, json={"content": b64, "encoding": "base64", "sha": self.sha(text)})
            if method == "PUT":
                body = json.loads(request.post_data)
                if self.conflict_once:
                    self.files[path] = self.conflict_once(self.files.get(path, ""))
                    self.conflict_once = None
                current = self.files.get(path)
                if current is not None and body.get("sha") != self.sha(current):
                    return route.fulfill(status=409, headers=CORS, json={"message": "sha does not match"})
                self.files[path] = base64.b64decode(body["content"]).decode()
                self.puts += 1
                self.log.append(body["message"])
                return route.fulfill(status=200, headers=CORS, json={"content": {"sha": self.sha(self.files[path])}})
        if url == REPO and method == "GET":
            return route.fulfill(status=200, headers=CORS, json={"full_name": "creekdawg12/tag-along-data"})
        return route.fulfill(status=404, headers=CORS, json={"message": "Not Found"})

    def record(self):
        return json.loads(self.files["log.json"])


def live(items):
    return [x for x in items if not x.get("deleted")]


def saved(page):
    return json.loads(page.evaluate("localStorage.getItem('ta.state')"))


def total_minutes(page):
    return sum(e["minutes"] for e in live(saved(page)["entries"]))


def watch(page, label):
    # The fake GitHub answers 401, 404 and 409 on purpose; Chrome reports those as console errors.
    expected = lambda m: (m.location or {}).get("url", "").startswith("https://api.github.com/")
    page.on("console", lambda m: problems.append(f"{label} console {m.type}: {m.text}") if m.type == "error" and not expected(m) else None)
    page.on("pageerror", lambda e: problems.append(f"{label} page error: {e}"))


def wait_js(page, expression, timeout=10.0):
    """Waits until a JavaScript expression is true. The page's security policy forbids eval,
    which Playwright's own wait_for_function relies on, so this asks from outside instead."""
    end = time.time() + timeout
    while time.time() < end:
        if page.evaluate(expression):
            return True
        time.sleep(0.1)
    raise TimeoutError(f"still false after {timeout}s: {expression}")


def clear_toasts(page):
    page.evaluate("document.getElementById('toasts').replaceChildren()")


def toast_text(page):
    page.wait_for_selector(".toast", timeout=5000)
    return page.locator(".toast span").first.inner_text()


def sheet(page):
    return page.locator("dialog.sheet[open]").last


def close_sheets(page):
    while page.locator("dialog.sheet[open]").count():
        sheet(page).locator(".sheet-head .iconbtn").click()
        time.sleep(0.1)


def shot(page, name):
    time.sleep(0.2)
    page.screenshot(path=str(OUT / f"{name}.png"))


def draw_signature(page):
    pad = sheet(page).locator(".sigpad")
    pad.scroll_into_view_if_needed()
    box = pad.bounding_box()
    pts = [(0.12, 0.62), (0.18, 0.3), (0.24, 0.7), (0.3, 0.35), (0.38, 0.66), (0.46, 0.44), (0.56, 0.62), (0.68, 0.5), (0.8, 0.58)]
    page.mouse.move(box["x"] + pts[0][0] * box["width"], box["y"] + pts[0][1] * box["height"])
    page.mouse.down()
    for fx, fy in pts[1:]:
        page.mouse.move(box["x"] + fx * box["width"], box["y"] + fy * box["height"], steps=6)
    page.mouse.up()


def no_sideways_scroll(page):
    return page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")


def pdf_facts(path):
    """Page count and first page text, when a PDF reader is installed. Otherwise just the header."""
    data = Path(path).read_bytes()
    facts = {"header": data[:5] == b"%PDF-", "pages": None, "text": ""}
    try:
        import pypdfium2 as pdfium

        doc = pdfium.PdfDocument(str(path))
        facts["pages"] = len(doc)
        facts["text"] = doc[0].get_textpage().get_text_range()
    except Exception:
        pass
    return facts


server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"], cwd=APP_DIR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
github = FakeGitHub()
today = datetime.now()
ymd = lambda d: d.strftime("%Y-%m-%d")

try:
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # ---------- a first day with the app ----------
        ctx = browser.new_context(**PHONE, accept_downloads=True)
        ctx.route("https://api.github.com/**", github.handle)
        page = ctx.new_page()
        watch(page, "phone")
        page.goto(BASE)
        page.wait_for_selector(".welcome")
        check("first run shows the welcome and no sync pill", page.locator(".welcome h1").inner_text() == "Every hour, on the record" and page.locator("#pilot").is_hidden())
        shot(page, "01-welcome")

        page.get_by_role("button", name="Log your first hours").click()
        check("with no places yet, logging starts by adding one", sheet(page).locator("h2").inner_text() == "Add a place")
        sheet(page).get_by_role("button", name="Save place").click()
        check("a place needs a name", sheet(page).locator(".msg.err").inner_text() == "Give it a name first.")
        sheet(page).get_by_placeholder("Clinic, shelter, camp, club").fill("Pine Hollow Animal Clinic")
        sheet(page).get_by_label("City").fill("Pine Hollow")
        sheet(page).get_by_label("State").fill("MS")
        sheet(page).get_by_placeholder("Dr. Jane Smith").fill("Dr. Morgan Hale")
        sheet(page).get_by_placeholder("DVM, director, advisor").fill("DVM")
        sheet(page).get_by_role("button", name="Save place").click()
        wait_js(page, "document.querySelector('dialog.sheet[open] h2')?.textContent === 'Log hours'")
        check("the new place is picked and the type follows it", sheet(page).locator("input[name='entry-place']:checked").count() == 1 and sheet(page).locator("input[name='entry-type']:checked").get_attribute("value") == "vet")
        sheet(page).locator(".picks .pick", has_text=re.compile(r"^4$")).click()
        sheet(page).locator("label.chip", has_text="Small animal").click()
        sheet(page).locator("label.chip", has_text="Lab work").click()
        sheet(page).locator("label.chip", has_text="Observed surgery").click()
        sheet(page).locator("textarea").fill("Watched a spay from prep to recovery.")
        sheet(page).locator(".star-check input").check()
        shot(page, "02-first-entry")
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        check("saving says what was logged", toast_text(page) == "Logged 4 hours at Pine Hollow Animal Clinic.")
        clear_toasts(page)
        s = saved(page)
        e = live(s["entries"])[0]
        check("the entry is stored as entered", e["minutes"] == 240 and e["category"] == "vet" and e["animals"] == ["small"] and e["tasks"] == ["Lab work", "Observed surgery"] and e["highlight"] and e["date"] == ymd(today), json.dumps(e))
        check("home leads with the total", page.locator(".hero-figure b").inner_text() == "4")
        check("no goal is set until one is added", page.locator(".meter").count() == 0 and "of 480" not in page.locator(".types li").first.inner_text())
        page.locator("#open-settings").click()
        sheet(page).get_by_role("button", name=re.compile("Goals and timer")).click()
        sheet(page).get_by_label("With a vet goal in hours").fill("480")
        sheet(page).get_by_role("button", name="Save").click()
        clear_toasts(page)
        check("a goal the student adds shows as progress", "of 480" in page.locator(".types li").first.inner_text() and page.locator(".meter").count() == 1)

        # A second visit: yesterday, 2.5 hours through the stepper, prefilled from the last one.
        page.locator("#tabs .add").click()
        check("the next entry is prefilled from the last one here", sheet(page).locator("label.chip input:checked").count() >= 4 and "Filled in from your last entry" in sheet(page).inner_text())
        sheet(page).get_by_role("button", name="Yesterday").click()
        sheet(page).locator(".picks .pick", has_text=re.compile(r"^2$")).click()
        sheet(page).get_by_role("button", name="Quarter hour more").click()
        sheet(page).get_by_role("button", name="Quarter hour more").click()
        check("the stepper moves by quarter hours", sheet(page).locator(".hours-input").input_value() == "2.5")
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        page.wait_for_selector(".toast")
        clear_toasts(page)
        check("two entries add up", total_minutes(page) == 390 and page.locator(".hero-figure b").inner_text() == "6.5")

        # A date that is still ahead is refused.
        page.locator("#tabs .add").click()
        tomorrow = ymd(today + timedelta(days=1))
        sheet(page).locator("input[type='date']").evaluate("(n, v) => { n.removeAttribute('max'); n.value = v; n.dispatchEvent(new Event('change')); }", tomorrow)
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        check("hours cannot be logged for a day that has not happened", "still ahead" in sheet(page).locator(".msg.err").inner_text() and len(live(saved(page)["entries"])) == 2)
        close_sheets(page)

        # Start and end times work out the hours.
        page.locator("#tabs .add").click()
        sheet(page).get_by_role("button", name="Add start and end times").click()
        sheet(page).get_by_label("Start").fill("08:00")
        sheet(page).get_by_label("End").fill("11:30")
        sheet(page).get_by_label("End").dispatch_event("change")
        check("start and end times fill in the hours", sheet(page).locator(".hours-input").input_value() == "3.5")
        close_sheets(page)
        check("closing the form saves nothing", len(live(saved(page)["entries"])) == 2)

        # ---------- the shift timer ----------
        page.get_by_role("button", name="Start a timer").click()
        page.wait_for_selector(".shift")
        check("with one place, the timer starts in one tap", "Timer running at Pine Hollow Animal Clinic" in page.locator(".shift").inner_text())
        clear_toasts(page)
        # Pretend the shift began 2 hours and 20 minutes ago, then come back to the app.
        page.evaluate(
            """() => { const s = JSON.parse(localStorage.getItem('ta.state')); s.timer.startedAt = new Date(Date.now() - 140 * 60000).toISOString(); localStorage.setItem('ta.state', JSON.stringify(s)); }"""
        )
        page.reload()
        page.wait_for_selector(".shift")
        check("the timer keeps running across a reload", page.locator("#elapsed").inner_text() == "2:20")
        shot(page, "03-shift")
        page.get_by_role("button", name="Stop and log it").click()
        check("stopping the timer opens a draft rounded to the quarter hour", sheet(page).locator("h2").inner_text() == "Log this time" and sheet(page).locator(".hours-input").input_value() == "2.25")
        close_sheets(page)
        check("closing the draft keeps the timer running", page.locator(".shift").count() == 1 and len(live(saved(page)["entries"])) == 2)
        page.get_by_role("button", name="Stop and log it").click()
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        page.wait_for_selector(".toast")
        clear_toasts(page)
        started_before_midnight = (today - timedelta(minutes=140)).date() == today.date()
        check("saving the draft logs it and stops the timer", page.locator(".shift").count() == 0 and total_minutes(page) == 525 and not saved(page)["timer"]["placeId"])

        # ---------- supervisor sign-off ----------
        page.goto(BASE + "#/places")
        page.locator(".rows a").first.click()
        page.wait_for_selector(".place-parts")
        check("the place page totals its visits", page.locator(".place-parts .tag text").text_content() == "8.75")
        page.get_by_role("button", name="Get them signed").click()
        check("the sign-off sheet lists every unsigned entry", sheet(page).locator(".signlist li").count() == 3 and "8.75 hours across 3 entries" in sheet(page).locator(".tally").inner_text())
        sheet(page).get_by_role("button", name="Sign and confirm").click()
        check("a sign-off needs a signature", sheet(page).locator(".msg.err").inner_text() == "The signature is missing.")
        sheet(page).locator(".signlist input").nth(2).uncheck()
        check("unticking an entry takes it out of the tally", "across 2 entries" in sheet(page).locator(".tally").inner_text())
        draw_signature(page)
        shot(page, "04-signoff")
        sheet(page).get_by_role("button", name="Sign and confirm").click()
        check("signing confirms the hours by name", toast_text(page).startswith("Signed.") and "Dr. Morgan Hale" in toast_text(page))
        clear_toasts(page)
        s = saved(page)
        so = live(s["signoffs"])
        check("the sign-off stores the entries and a compact signature", len(so) == 1 and len(so[0]["items"]) == 2 and len(so[0]["strokes"]) == 1 and len(so[0]["strokes"][0]) > 12 and len(json.dumps(so[0])) < 2500)
        check("the place page shows the signature and what is left", page.locator(".signoffs .sig path").count() == 1 and "not signed yet" in page.locator("main").inner_text())
        shot(page, "05-place")

        # Editing a signed visit clears its signature, and says so first.
        page.goto(BASE + "#/log")
        page.wait_for_selector(".entry")
        check("signed entries carry a check in the log", page.locator(".entry .signed").count() == 2)
        signed_row = page.locator(".entry", has=page.locator(".signed")).first
        signed_row.click()
        check("editing a signed entry warns before anything changes", "signed off on this entry" in sheet(page).locator(".msg").first.inner_text())
        sheet(page).get_by_role("button", name="Quarter hour more").click()
        sheet(page).get_by_role("button", name="Save changes").click()
        page.wait_for_selector(".toast")
        clear_toasts(page)
        check("after the hours change, the entry is flagged and no longer counts as signed", page.locator(".entry .signed").count() == 1 and page.locator(".entry .stale").count() == 1)

        page.locator("input[type='search']").fill("spay")
        check("search finds an entry by its notes", page.locator(".entry").count() == 1)
        page.locator("input[type='search']").fill("")
        shot(page, "06-log")

        # Delete and undo.
        before = total_minutes(page)
        page.locator(".entry").first.click()
        sheet(page).get_by_role("button", name="Delete").click()
        page.wait_for_selector(".toast")
        check("a deleted entry leaves the totals", total_minutes(page) < before)
        page.locator(".toast button").click()
        check("undo puts it back", total_minutes(page) == before)
        clear_toasts(page)

        # ---------- the PDF, the spreadsheet, the application helper ----------
        page.goto(BASE + "#/share")
        page.wait_for_selector(".checks")
        check("the share page asks for a name before printing a record without one", "Your name is not set yet" in page.locator("main").inner_text())
        page.get_by_role("button", name="Add your name").click()
        sheet(page).get_by_label("Your name").fill("Avery Lane")
        sheet(page).get_by_label("School").fill("Pine Hollow High")
        sheet(page).get_by_label("Graduation year").fill("2028")
        sheet(page).get_by_role("button", name="Save").click()
        clear_toasts(page)
        page.get_by_role("button", name="Create the PDF").click()
        page.wait_for_selector(".result", timeout=30000)
        check("the PDF is built on the device and named for the person", page.locator(".result b").inner_text() == f"Avery-Lane-experience-record-{ymd(today)}.pdf")
        with page.expect_download() as dl:
            page.get_by_role("button", name="Download").click()
        pdf_path = OUT / dl.value.suggested_filename
        dl.value.save_as(str(pdf_path))
        facts = pdf_facts(pdf_path)
        check("the download is a real PDF", facts["header"])
        if facts["pages"] is not None:
            shown = re.search(r"(\d+) pages?", page.locator(".result small").inner_text())
            check("its page count matches what the app says", shown and int(shown.group(1)) == facts["pages"], str(facts["pages"]))
            text = facts["text"]
            check("page one carries the name, the school and the total", "Avery Lane" in text and "Pine Hollow High, Class of 2028" in text and "Total hours" in text and re.search(r"\b9\b", text) is not None, text[:300])
            check("a real record carries no sample stamp", "Sample" not in text)
        shot(page, "07-share")

        with page.expect_download() as dl:
            page.get_by_role("button", name="Export a CSV file").click()
        csv_path = OUT / dl.value.suggested_filename
        dl.value.save_as(str(csv_path))
        rows = csv_path.read_bytes().decode("utf-8-sig").strip().split("\r\n")
        check("the spreadsheet has a header and one row per entry", rows[0].startswith("Date,Through,Start,End,Hours,Experience type,Place") and len(rows) == 4, str(len(rows)))

        page.get_by_role("button", name="Open the application helper").click()
        helper = sheet(page).locator(".helper").first.inner_text()
        check("the application helper opens on the college view", all(k in helper for k in ["Position", "Organization", "of 100 characters", "Grades", "10" if today.month < 6 else "11", "Hours per week", "Weeks per year", "Total so far"]), helper[:300])
        page.context.grant_permissions(["clipboard-read", "clipboard-write"])
        sheet(page).locator(".helper").first.get_by_role("button", name="Copy all").click()
        page.wait_for_selector(".toast")
        copied = page.evaluate("navigator.clipboard.readText()")
        check("copying an activity leaves the character counts behind", "Position: Volunteer" in copied and "Organization: Pine Hollow Animal Clinic" in copied and "characters" not in copied and "Hours per week: " in copied, copied[:300])
        clear_toasts(page)
        sheet(page).locator("label.chip", has_text="Vet school, later").click()
        helper = sheet(page).locator(".helper").first.inner_text()
        check("and has a vet school view for later", all(k in helper for k in ["Veterinary Experience", "Pine Hollow Animal Clinic, Pine Hollow, MS", "Dr. Morgan Hale, DVM", "Average weekly hours", "Total hours"]), helper[:200])
        close_sheets(page)

        # ---------- backup, erase, restore ----------
        with page.expect_download() as dl:
            page.get_by_role("button", name="Save a backup file").click()
        backup_path = OUT / dl.value.suggested_filename
        dl.value.save_as(str(backup_path))
        backup = json.loads(backup_path.read_text())
        check("the backup file holds the whole record", backup["app"] == "tag-along" and len(live(backup["entries"])) == 3 and backup["profile"]["name"] == "Avery Lane")
        kept_total = total_minutes(page)

        # The spare copy: wipe the first one, as a sibling app or Safari could, and reload.
        time.sleep(0.8)
        page.evaluate("localStorage.clear()")
        page.goto(BASE + "#/home")
        page.reload()
        page.wait_for_selector(".hero-figure")
        check("if the first copy is wiped, the spare brings the record back", total_minutes(page) == kept_total and saved(page)["profile"]["name"] == "Avery Lane")

        page.locator("#open-settings").click()
        sheet(page).get_by_role("button", name=re.compile("Erase everything")).click()
        sheet(page).get_by_role("button", name="Erase", exact=True).click()
        page.wait_for_selector(".welcome")
        clear_toasts(page)
        check("erase leaves a clean app", len(saved(page)["entries"]) == 0 and len(saved(page)["places"]) == 0)
        page.goto(BASE + "#/share")
        with page.expect_file_chooser() as fc:
            page.get_by_role("button", name="Restore from a backup").click()
        fc.value.set_files(str(backup_path))
        check("restore says what the file holds before changing anything", "3 entries at 1 place" in sheet(page).inner_text())
        sheet(page).get_by_role("button", name="Restore", exact=True).click()
        clear_toasts(page)
        check("restore brings back entries, sign-off and profile", total_minutes(page) == kept_total and len(live(saved(page)["signoffs"])) == 1 and saved(page)["profile"]["name"] == "Avery Lane")

        # ---------- sync with a private repo ----------
        page.locator("#open-settings").click()
        sheet(page).get_by_role("button", name=re.compile("Sync between devices")).click()
        sheet(page).get_by_label("Token").fill("bad-token")
        sheet(page).get_by_role("button", name="Connect").click()
        wait_js(page, "document.querySelector('dialog.sheet[open] .msg')?.textContent.includes('rejected')")
        check("a bad token is called out in plain words", "GitHub rejected the token" in sheet(page).locator(".msg").first.inner_text())
        sheet(page).get_by_label("Token").fill("good-token")
        sheet(page).get_by_role("button", name="Save and sync now").click()
        wait_js(page, "document.querySelector('dialog.sheet[open] .msg')?.textContent.startsWith('On.')")
        check("connecting pushes the record to the repo", github.puts == 1 and len(live(github.record()["entries"])) == 3 and github.log[0].startswith("Tag Along app: sync from"))
        check("the token never travels in the record", "good-token" not in github.files["log.json"])
        close_sheets(page)
        check("the header shows the sync state", page.locator("#pilot").inner_text().startswith("Synced"))

        # A second device connects and gets everything.
        ctx2 = browser.new_context(viewport={"width": 1280, "height": 860}, accept_downloads=True)
        ctx2.route("https://api.github.com/**", github.handle)
        laptop = ctx2.new_page()
        watch(laptop, "laptop")
        laptop.goto(BASE)
        laptop.wait_for_selector(".welcome")
        laptop.locator("#open-settings").click()
        sheet(laptop).get_by_role("button", name=re.compile("Sync between devices")).click()
        sheet(laptop).get_by_label("Token").fill("good-token")
        sheet(laptop).get_by_role("button", name="Connect").click()
        laptop.wait_for_selector(".hero-figure")
        close_sheets(laptop)
        check("a second device pulls the whole record", total_minutes(laptop) == kept_total and saved(laptop)["profile"]["name"] == "Avery Lane")
        check("on a wide screen the tabs become a side rail", laptop.locator("#tabs").bounding_box()["width"] < 300 and laptop.locator("#tabs").bounding_box()["height"] > 600)
        laptop.screenshot(path=str(OUT / "08-laptop.png"))

        # Both devices change things; each keeps the other's work.
        laptop.locator("#tabs .add").click()
        sheet(laptop).locator(".picks .pick", has_text=re.compile(r"^6$")).click()
        sheet(laptop).get_by_role("button", name="Save", exact=True).click()
        wait_js(laptop, "document.getElementById('pilot').textContent.startsWith('Synced')")
        page.goto(BASE + "#/places")
        page.get_by_role("button", name="Add a place").click()
        sheet(page).get_by_placeholder("Clinic, shelter, camp, club").fill("Second Chance Shelter")
        sheet(page).locator("select").select_option("Animal shelter or rescue")
        sheet(page).get_by_role("button", name="Save place").click()
        clear_toasts(page)
        wait_js(page, "document.getElementById('pilot').textContent.startsWith('Synced')")
        check("the phone picks up the laptop's entry while pushing its own change", total_minutes(page) == kept_total + 360 and len(live(github.record()["places"])) == 2)
        laptop.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        laptop.get_by_role("button", name=re.compile("Synced")).click()
        wait_js(laptop, "JSON.parse(localStorage.getItem('ta.state')).places.filter((p) => !p.deleted).length === 2")
        check("the laptop picks up the phone's new place", True)

        # A write that lands just before ours is merged, not overwritten.
        def sneak(text):
            rec = json.loads(text)
            rec["profile"]["school"] = "Changed elsewhere"
            rec["profile"]["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.999Z")
            return json.dumps(rec)

        github.conflict_once = sneak
        puts_before = github.puts
        page.locator("#tabs .add").click()
        sheet(page).locator(".picks .pick", has_text=re.compile(r"^1$")).click()
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        wait_js(page, "JSON.parse(localStorage.getItem('ta.state')).profile.school === 'Changed elsewhere'", 10.0)
        wait_js(page, "document.getElementById('pilot').textContent.startsWith('Synced')")
        check("a write that collides is read again and merged", github.puts == puts_before + 1 and github.record()["profile"]["school"] == "Changed elsewhere" and total_minutes(page) == kept_total + 420)
        clear_toasts(page)

        # ---------- a camp week as one entry ----------
        page.goto(BASE + "#/places")
        page.get_by_role("button", name="Add a place").click()
        sheet(page).get_by_placeholder("Clinic, shelter, camp, club").fill("Vet Camp")
        sheet(page).locator("select").select_option("Camp or program")
        check("a camp counts as camps and programs", sheet(page).locator("input[name='place-type']:checked").get_attribute("value") == "program")
        sheet(page).get_by_role("button", name="Save place").click()
        clear_toasts(page)
        before = total_minutes(page)
        page.locator(".rows a", has_text="Vet Camp").click()
        page.locator(".actions button", has_text="Log hours").click()
        check("logging from a place page starts with that place", sheet(page).locator("input[name='entry-type']:checked").get_attribute("value") == "program")
        check("one day starts from a usual two hours", sheet(page).locator(".hours-input").input_value() == "2")
        sheet(page).get_by_role("button", name="More than one day").click()
        check("a stretch of days starts with the hours empty", sheet(page).locator(".hours-input").input_value() == "")
        sheet(page).get_by_role("button", name="Just one day").click()
        check("going back to one day brings the usual hours back", sheet(page).locator(".hours-input").input_value() == "2")
        sheet(page).get_by_role("button", name="More than one day").click()
        first_day = ymd(today - timedelta(days=6))
        last_day = ymd(today - timedelta(days=2))
        sheet(page).get_by_label("First day").fill(first_day)
        sheet(page).get_by_label("First day").dispatch_event("change")
        check("the last day follows the first until it is set", sheet(page).get_by_label("Last day").input_value() == first_day and sheet(page).get_by_label("Last day").get_attribute("min") == first_day)
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        check("a stretch needs its total hours", sheet(page).locator(".msg.err").inner_text() == "Enter how many hours.")
        sheet(page).get_by_label("Last day").fill(last_day)
        sheet(page).get_by_label("Last day").dispatch_event("change")
        sheet(page).locator(".hours-input").fill("130")
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        check("a stretch cannot hold more than 24 hours a day", sheet(page).locator(".msg.err").inner_text() == "That is more than 24 hours a day.")
        sheet(page).locator(".hours-input").fill("40")
        check("a stretch of days hides the single day shortcuts", sheet(page).locator(".picks .pick").count() == 0 and "Total hours" in sheet(page).inner_text())
        sheet(page).locator("label.chip", has_text="Hands-on lab").click()
        shot(page, "07b-camp-week")
        sheet(page).get_by_role("button", name="Save", exact=True).click()
        page.wait_for_selector(".toast")
        clear_toasts(page)
        camp_entry = [e for e in live(saved(page)["entries"]) if e.get("endDate")]
        check("a camp week saves as one entry with its total", len(camp_entry) == 1 and camp_entry[0]["date"] == first_day and camp_entry[0]["endDate"] == last_day and camp_entry[0]["minutes"] == 2400 and camp_entry[0]["category"] == "program" and total_minutes(page) == before + 2400)
        check("and shows as a stretch on the place page", "5 days, through" in page.locator(".entries").inner_text() and page.locator(".place-parts .tag text").text_content() == "40")
        wait_js(page, "document.getElementById('pilot').textContent.startsWith('Synced')")
        check("the stretch syncs with its last day", any(e.get("endDate") == last_day for e in live(github.record()["entries"])))

        # ---------- every screen, at phone widths, without sideways scroll ----------
        narrow = True
        for width in (320, 360, 390, 430):
            page.set_viewport_size({"width": width, "height": 780})
            for view in ("home", "log", "places", "share"):
                page.goto(BASE + f"#/{view}")
                time.sleep(0.15)
                if not no_sideways_scroll(page):
                    narrow = False
                    problems.append(f"sideways scroll on {view} at {width}px")
            page.goto(BASE + "#/places")
            page.locator(".rows a").first.click()
            time.sleep(0.15)
            if not no_sideways_scroll(page):
                narrow = False
                problems.append(f"sideways scroll on a place page at {width}px")
        check("no screen scrolls sideways from 320 to 430 px wide", narrow)
        page.set_viewport_size({"width": 390, "height": 844})
        ctx2.close()
        ctx.close()

        # ---------- sample data stays a sample ----------
        ctx3 = browser.new_context(**PHONE, accept_downloads=True, color_scheme="dark")
        ctx3.route("https://api.github.com/**", github.handle)
        demo = ctx3.new_page()
        watch(demo, "demo")
        demo.goto(BASE)
        demo.get_by_role("button", name="Try it with sample data").click()
        demo.wait_for_selector(".hero-figure")
        clear_toasts(demo)
        s = saved(demo)
        check("sample data loads marked as a sample", len(s["entries"]) > 100 and all(x.get("sample") for x in s["entries"] + s["places"] + s["signoffs"]) and demo.locator(".banner").count() >= 1)
        shot(demo, "09-sample-dark")
        demo.evaluate("window.scrollTo(0, document.querySelector('.chart').getBoundingClientRect().top + scrollY - 110)")
        cols = demo.locator(".chart .col")
        cols.nth(cols.count() - 3).click()
        check("tapping a month shows its hours by type", " in " in demo.locator(".readout p").inner_text() and demo.locator(".readout li").count() >= 3)
        shot(demo, "10-chart-dark")
        demo.locator(".tableview summary").click()
        check("the chart has a table twin", demo.locator(".tableview tbody tr").count() == cols.count())
        demo.goto(BASE + "#/share")
        demo.get_by_role("button", name="Create the PDF").click()
        demo.wait_for_selector(".result", timeout=30000)
        check("a PDF made from sample data is named as a sample", demo.locator(".result b").inner_text().startswith("Sample-experience-record-"))
        with demo.expect_download() as dl:
            demo.get_by_role("button", name="Download").click()
        sample_pdf = OUT / dl.value.suggested_filename
        dl.value.save_as(str(sample_pdf))
        facts = pdf_facts(sample_pdf)
        if facts["pages"] is not None:
            check("and every page is stamped Sample", "Sample" in facts["text"] and facts["pages"] > 5)
        demo.locator("#open-settings").click()
        sheet(demo).get_by_role("button", name=re.compile("Sync between devices")).click()
        sheet(demo).get_by_label("Token").fill("good-token")
        puts_before = github.puts
        sheet(demo).get_by_role("button", name="Connect").click()
        time.sleep(1.2)
        check("sample data never syncs", github.puts == puts_before and "sample" in sheet(demo).locator(".msg").first.inner_text().lower())
        close_sheets(demo)
        demo.goto(BASE + "#/home")
        demo.get_by_role("button", name="Clear sample data").first.click()
        wait_js(demo, "JSON.parse(localStorage.getItem('ta.state')).entries.every((e) => !e.sample)")
        check("clearing the sample leaves nothing of it behind", not any(x.get("sample") for x in saved(demo)["entries"] + saved(demo)["places"] + saved(demo)["signoffs"]) and saved(demo)["profile"]["name"] != "Sample Student")
        ctx3.close()

        # ---------- no signal ----------
        ctx4 = browser.new_context(**PHONE, accept_downloads=True)
        off = ctx4.new_page()
        watch(off, "offline")
        off.goto(BASE)
        off.wait_for_selector(".welcome")
        off.evaluate("navigator.serviceWorker.ready.then(() => new Promise((r) => setTimeout(r, 1500)))")
        off.reload()
        off.wait_for_selector(".welcome")
        off.get_by_role("button", name="Try it with sample data").click()
        off.wait_for_selector(".hero-figure")
        clear_toasts(off)
        ctx4.set_offline(True)
        off.reload()
        off.wait_for_selector(".hero-figure", timeout=10000)
        check("the app opens with no signal", off.locator(".hero-figure b").inner_text() != "")
        off.goto(BASE + "#/share")
        off.get_by_role("button", name="Create the PDF").click()
        off.wait_for_selector(".result", timeout=30000)
        check("and builds the PDF with no signal", off.locator(".result b").inner_text().endswith(".pdf"))
        ctx4.close()
        browser.close()
finally:
    server.terminate()

check("no console errors or page errors anywhere", not problems, "; ".join(problems[:6]))
failed = [name for name, ok in results if not ok]
print(f"\n{len(results) - len(failed)} of {len(results)} checks passed")
sys.exit(1 if failed else 0)
