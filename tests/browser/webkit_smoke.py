"""Smoke test of Tag Along in WebKit (the engine behind iPhone Safari), via WebKitGTK and WebDriver.

    python3 tests/browser/webkit_smoke.py <app folder> <folder for screenshots>

Needs the webkit2gtk-driver package and selenium. The app copy under test is patched only to
point its GitHub calls at a local fake and to trap errors. Everything typed in is made up.
"""
import base64
import hashlib
import http.server
import json
import re
import shutil
import sys
import threading
import time
from datetime import date, timedelta
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service

APP_DIR, SHOTS = Path(sys.argv[1]), Path(sys.argv[2])
SHOTS.mkdir(parents=True, exist_ok=True)
WORK = Path("/tmp/ta-webkit")
APP_PORT, API_PORT = 8766, 9001
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail and not ok else ""), flush=True)


FILES = {}
PUTS = []
sha = lambda text: hashlib.sha1(text.encode()).hexdigest()


class Api(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, status, body=None):
        raw = json.dumps(body or {}).encode()
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, PUT, OPTIONS")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.send(204)

    def route(self):
        if self.headers.get("Authorization") != "Bearer good-token":
            return self.send(401, {"message": "Bad credentials"})
        m = re.match(r"/repos/creekdawg12/tag-along-data/contents/([^?]+)", self.path)
        if m and self.command == "GET":
            path = m.group(1)
            if path not in FILES:
                return self.send(404, {"message": "Not Found"})
            return self.send(200, {"content": base64.encodebytes(FILES[path].encode()).decode(), "sha": sha(FILES[path])})
        if m and self.command == "PUT":
            path = m.group(1)
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if path in FILES and body.get("sha") != sha(FILES[path]):
                return self.send(409, {"message": "sha does not match"})
            FILES[path] = base64.b64decode(body["content"]).decode()
            PUTS.append(body["message"])
            return self.send(200, {"content": {"sha": sha(FILES[path])}})
        if self.path == "/repos/creekdawg12/tag-along-data":
            return self.send(200, {"full_name": "creekdawg12/tag-along-data"})
        return self.send(404, {"message": "Not Found"})

    do_GET = route
    do_PUT = route


class Static(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(WORK), **k)

    def log_message(self, *a):
        pass


def serve(handler, port):
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def prepare():
    shutil.rmtree(WORK, ignore_errors=True)
    shutil.copytree(APP_DIR, WORK, ignore=shutil.ignore_patterns(".git", "tests"))
    app = (WORK / "app.js").read_text()
    assert "const API = 'https://api.github.com';" in app
    (WORK / "app.js").write_text(app.replace("const API = 'https://api.github.com';", f"const API = 'http://127.0.0.1:{API_PORT}';"))
    html = (WORK / "index.html").read_text()
    assert "connect-src 'self' https://api.github.com" in html
    html = html.replace("connect-src 'self' https://api.github.com", f"connect-src 'self' http://127.0.0.1:{API_PORT}")
    html = html.replace('<script type="module" src="app.js"></script>', '<script src="trap.js"></script>\n<script type="module" src="app.js"></script>')
    (WORK / "index.html").write_text(html)
    (WORK / "trap.js").write_text(
        "window.__errs = [];\n"
        "addEventListener('error', (e) => __errs.push('error: ' + (e.message || e)));\n"
        "addEventListener('unhandledrejection', (e) => __errs.push('rejection: ' + ((e.reason && e.reason.message) || e.reason)));\n"
        "document.addEventListener('securitypolicyviolation', (e) => __errs.push('csp: ' + e.violatedDirective + ' ' + e.blockedURI));\n"
    )
    (WORK / "sw.js").write_text("// no offline worker in this test copy\n")


