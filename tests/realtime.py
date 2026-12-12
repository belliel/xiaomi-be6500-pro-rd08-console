import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

base = Path(sys.argv[1]).resolve().as_uri() + "/"
entry = sys.argv[2] if len(sys.argv) > 2 else "index.html"
results = []


def check(name, ok, detail: object = ""):
    results.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + (" | " + str(detail) if detail else ""))


with sync_playwright() as p:
    browser = p.chromium.launch()
    errors = []
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(base + entry + "?demo=router#monitor")
    page.wait_for_timeout(300)

    monitor = page.locator('[data-chart="monitor"]')
    overview = page.locator('[data-chart="overview"]')

    def snapshot():
        return page.evaluate("""() => ({
          live: document.querySelector('[data-chart="monitor"] .line-down').getAttribute('d'),
          hour: document.querySelector('[data-chart="overview"] .line-down').getAttribute('d'),
          down: [...document.querySelectorAll('.metric-download strong')].map(n => n.textContent),
          usage: document.querySelector('#usage-list').textContent,
          cpu: document.querySelector('#gauge-list dd').textContent,
          stats: document.querySelector('#range-stats').textContent
        })""")

    check("badge says the data is live", page.locator("#sample-label").inner_text() == "Live demo data")
    check("monitor opens on Live", page.locator('.monitor-graph [data-range="live"]').get_attribute("aria-pressed") == "true")
    check("live axis counts back from now", monitor.locator(".times").inner_text().split("\n") == ["−2:00", "−1:30", "−1:00", "−0:30", "Now"], monitor.locator(".times").inner_text())
    check("live caption", "last 2 minutes" in page.locator("#range-caption").inner_text())
    check("history axis uses the real clock", overview.locator(".times span").last.inner_text() == page.evaluate("new Date().toTimeString().slice(0, 5)"))

    before = snapshot()
    page.wait_for_timeout(4300)
    after = snapshot()
    check("live line moves", before["live"] != after["live"])
    check("current rate updates", before["down"] != after["down"] or before["usage"] != after["usage"], (before["down"], after["down"]))
    check("both views show the same current rate", len(set(after["down"])) == 1, after["down"])
    check("hour chart updates its last point", before["hour"] != after["hour"] or before["down"] != after["down"])
    expected = page.evaluate("String(Math.max(...live.slice(1).map(sample => sample.rate[0])))")
    check("stats follow the live window", page.locator("#range-stats td").first.inner_text() == expected, expected)
    labels = monitor.locator(".plot-labels span").all_inner_texts()
    check("axis scale is a round number", labels[2] == "0" and int(labels[0]) == 2 * int(labels[1]) and int(labels[0]) in [80, 160, 320, 480, 640, 960, 1280], labels)
    peak = page.evaluate("Math.max(...[...document.querySelectorAll('#range-stats td')].map(td => +td.textContent))")
    check("scale fits the peak", int(labels[0]) >= peak, (labels[0], peak))
    check("live line slides", page.evaluate("document.querySelector('[data-chart=\"monitor\"] .series').getAnimations().length") == 1)

    box = monitor.locator(".scrub").bounding_box()
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
    page.wait_for_timeout(100)
    frozen = page.evaluate("document.querySelector('[data-chart=\"monitor\"] .line-down').getAttribute('d')")
    tip = monitor.locator(".tip").inner_text()
    page.wait_for_timeout(2300)
    check("hovering freezes the chart", frozen == page.evaluate("document.querySelector('[data-chart=\"monitor\"] .line-down').getAttribute('d')") and tip == monitor.locator(".tip").inner_text())
    check("live tip shows seconds", len(monitor.locator(".tip time").inner_text()) == 8, monitor.locator(".tip time").inner_text())
    page.mouse.move(5, 5)
    page.wait_for_timeout(2300)
    check("leaving resumes the chart", frozen != page.evaluate("document.querySelector('[data-chart=\"monitor\"] .line-down').getAttribute('d')"))

    page.click('.monitor-graph [data-range="6h"]')
    page.wait_for_timeout(100)
    check("history range stops sliding", page.evaluate("document.querySelector('[data-chart=\"monitor\"] .series').style.transform") == "" and "last 6 hours" in page.locator("#range-caption").inner_text())
    page.click('.monitor-graph [data-range="live"]')

    rows = page.locator("#usage-list tr").count()
    check("top devices list every online device", rows == 5, rows)

    page.goto(base + entry + "?demo=ap-unplugged#monitor")
    page.wait_for_timeout(2400)
    check("no uplink means zero live traffic", page.locator(".metric-download strong").first.inner_text() == "0" and all(cell == "0" for cell in page.locator("#usage-list td").all_inner_texts()))
    last = page.evaluate("document.querySelector('[data-chart=\"monitor\"] .line-down').getAttribute('d').split(' ').pop()")
    check("the live line drops to zero", last == "100.00", last)

    page.goto(base + entry + "?demo=router#monitor")
    page.wait_for_timeout(300)
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_timeout(2300)
    check("reduced motion skips the slide", page.evaluate("document.querySelector('[data-chart=\"monitor\"] .series').getAnimations().length") == 0)

    check("no console errors", not errors, errors)
    browser.close()

print(f"{sum(results)} of {len(results)} passed")
