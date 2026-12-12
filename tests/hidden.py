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
    page.goto(base + entry + "#settings/wifi")
    page.wait_for_timeout(300)

    def section(name):
        page.click('#subnav [data-section="' + name + '"]')
        page.wait_for_function("h => location.hash === h", arg="#settings/" + name)
        page.wait_for_timeout(60)

    def card(title):
        return page.locator(".card", has=page.locator("h2", has_text=title))

    def confirm(expect=None, tone=None, accept=True):
        dialog = page.locator("#confirm")
        dialog.wait_for(state="visible", timeout=3000)
        title = dialog.locator("h2").inner_text()
        body = dialog.locator("#confirm-body").inner_text()
        ok = expect is None or expect in title or expect in body
        if tone:
            ok = ok and tone in (dialog.locator('[value="confirm"]').get_attribute("class") or "")
        dialog.locator('[value="confirm"]' if accept else '[value="cancel"]').click()
        return ok, title + " / " + body

    def status(c):
        return c.locator(".card-head .status").inner_text()

    def bands():
        return page.locator(".scan-band")

    radio = card("Channels and signal")
    check("scan result starts hidden", page.locator("#scan-result").is_hidden())
    page.click("#scan-run")
    page.wait_for_timeout(100)
    check("scan shows a busy state", page.locator("#scan-run").inner_text() == "Scanning" and page.locator("#scan-run").is_disabled())
    page.wait_for_timeout(1900)
    check("scan result appears", page.locator("#scan-result").is_visible() and page.locator("#scan-run").inner_text() == "Scan again")
    check("both bands are charted", bands().count() == 2 and page.locator(".spectrum li").count() == 26)
    b24 = bands().nth(0).inner_text()
    check("2.4 GHz names the current and quietest channel", "Now on 6, picked by Automatic" in b24 and "Channel 11 is the quietest at 8%" in b24, b24.replace("\n", " "))
    b5 = bands().nth(1).inner_text()
    check("5 GHz skips radar channels while a mesh node runs", "Channel 161 is the quietest" in b5 and "radar" not in b5, b5.replace("\n", " "))
    check("bars mark current and quietest", page.locator(".spectrum").nth(0).locator("li[data-current] .ch").inner_text() == "6" and page.locator(".spectrum").nth(0).locator("li[data-best] .ch").inner_text() == "11")
    check("bars carry text for screen readers", "9 networks, 72% busy, current" in page.locator(".spectrum li[data-current] .sr-only").first.inner_text())
    check("scan time is shown", "Scanned at" in page.locator("#scan-result .legend").inner_text())

    page.click('[data-use="ch24"]')
    check("use writes the channel", page.input_value("#ch24") == "11" and page.evaluate("document.activeElement.id") == "ch24")
    check("use leaves a hint to save", "Save the changes below" in bands().nth(0).inner_text() and page.locator('[data-use="ch24"]').count() == 0)
    check("use makes the form dirty", radio.locator("[data-save]").is_enabled())
    radio.locator("[data-save]").click()
    ok, text = confirm("Restart Wi-Fi")
    page.wait_for_timeout(1300)
    check("saved channel is now the quietest", ok and "Channel 11, already the quietest" in bands().nth(0).inner_text(), bands().nth(0).inner_text().replace("\n", " "))

    page.select_option("#width5", "160")
    page.select_option("#ch5", "auto")
    radio.locator("[data-save]").click()
    confirm()
    page.wait_for_timeout(1300)
    check("160 MHz keeps the pick in 36 to 48", "Channel 48 is the quietest" in bands().nth(1).inner_text(), bands().nth(1).inner_text().replace("\n", " "))
    page.select_option("#width5", "auto")
    radio.locator("[data-save]").click()
    confirm()
    page.wait_for_timeout(1300)

    section("mesh")
    backhaul = card("Backhaul")
    check("backhaul starts automatic", "cable when one is plugged in" in page.locator("#backhaul-hint").inner_text() and backhaul.locator('[data-key="rstp"]').is_visible())
    backhaul.locator('[data-value="wireless"]').click()
    check("wi-fi backhaul hides loop protection", backhaul.locator('[data-key="rstp"]').is_hidden() and "5 GHz" in page.locator("#backhaul-hint").inner_text())
    backhaul.locator('[data-value="wired"]').click()
    backhaul.locator("[data-save]").click()
    ok, text = confirm("goes offline")
    page.wait_for_timeout(1300)
    mesh = page.locator("#mesh-list").inner_text()
    check("cable backhaul asks and warns", ok, text)
    check("node without a cable goes offline", "Offline" in mesh and "Needs a cable" in mesh, mesh.replace("\n", " "))
    backhaul.locator('[data-value="auto"]').click()
    backhaul.locator("[data-save]").click()
    confirm()
    page.wait_for_timeout(1300)
    check("automatic brings the node back", "Offline" not in page.locator("#mesh-list").inner_text())

    page.click('#mesh-list [data-drop="0"]')
    confirm("Remove")
    page.wait_for_timeout(200)
    section("wifi")
    b5 = bands().nth(1).inner_text()
    check("without nodes the scan offers a radar channel", "Channel 56 is the quietest" in b5 and "radar check" in b5, b5.replace("\n", " "))

    section("wifi")
    page.click('#wifi-form [data-key="merge"]')
    page.click('[data-key="band5"]')
    page.click("#wifi-save")
    confirm()
    page.wait_for_timeout(1400)
    check("scan notes a band that is off", "The 5 GHz band is off" in bands().nth(1).inner_text() and page.locator('[data-use="ch5"]').count() == 0)
    section("mesh")
    backhaul.locator('[data-value="wireless"]').click()
    check("wi-fi backhaul needs 5 GHz", "5 GHz" in backhaul.locator("[data-problem]").inner_text() and backhaul.locator("[data-save]").is_disabled())
    backhaul.locator("[data-discard]").click()
    section("wifi")
    page.click('[data-key="band5"]')
    page.click('#wifi-form [data-key="merge"]')
    page.click("#wifi-save")
    confirm()
    page.wait_for_timeout(1400)

    section("internet")
    dual = card("Dual WAN")
    dual.locator('[data-key="on"]').click()
    check("backup names both ports", dual.locator('[data-key="main"] button').all_inner_texts() == ["Port 1", "Port 4"] and page.locator("#dualwan-hint").inner_text() == "Uses port 4 only while port 1 is down.", dual.locator('[data-key="main"] button').all_inner_texts())
    dual.locator('[data-key="main"] [data-value="second"]').click()
    check("main line swaps the hint", page.locator("#dualwan-hint").inner_text() == "Uses port 1 only while port 4 is down.")
    dual.locator('[data-key="port"] [data-value="3"]').click()
    check("port change relabels the main line", dual.locator('[data-key="main"] button').all_inner_texts() == ["Port 1", "Port 3"] and "port 3 is down" in page.locator("#dualwan-hint").inner_text())
    dual.locator('[data-key="mode"] [data-value="balance"]').click()
    check("balance shows the split, not the main line", page.locator("#dualwan-split").is_visible() and dual.locator('[data-key="main"]').is_hidden())
    page.select_option("#dualwan-split", "70")
    check("split hint follows", "Port 1 takes 70% and port 3 takes 30%" in page.locator("#dualwan-split-hint").inner_text(), page.locator("#dualwan-split-hint").inner_text())
    dual.locator("[data-discard]").click()

    section("security")
    fw = card("Firewall")
    check("firewall defaults", fw.locator('[data-key="spi"]').get_attribute("aria-checked") == "true" and fw.locator('[data-key="ping"]').get_attribute("aria-checked") == "false")
    fw.locator('[data-key="ping"]').click()
    fw.locator("[data-save]").click()
    page.wait_for_timeout(100)
    check("turning ping on needs no confirm", page.locator("#confirm").is_hidden())
    page.wait_for_timeout(1300)
    check("ping applied", "Applied at" in status(fw))
    fw.locator('[data-key="spi"]').click()
    fw.locator("[data-save]").click()
    ok, text = confirm("stateful inspection", "btn-danger", accept=False)
    page.wait_for_timeout(100)
    check("SPI off asks with a danger button", ok, text)
    check("cancel keeps the change unsaved", fw.locator("[data-save]").is_enabled())
    fw.locator("[data-discard]").click()

    rows = page.locator("#newcomer-list li")
    check("two new devices listed", rows.count() == 2 and "android-7f3c" in rows.nth(0).inner_text() and "First joined today" in rows.nth(0).inner_text())
    rows.nth(0).locator("[data-block]").click()
    ok, text = confirm("Block android-7f3c", "btn-danger")
    page.wait_for_timeout(200)
    check("block asks with a danger button", ok, text)
    check("blocked row says so and loses Block", "Blocked from Wi-Fi" in rows.nth(0).inner_text() and rows.nth(0).locator("[data-block]").count() == 0)
    check("focus stays on the row", page.evaluate("document.activeElement.dataset.known") == "00:00:5E:00:53:8B")
    join = card("Who can join Wi-Fi")
    check("access list switches to block", join.locator('[data-key="mode"] [aria-pressed="true"]').get_attribute("data-value") == "block" and join.locator("[data-save]").is_disabled())
    check("blocked device row in access list is on", join.locator('[data-key="block:00:00:5E:00:53:8B"]').get_attribute("aria-checked") == "true")

    rows.nth(1).locator("[data-known]").click()
    page.wait_for_timeout(100)
    check("it's mine removes the row", rows.count() == 1 and "Kitchen speaker" not in page.locator("#newcomer-list").inner_text())
    check("status offers undo", "Marked Kitchen speaker as yours" in page.locator("#newcomers-status").inner_text())
    page.click("#newcomers-status .undo")
    page.wait_for_timeout(100)
    check("undo restores the row", rows.count() == 2 and "Kitchen speaker" in rows.nth(1).inner_text())
    rows.nth(0).locator("[data-known]").click()
    rows.nth(0).locator("[data-known]").click()
    page.wait_for_timeout(100)
    check("empty state after both are known", rows.count() == 0 and page.locator("#newcomer-list + .empty").is_visible())

    page.click('[data-nav="overview"]')
    page.wait_for_timeout(200)
    clients = page.locator("#client-list").inner_text()
    check("blocked newcomer leaves Overview", "android-7f3c" not in clients and "New" not in clients, clients.replace("\n", " "))

    page.goto(base + entry + "?demo=router#overview")
    page.wait_for_timeout(300)
    tags = page.locator("#client-list .tag")
    check("Overview tags the new devices", tags.count() == 2 and tags.first.inner_text() == "New")

    page.goto(base + entry + "?demo=repeater#settings/wifi")
    page.wait_for_timeout(300)
    page.click("#scan-run")
    page.wait_for_timeout(2000)
    b5 = bands().nth(1).inner_text()
    check("repeater scan says the channel cannot move", "Follows Home-5G on channel 149, so it cannot move" in b5 and page.locator('[data-use="ch5"]').count() == 0, b5.replace("\n", " "))
    check("repeater can still move 2.4 GHz", page.locator('[data-use="ch24"]').count() == 1)

    page.goto(base + entry + "?demo=ap#settings/security")
    page.wait_for_timeout(300)
    check("access point hides the firewall", card("Firewall").is_hidden())
    check("access point lists new devices without Block", page.locator("#newcomer-list li").count() == 2 and page.locator("#newcomer-list [data-block]").count() == 0 and page.locator("#newcomer-list [data-known]").count() == 2)

    page.set_viewport_size({"width": 320, "height": 800})
    page.goto(base + entry + "#settings/wifi")
    page.wait_for_timeout(300)
    page.click("#scan-run")
    page.wait_for_timeout(2000)
    over = page.evaluate("document.documentElement.scrollWidth - innerWidth")
    check("no horizontal scroll at 320", over <= 0, over)
    labels = page.evaluate("""() => [...document.querySelectorAll('.spectrum')].map(list => {
      const boxes = [...list.querySelectorAll('.ch')].map(ch => ch.getBoundingClientRect());
      return boxes.slice(1).some((box, i) => box.left < boxes[i].right - 0.5);
    })""")
    check("channel labels do not overlap at 320", not any(labels), labels)
    page.goto(base + entry + "#settings/security")
    page.wait_for_timeout(300)
    row = page.locator("#newcomer-list li").first.bounding_box()
    actions = page.locator("#newcomer-list li .actions").first.bounding_box()
    check("row actions fit at 320", actions["x"] + actions["width"] <= row["x"] + row["width"] + 0.5, (row, actions))

    check("no console errors", not errors, errors)
    browser.close()

print(f"{sum(results)} of {len(results)} passed")
