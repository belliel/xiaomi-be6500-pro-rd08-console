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

    def open_at(query, hash):
        page.goto(base + entry + query + hash)
        page.wait_for_timeout(300)

    def section(name):
        page.click('#subnav [data-section="' + name + '"]')
        page.wait_for_function("h => location.hash === h", arg="#settings/" + name)
        page.wait_for_timeout(60)

    def card(title):
        return page.locator(".card", has=page.locator("h2", has_text=title))

    def confirm():
        page.locator("#confirm").wait_for(state="visible", timeout=3000)
        page.locator('#confirm [value="confirm"]').click()

    def run_health():
        page.click("#health-run")
        page.wait_for_timeout(1700)

    def rows():
        return page.locator("#health-list li")

    def row(title):
        return page.locator("#health-list li", has_text=title)

    def states():
        return [rows().nth(i).get_attribute("data-state") for i in range(rows().count())]

    def status():
        return page.locator("#health-status").inner_text()

    def focused():
        return page.evaluate("document.activeElement.id || document.activeElement.dataset.key || document.activeElement.tagName")

    open_at("?demo=router", "#settings/system")
    check("health check is the first System card", page.locator('[data-section="system"] .card h2').first.inner_text() == "Health check")
    check("results start hidden", page.locator("#health-list").is_hidden())
    page.click("#health-run")
    page.wait_for_timeout(100)
    check("check shows a busy state", page.locator("#health-run").inner_text() == "Checking" and page.locator("#health-run").is_disabled())
    page.wait_for_timeout(1600)
    check("results appear", page.locator("#health-list").is_visible() and page.locator("#health-run").inner_text() == "Check again")
    check("findings sorted worst first", states() == sorted(states(), key=["bad", "warn", "ok"].index), states())
    check("summary counts what to look at", status() == "3 to check", status())
    channels = row("Busy Wi-Fi channels").inner_text()
    check("busy channels name both bands", "2.4 GHz channel 6 is 72% busy, channel 11 is at 8%" in channels and "5 GHz channel 44 is 52% busy, channel 161 is at 6%" in channels, channels.replace("\n", " "))
    check("gateway protection is suggested", row("Gateway spoofing protection is off").get_attribute("data-state") == "warn")
    check("new devices are named", "android-7f3c and Kitchen speaker joined for the first time" in row("2 new devices this week").inner_text())
    check("healthy parts read as fine", all(row(t).get_attribute("data-state") == "ok" for t in ["Internet connection", "Firmware", "Wi-Fi security", "Mesh", "Hardware"]))
    check("internet row names the port", "Works through port 1." in row("Internet connection").inner_text())
    check("fine rows have no action", row("Firmware").locator("a").count() == 0 and row("Busy Wi-Fi channels").locator("a").inner_text() == "Scan channels")
    check("rows carry text for screen readers", row("Firmware").locator(".sr-only").inner_text().startswith("Fine") and row("Busy Wi-Fi channels").locator(".sr-only").inner_text().startswith("Worth a look"))

    row("Gateway spoofing protection is off").locator("a").click()
    page.wait_for_timeout(400)
    check("finding opens the firewall switch", page.evaluate("location.hash") == "#settings/security" and focused() == "arp", focused())
    page.keyboard.press("Space")
    card("Firewall").locator("[data-save]").click()
    page.wait_for_timeout(1300)
    section("system")
    page.wait_for_timeout(100)
    check("coming back refreshes the check", row("Firewall").get_attribute("data-state") == "ok" and status() == "2 to check", status())

    row("Busy Wi-Fi channels").locator("a").click()
    page.wait_for_timeout(400)
    check("channel finding lands on the scan button", page.evaluate("location.hash") == "#settings/wifi" and focused() == "scan-run", focused())

    section("security")
    page.locator("#newcomer-list [data-known]").first.click()
    page.locator("#newcomer-list [data-known]").first.click()
    section("mesh")
    backhaul = card("Backhaul")
    backhaul.locator('[data-value="wired"]').click()
    backhaul.locator("[data-save]").click()
    confirm()
    page.wait_for_timeout(1300)
    section("security")
    card("Firewall").locator('[data-key="spi"]').click()
    card("Firewall").locator("[data-save]").click()
    confirm()
    page.wait_for_timeout(1300)
    section("system")
    page.wait_for_timeout(100)
    check("known devices clear the finding", row("New devices").get_attribute("data-state") == "ok")
    check("cable backhaul flags the node", row("1 mesh node offline").get_attribute("data-state") == "warn" and "Hallway node has no cable" in row("1 mesh node offline").inner_text())
    check("SPI off is a problem on top", rows().first.get_attribute("data-state") == "bad" and "Stateful inspection is off" in rows().first.inner_text())
    check("summary counts problems and warnings", status() == "1 problem, 2 to check", status())

    open_at("?demo=ap-unplugged", "#settings/system")
    run_health()
    first = rows().first
    check("unplugged access point is a problem", first.get_attribute("data-state") == "bad" and "Connection to the main router" in first.inner_text() and "No cable" in first.inner_text(), first.inner_text().replace("\n", " "))
    check("access point has no router-only findings", row("Firewall").count() == 0 and row("Gateway").count() == 0 and row("Mesh").count() == 0)
    first.locator("a").click()
    page.wait_for_timeout(400)
    check("connection finding lands on diagnostics", focused() == "diag-run", focused())

    open_at("?demo=repeater-weak", "#settings/system")
    run_health()
    link = row("Link to Home-5G")
    check("weak repeater link is worth a look", link.get_attribute("data-state") == "warn" and "Weak signal" in link.inner_text(), link.inner_text().replace("\n", " "))
    check("repeater channels that follow the main router are not flagged", "5 GHz" not in row("Busy Wi-Fi channels").inner_text())
    page.select_option("#scenario", "repeater")
    page.wait_for_timeout(300)
    check("scenario switch refreshes the check", row("Link to Home-5G").get_attribute("data-state") == "ok" and "Strong signal, −44 dBm." in row("Link to Home-5G").inner_text())

    open_at("?demo=router", "#settings/devices")
    device_rows = page.locator("#device-rows").inner_text()
    check("speaker row says it stays on its band", "Stays on 2.4 GHz" in page.locator("#device-rows li", has_text="Kitchen speaker").inner_text(), device_rows.replace("\n", " "))
    page.locator('#device-rows [aria-label="Edit Studio laptop"]').click()
    page.wait_for_timeout(300)
    steer = page.locator('#device-form [data-key="steer"]')
    check("Wi-Fi device shows band steering on", steer.is_visible() and steer.get_attribute("aria-checked") == "true" and page.locator("#device-steer-hint").inner_text() == "")
    steer.click()
    page.locator("#device-form [data-save]").click()
    page.wait_for_timeout(1300)
    check("turning it off shows in the row", "Stays on 5 GHz" in page.locator("#device-rows li", has_text="Studio laptop").inner_text())
    page.locator('#device-rows [aria-label="Edit Desk display"]').click()
    page.wait_for_timeout(300)
    check("wired device has no band steering", page.locator("#device-band").is_hidden())
    page.locator('#device-rows [aria-label="Edit Kitchen speaker"]').click()
    page.wait_for_timeout(300)
    check("speaker form shows steering off", steer.get_attribute("aria-checked") == "false")
    section("wifi")
    page.click('[data-key="merge"]')
    page.click("#wifi-save")
    confirm()
    page.wait_for_timeout(1400)
    section("devices")
    check("separate names explain the limit", "Works only while both bands share one name" in page.locator("#device-steer-hint").inner_text())

    page.set_viewport_size({"width": 320, "height": 800})
    open_at("?demo=router", "#settings/system")
    run_health()
    over = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    check("no horizontal scroll at 320", over <= 0, over)
    fits = page.evaluate("""() => [...document.querySelectorAll('#health-list li')].every(li => {
      const box = li.getBoundingClientRect();
      return [...li.children].every(child => child.getBoundingClientRect().right <= box.right + 0.5);
    })""")
    check("health rows fit at 320", fits)

    check("no console errors", not errors, errors)
    browser.close()

print(f"{sum(results)} of {len(results)} passed")