def main():
    prepare()
    serve(Api, API_PORT)
    serve(Static, APP_PORT)
    options = Options()
    options.binary_location = "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser"
    options.add_argument("--automation")
    driver = webdriver.WebKitGTK(options=options, service=Service("/usr/bin/WebKitWebDriver"))
    wait = WebDriverWait(driver, 15)
    js = driver.execute_script
    q = lambda css: driver.find_elements(By.CSS_SELECTOR, css)
    one = lambda css: driver.find_element(By.CSS_SELECTOR, css)
    text = lambda css: js("const e = document.querySelector(arguments[0]); return e ? e.innerText : null;", css)
    click_text = lambda css, label: js("const b = [...document.querySelectorAll(arguments[0])].find((n) => n.textContent.trim() === arguments[1]); if (!b) return false; b.click(); return true;", css, label)
    saved = lambda: json.loads(js("return localStorage.getItem('ta.state')"))
    live = lambda items: [x for x in items if not x.get("deleted")]
    gone = lambda css: wait.until(lambda d: not d.find_elements(By.CSS_SELECTOR, css))
    base = f"http://127.0.0.1:{APP_PORT}/"
    try:
        driver.set_window_size(390, 844)
        print("engine:", js("return navigator.userAgent"))
        driver.get(base)
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".welcome"))
        check("WebKit: the app starts on the welcome", text(".welcome h1") == "Every hour, on the record", str(js("return window.__errs")))
        wait.until(lambda d: js("return document.fonts.status === 'loaded'"))
        check("WebKit: fonts load", js("return document.fonts.check('700 20px Besley') && document.fonts.check('600 16px \"Libre Franklin\"')"))
        check("WebKit: the ear tags draw with their punched hole", js("const p = document.querySelector('.welcome .tag path'); return getComputedStyle(p).fill !== 'none' && p.getAttribute('fill-rule') === 'evenodd' && p.getBBox().height > 40"))
        driver.save_screenshot(str(SHOTS / "30-webkit-welcome.png"))

        # First place, first visit.
        click_text(".welcome .btn", "Log your first hours")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog.sheet[open]"))
        check("WebKit: the sheet opens as a modal dialog", js("return document.querySelector('dialog.sheet').matches(':modal')"))
        one("dialog input[placeholder='Clinic, shelter, camp, club']").send_keys("Pine Hollow Animal Clinic")
        one("dialog input[placeholder='Dr. Jane Smith']").send_keys("Dr. Morgan Hale")
        click_text("dialog .sheet-foot .btn", "Save place")
        wait.until(lambda d: text("dialog.sheet[open] h2") == "Log hours")
        check("WebKit: date and time fields are real pickers", js("const d = document.querySelector('dialog input[type=date]'); return d.type === 'date' && /^\\d{4}-\\d{2}-\\d{2}$/.test(d.value)"))
        click_text("dialog .picks .pick", "4")
        js("[...document.querySelectorAll('dialog label.chip')].find((n) => n.textContent === 'Lab work').querySelector('input').click()")
        time.sleep(0.2)
        driver.save_screenshot(str(SHOTS / "31-webkit-entry.png"))
        click_text("dialog .sheet-foot .btn", "Save")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".hero-figure"))
        gone("dialog")
        e = live(saved()["entries"])
        check("WebKit: the first visit is stored", len(e) == 1 and e[0]["minutes"] == 240 and e[0]["tasks"] == ["Lab work"], json.dumps(e)[:200])
        check("WebKit: home shows the total", text(".hero-figure b") == "4")
        check("WebKit: the toast sits in the top layer", js("return document.getElementById('toasts').matches(':popover-open')"))
        box = js("const r = document.getElementById('toasts').getBoundingClientRect(); return [Math.round(r.y), Math.round(r.height), innerHeight];")
        check("WebKit: the toast is a small strip near the bottom", box[1] < 140 and box[0] > box[2] * 0.55, str(box))
        js("document.getElementById('toasts').replaceChildren()")
        one("#open-settings").click()
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog .rows"))
        js("[...document.querySelectorAll('dialog .row')].find((n) => n.textContent.includes('Goals and timer')).click()")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog .goal-grid"))
        one("dialog .goal input").send_keys("480")
        click_text("dialog .sheet-foot .btn", "Save")
        gone("dialog")
        js("document.getElementById('toasts').replaceChildren()")
        check("WebKit: the goal meter is tinted from its color", js("const m = document.querySelector('.meter'); return getComputedStyle(m).backgroundColor !== getComputedStyle(document.querySelector('.meter i')).backgroundColor && m.getBoundingClientRect().height === 8"))

        # Sign-off with a drawn signature.
        driver.get(base + "#/places")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".rows a"))
        one(".rows a").click()
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".place-parts"))
        click_text("main .btn", "Get them signed")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog .sigpad"))
        pad = one("dialog .sigpad")
        js("arguments[0].scrollIntoView({ block: 'center' })", pad)
        time.sleep(0.3)
        chain = ActionChains(driver).move_to_element_with_offset(pad, -120, 6).click_and_hold()
        for dx, dy in [(18, -22), (16, 26), (18, -24), (20, 22), (22, -14), (26, 12), (30, -8), (34, 6)]:
            chain = chain.move_by_offset(dx, dy)
        chain.release().perform()
        time.sleep(0.2)
        drawn = js("return document.querySelectorAll('dialog .sigpad path').length")
        check("WebKit: a pointer draws on the signature pad", drawn == 1, str(drawn))
        driver.save_screenshot(str(SHOTS / "32-webkit-signoff.png"))
        click_text("dialog .sheet-foot .btn", "Sign and confirm")
        gone("dialog")
        so = live(saved()["signoffs"])
        check("WebKit: the sign-off is saved with its strokes", len(so) == 1 and len(so[0]["strokes"]) == 1 and len(so[0]["strokes"][0]) >= 12, json.dumps(so)[:200])
        js("document.getElementById('toasts').replaceChildren()")
        check("WebKit: the place page shows the signature", len(q(".signoffs .sig path")) == 1)
        driver.save_screenshot(str(SHOTS / "33-webkit-place.png"))

        # The PDF builds under the page's security policy.
        driver.get(base + "#/share")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".checks"))
        click_text("main .btn", "Create the PDF")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".result") or text("main .msg.err"))
        check("WebKit: the PDF is built on the device", (text(".result b") or "").endswith(".pdf") and "page" in (text(".result small") or ""), str(text("main .msg.err")) + str(js("return window.__errs")))
        driver.save_screenshot(str(SHOTS / "34-webkit-share.png"))

        # Sync against the fake GitHub.
        one("#open-settings").click()
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog .rows"))
        js("[...document.querySelectorAll('dialog .row')].find((n) => n.textContent.includes('Sync between devices')).click()")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog input[type=password]"))
        one("dialog input[type=password]").send_keys("good-token")
        click_text("dialog .sheet-foot .btn", "Connect")
        wait.until(lambda d: (text("dialog .msg") or "").startswith("On."))
        js("document.querySelector('dialog .sheet-head .iconbtn').click()")
        gone("dialog")
        check("WebKit: synced to the repo", (text("#pilot") or "").startswith("Synced") and len(PUTS) == 1 and len(live(json.loads(FILES["log.json"])["entries"])) == 1, f"{text('#pilot')} {PUTS}")

        # Sample data in a clean copy: the chart, its readout, and the widths.
        one("#open-settings").click()
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog .rows"))
        js("[...document.querySelectorAll('dialog .row')].find((n) => n.textContent.includes('Erase everything')).click()")
        wait.until(lambda d: text("dialog.sheet[open] h2") == "Erase everything?")
        click_text("dialog .sheet-foot .btn", "Erase")
        gone("dialog")
        driver.get(base + "#/home")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".welcome"))
        check("WebKit: erase leaves a clean app with sync off", not saved()["entries"] and one("#pilot").get_attribute("hidden") is not None)
        js("document.getElementById('toasts').replaceChildren()")
        click_text(".welcome .btn", "Try it with sample data")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".chart .col"))
        js("document.getElementById('toasts').replaceChildren()")
        js("document.querySelector('.chart').scrollIntoView({ block: 'center' })")
        cols = q(".chart .col")
        js("arguments[0].dispatchEvent(new MouseEvent('click', { bubbles: true }))", cols[len(cols) - 4])  # WebDriver will not click an SVG group directly
        check("WebKit: tapping a month fills the readout", " in " in (text(".readout p") or "") and len(q(".readout li")) >= 3, text(".readout p"))
        check("WebKit: stacked columns have rounded tops and square bases", js("return document.querySelectorAll('.chart path.seg').length >= 6 && document.querySelectorAll('.chart rect.seg').length >= 6"))
        time.sleep(0.3)
        driver.save_screenshot(str(SHOTS / "35-webkit-chart.png"))
        driver.get(base + "#/log")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".entry"))
        check("WebKit: the log lists visits with their hours on tags", len(q(".entry .tag text")) > 50)
        driver.save_screenshot(str(SHOTS / "36-webkit-log.png"))

        # A camp week as one entry, then the application helper.
        driver.get(base + "#/home")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".hero-figure"))
        before = len(live(saved()["entries"]))
        one("#tabs .add").click()
        wait.until(lambda d: text("dialog.sheet[open] h2") == "Log hours")
        click_text("dialog .picks .pick", "More than one day")
        wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, "dialog input[type=date]")) == 2)
        check("WebKit: a stretch of days starts with empty hours", one("dialog .hours-input").get_attribute("value") == "")
        set_date = "const i = document.querySelectorAll('dialog input[type=date]')[arguments[0]]; i.value = arguments[1]; i.dispatchEvent(new Event('change', { bubbles: true })); return document.querySelectorAll('dialog input[type=date]')[1].value;"
        first_day, last_day = str(date.today() - timedelta(days=9)), str(date.today() - timedelta(days=5))
        check("WebKit: the last day follows the first", js(set_date, 0, first_day) == first_day)
        js(set_date, 1, last_day)
        one("dialog .hours-input").send_keys("40")
        time.sleep(0.2)
        driver.save_screenshot(str(SHOTS / "37-webkit-stretch.png"))
        click_text("dialog .sheet-foot .btn", "Save")
        gone("dialog")
        added = [x for x in live(saved()["entries"]) if x.get("endDate") and not x.get("sample")]
        check("WebKit: the stretch is stored with both days and its total", len(live(saved()["entries"])) == before + 1 and len(added) == 1 and added[0]["date"] == first_day and added[0]["endDate"] == last_day and added[0]["minutes"] == 2400, json.dumps(added)[:200])
        js("document.getElementById('toasts').replaceChildren()")
        driver.get(base + "#/share")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".checks"))
        click_text("main .btn", "Open the application helper")
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "dialog .helper"))
        helper = text("dialog .helper") or ""
        check("WebKit: the helper opens on the college view", all(k in helper for k in ["Position", "of 150 characters", "Grades", "Hours per week", "Weeks per year"]), helper[:200])
        driver.save_screenshot(str(SHOTS / "38-webkit-helper.png"))
        js("[...document.querySelectorAll('dialog label.chip')].find((n) => n.textContent === 'Vet school, later').querySelector('input').click()")
        wait.until(lambda d: "Average weekly hours" in (text("dialog .helper") or ""))
        check("WebKit: and switches to the vet school view", "Experience type" in text("dialog .helper"))
        js("document.querySelector('dialog .sheet-head .iconbtn').click()")
        gone("dialog")

        wide = []
        for view in ("home", "log", "places", "share"):
            driver.get(base + f"#/{view}")
            time.sleep(0.25)
            if not js("return document.documentElement.scrollWidth <= innerWidth + 1"):
                wide.append(view)
        check("WebKit: no screen scrolls sideways", not wide, str(wide))
        errs = js("return window.__errs")
        check("WebKit: no errors and no security policy violations", not errs, str(errs))
    finally:
        driver.quit()

    failed = [name for name, ok in results if not ok]
    print(f"\n{len(results) - len(failed)} of {len(results)} checks passed")
    sys.exit(1 if failed else 0)


main()
