"""Verify requests from the live console against simulated MiWiFi versions."""

import json
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from playwright.sync_api import sync_playwright

DESIGN = Path(sys.argv[1]).resolve()
MAC = "00:00:5E:00:53:01"
results = []


def check(name, passed):
    results.append(bool(passed))
    print(("PASS " if passed else "FAIL ") + firmware + " " + name)


def handle(route):
    request = route.request
    url = urlsplit(request.url)
    if url.path.startswith("/static/rd08-design/"):
        return route.fulfill(path=str(DESIGN / url.path.removeprefix("/static/rd08-design/")))
    if url.path == "/rd08/live":
        return route.fulfill(json={
            "firmware": firmware, "mode": "router", "uptime": 80, "memory": [800, 200], "cpu": [100, 25],
            "uplink": {"up": True, "port": 1}, "ports": [{"link": True, "wan": True}, {}, {}, {}],
            "devices": [], "wifi": [],
        })
    if url.path == "/rd08/history":
        return route.fulfill(body="")
    api = url.path.split("/api/")[-1]
    if api == "misystem/c_upload":
        return route.fulfill(status=413, body="Request Entity Too Large")
    data = dict(parse_qsl(request.post_data or url.query))
    calls.append((api, request.method, data))
    if data.get("domain") == "rejected.example.net":
        return route.fulfill(json={"code": 1})
    answer = {
        "xqnetwork/ddns": {"list": services},
        "xqnetwork/get_server": {"domain": "home.example.net"},
        "xqnetwork/ddns_get_server": {"domain": "home.example.net", "wanindex": "WAN2", "iptype": "2"},
        "misystem/devicelist": {"list": [{"mac": MAC, "name": "Laptop", "type": 0}]},
        "misystem/qos_info": {"list": [{"mac": MAC, "qos": {"upmax": 125, "downmax": 125}}]},
    }.get(api, {})
    return route.fulfill(json={"code": 0, **answer})


with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    for firmware in ("1.1.26", "1.1.123"):
        modern = firmware == "1.1.123"
        noip, dyn = (2, 9) if modern else (1, 4)
        calls, errors = [], []
        services = [{"id": str(noip), "enabled": 1}]
        page = browser.new_page()
        page.set_default_timeout(5000)
        page.on("pageerror", lambda error: errors.append(error.stack))
        page.add_init_script("sessionStorage.setItem('rd08-token', 'test')")
        page.route("**/*", handle)
        page.goto("http://router.test/static/rd08-design/index.html#settings/internet")
        page.wait_for_function("document.documentElement.hasAttribute('data-live') && ddnsList !== null")
        check("both firmware labels", page.locator("[data-firmware]").all_text_contents() == ["MiWiFi " + firmware] * 2)
        get = ("xqnetwork/ddns_get_server", "POST") if modern else ("xqnetwork/get_server", "GET")
        toggle = "xqnetwork/ddns_switch" if modern else "xqnetwork/server_switch"
        check("reads No-IP", page.input_value("#ddns-provider") == "noip" and (*get, {"id": str(noip)}) in calls)
        page.evaluate("saveDdns(ddnsNow)")
        edit = next(data for api, _, data in calls if api == "xqnetwork/ddns_edit")
        check("edit preserves WAN and IP type", (edit.get("wanindex"), edit.get("iptype")) ==
              (("WAN2", "2") if modern else (None, None)))
        add = "xqnetwork/ddns_add" if modern else "xqnetwork/add_server"
        rejected = page.evaluate("""saveDdns({on: true, provider: 'oray', host: 'rejected.example.net'})
            .then(() => false, () => true)""")
        attempt = next(data for api, _, data in calls if api == add)
        check("failed Oray add keeps No-IP enabled", rejected and attempt["id"] == ("1" if modern else "2")
              and not any(api == toggle for api, _, _ in calls))
        page.evaluate("saveDdns({on: false})")
        check("disable uses current service", (toggle, "GET", {"id": str(noip), "on": "0"}) in calls)
        services.clear()
        page.evaluate("loadDdns()")
        page.evaluate("saveDdns({on: true, provider: 'dyn', host: 'home.example.net', user: 'test', password: 'test'})")
        params = next(data for api, method, data in reversed(calls) if api == add and method == "POST")
        check("new Dyn provider", params["id"] == str(dyn) and (params.get("wanindex"), params.get("iptype")) ==
              (("WAN1", "0") if modern else (None, None)))
        if modern:
            services.append({"id": "4", "enabled": 1})
            calls.clear()
            page.evaluate("loadDdns().catch(() => {})")
            page.evaluate("saveDdns({on: false}).catch(() => {})")
            check("unknown provider left alone", page.locator("#ddns-form").evaluate("form => form.inert")
                  and [api for api, _, _ in calls if api.startswith("xqnetwork/ddns")] == ["xqnetwork/ddns"])
        page.wait_for_function("mac => prefs[mac]?.limit", arg=MAC)
        page.evaluate("deviceForm.save({...prefs[deviceMac], limit: false}, prefs[deviceMac])")
        if modern:
            limits = next(data for api, method, data in calls if api == "misystem/qos_limits" and method == "POST")
            check("clears both limits", json.loads(limits["data"]) == [{"mac": MAC, "maxup": 0, "maxdown": 0}])
        else:
            check("clears limits", ("misystem/qos_offlimit", "POST", {"mac": MAC}) in calls)
        message = page.evaluate("restore(new File([], 'backup')).catch(error => error.message)")
        check("oversized backup stops before restore", "upload limit" in message and
              not any(api == "misystem/c_restore" for api, _, _ in calls))
        check("no browser errors", not errors)
        page.close()
    browser.close()

print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
