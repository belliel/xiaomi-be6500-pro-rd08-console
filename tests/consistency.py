import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

base = Path(sys.argv[1]).resolve().as_uri() + "/"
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
    page.goto(base + "index.html#settings/wifi")
    page.wait_for_timeout(300)

    def section(name):
        page.click('#subnav [data-section="' + name + '"]')
        page.wait_for_function("h => location.hash === h", arg="#settings/" + name)
        page.wait_for_timeout(60)

    def card(title):
        return page.locator(".card", has=page.locator("h2", has_text=title))

    def confirm(expect=None):
        dialog = page.locator("#confirm")
        dialog.wait_for(state="visible", timeout=3000)
        text = dialog.locator("h2").inner_text() + " / " + dialog.locator("#confirm-body").inner_text()
        dialog.locator('[value="confirm"]').click()
        return expect is None or expect in text, text

    def maybe_confirm():
        page.wait_for_timeout(150)
        if page.locator("#confirm").is_visible():
            page.locator('#confirm [value="confirm"]').click()

    def problem(c):
        return c.locator("[data-problem]").inner_text()

    def save(c):
        c.locator("[data-save]").click()
        page.wait_for_timeout(100)

    ch5 = page.locator("#ch5 option").evaluate_all("o => o.map(x => x.value)")
    check("5 GHz offers only China channels", "100" not in ch5 and "140" not in ch5 and "64" in ch5 and "149" in ch5, ch5)
    radio = card("Channels and signal")
    page.select_option("#ch5", "52")
    check("mesh node rules out 52 to 64", "Channels 52 to 64" in problem(radio), problem(radio))
    radio.locator("[data-discard]").click()

    section("mesh")
    page.locator('#mesh-list [aria-label="Remove Hallway node"]').click()
    confirm()
    page.wait_for_timeout(200)
    section("wifi")
    page.select_option("#ch5", "52")
    check("radar channel allowed without nodes", problem(radio) == "", problem(radio))
    save(radio)
    confirm()
    page.wait_for_timeout(1400)
    section("mesh")
    page.click("#mesh-search")
    page.wait_for_timeout(1900)
    page.click('[data-mesh="add"]')
    page.wait_for_timeout(2900)
    status = page.locator("#mesh-status").inner_text()
    check("adding a node moves 5 GHz off the radar channel", page.locator("#ch5").input_value() == "auto" and "automatic channel" in status, status)
    section("wifi")
    check("radio card stays clean after the move", radio.locator("[data-save]").is_disabled() and problem(radio) == "")

    section("internet")
    types = page.locator("#ipv6-type option").evaluate_all("o => o.map(x => x.value)")
    check("IPv6 types match the stock list", types == ["off", "auto", "native", "pppoe", "static", "pass"], types)
    page.select_option("#ipv6-type", "native")
    nat6 = page.locator('#ipv6-form [data-key="nat6"]')
    check("NAT6 is a DHCPv6 option", nat6.is_visible())
    page.select_option("#ipv6-type", "auto")
    check("NAT6 hidden for automatic", nat6.is_hidden())
    card("IPv6").locator("[data-discard]").click()

    section("qos")
    qos = card("QoS")
    qos.locator('[data-key="on"]').click()
    save(qos)
    page.wait_for_timeout(1400)
    section("internet")
    dual = card("Dual WAN")
    dual.locator('[data-key="on"]').click()
    check("dual WAN refuses while QoS is on", "Turn off QoS" in problem(dual), problem(dual))
    dual.locator("[data-discard]").click()
    section("qos")
    qos.locator('[data-key="on"]').click()
    save(qos)
    page.wait_for_timeout(1400)
    section("internet")
    dual.locator('[data-key="on"]').click()
    save(dual)
    ok, text = confirm("second line")
    check("dual WAN confirms the port switch", ok, text)
    page.wait_for_timeout(1400)
    section("qos")
    qos.locator('[data-key="on"]').click()
    check("QoS refuses while dual WAN is on", "alongside dual WAN" in problem(qos), problem(qos))
    qos.locator("[data-discard]").click()
    section("vpn")
    page.click('[data-connect="0"]')
    page.wait_for_timeout(300)
    check("VPN refuses while dual WAN is on", "alongside dual WAN" in page.locator("#vpn-status").inner_text())
    check("VPN offers only PPTP and L2TP", page.locator("#vpn-proto button").all_inner_texts() == ["L2TP", "PPTP"])
    section("internet")
    dual.locator('[data-key="on"]').click()
    save(dual)
    confirm("Turn off dual WAN")
    page.wait_for_timeout(1400)
    section("vpn")
    page.click('[data-connect="0"]')
    page.wait_for_timeout(1800)
    check("VPN connects once dual WAN is off", "Connected to Office" in page.locator("#vpn-status").inner_text())
    section("qos")

    section("ports")
    ports = card("Ethernet ports")
    ports.locator('[data-key="lag"]').click()
    save(ports)
    ok, text = confirm("Combine ports 3 and 4")
    check("combining ports asks first", ok, text)
    page.wait_for_timeout(1400)

    section("devices")
    page.locator('#device-rows [aria-label="Edit Desk display"]').click()
    page.wait_for_timeout(200)
    page.fill("#device-name", "Office TV")
    card("Device rules").locator("[data-save]").click()
    page.wait_for_timeout(1400)
    check("renamed device reaches the Monitor port tile", "Office TV" in page.locator("#port-list").inner_text(), page.locator("#port-list li").nth(1).inner_text())

    section("internet")
    wan = card("Connection")
    wan.locator('[data-value="static"]').click()
    page.fill("#wan-ip", "198.51.100.9")
    page.fill("#wan-mask", "255.255.255.0")
    page.fill("#wan-gateway", "198.51.100.1")
    ddns = card("Dynamic DNS")
    save(wan)
    maybe_confirm()
    page.wait_for_timeout(1400)
    ddns.locator('[data-key="on"]').click()
    page.fill("#ddns-host", "studio.example.net")
    page.fill("#ddns-user", "studio")
    page.fill("#ddns-pass", "secret-pass")
    save(ddns)
    page.wait_for_timeout(1400)
    check("DDNS points to the static address", "198.51.100.9" in page.locator("#ddns-facts").inner_text(), page.locator("#ddns-facts").inner_text())

    section("ports")
    ports.locator('[data-key="wan"] [data-value="2"]').click()
    save(ports)
    confirm("port 2")
    page.wait_for_timeout(1400)
    page.evaluate("location.hash = 'overview'")
    page.wait_for_timeout(300)
    metric = page.locator(".metric-download strong").first.inner_text()
    check("no internet means no traffic now", metric == "0" and "No internet" in page.locator("#online").inner_text(), metric)
    clients = page.locator("#client-list").inner_text()
    check("the device on the internet port leaves the list", "Office TV" not in clients and "Studio laptop" in clients and page.locator("#client-count").inner_text() == "4", clients)
    usage = page.locator("#usage-list").inner_text()
    check("top devices show zero rates", all(cell == "0" for cell in page.locator("#usage-list td").all_inner_texts()), usage)

    page.evaluate("location.hash = 'settings/system'")
    page.wait_for_timeout(200)
    check("no log download on the RD08", page.locator("#log-save").count() == 0 and page.locator("#log-upload").count() == 1)
    page.evaluate("location.hash = 'settings/security'")
    page.wait_for_timeout(200)
    check("no HTTPS or firewall toggles", page.locator('[data-key="https"], [data-key="firewall"]').filter(visible=True).count() == 0)

    setup = browser.new_page(viewport={"width": 1280, "height": 900})
    setup.goto(base + "setup.html")
    setup.wait_for_timeout(300)
    lead = setup.locator("text=four Ethernet ports").count()
    check("setup does not promise a WAN-marked port", lead == 1 and setup.locator("text=marked WAN").count() == 0)

    check("no console errors", not errors, errors)
    browser.close()
print(f"{sum(results)}/{len(results)} passed")
