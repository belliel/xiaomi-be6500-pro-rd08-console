import json
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from playwright.sync_api import sync_playwright

DESIGN = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "console")
CRYPTO = Path(__file__).resolve().parent / "fixtures/crypto-js/crypto-js.js"
ORIGIN = "http://router.test"
SHOTS = Path(tempfile.gettempdir()) / "rd08-wizard-shots"
SHOTS.mkdir(exist_ok=True)
FACTORY_MAC = "00:00:5E:00:53:01"
INIT_APIS = {
    "xqsystem/init_info", "xqsystem/login", "xqsystem/set_privacy_new", "misystem/router_info", "misystem/vas_switch",
    "misystem/set_router_normal", "misystem/set_router_lanap_init", "misystem/set_router_wifiap_init", "misystem/status",
    "misystem/set_log", "misystem/pppoe_status", "misystem/net_diagnose_start", "misystem/net_diagnose_result", "misystem/messages",
    "misystem/get_netwan_mode", "misystem/get_config_result", "misystem/feature_info", "misystem/check_ip_conflict", "misystem/r_ip_conflict",
    "xqnetwork/wifi_list", "xqnetwork/wifi_detail_all", "xqnetwork/wifi_detail_all_two", "xqnetwork/wan_link", "xqnetwork/wan_info",
    "xqnetwork/set_wifi_ap", "xqnetwork/set_wifi", "xqnetwork/set_wan_new", "xqnetwork/set_wan_lan_port", "xqnetwork/set_wan",
    "xqnetwork/set_all_wifi", "xqnetwork/pppoe_status", "xqnetwork/pppoe_catch", "xqnetwork/get_wan_lan_port", "xqnetwork/get_netmode",
    "xqnetwork/get_is_ap", "xqnetwork/get_active_apcli_index", "xqnetwork/check_wan_type"
}
INIT_CALLS = {"misystem/set_router_normal", "misystem/set_router_lanap_init", "misystem/set_router_wifiap_init"}
results = []


def check(name, ok, detail: object = ""):
    results.append(bool(ok))
    print(("ok   " if ok else "FAIL ") + name + ("" if ok or detail == "" else " | " + str(detail)))


class Router:
    def __init__(self, inited=0, wan_type=2, fail=None, drop=None, login_code=0, gate=True, outage=0):
        self.inited = inited
        self.gate = gate
        self.outage = outage
        self.forbidden = []
        self.wan_type = wan_type
        self.fail = fail
        self.drop = drop
        self.login_code = login_code
        self.calls = []

    def handle(self, route):
        request = route.request
        url = urlsplit(request.url)
        path = url.path
        if path.startswith("/static/rd08-design/"):
            file = DESIGN / path.removeprefix("/static/rd08-design/")
            return route.fulfill(path=str(file)) if file.is_file() else route.fulfill(status=404, body="")
        if path.startswith("/js/crypto-js/rollups/"):
            return route.fulfill(path=str(CRYPTO), content_type="application/javascript")
        if path == "/cgi-bin/luci/web":
            return route.fulfill(body="<title>sign in</title>", content_type="text/html")
        if "/api/" not in path:
            return route.fulfill(status=404, body="")
        api = path.split("/api/", 1)[1]
        token = path.split(";stok=", 1)[1].split("/", 1)[0] if ";stok=" in path else ""
        params = dict(parse_qsl(request.post_data or "")) if request.method == "POST" else dict(parse_qsl(url.query))
        self.calls.append((api, request.method, token, params))
        if self.gate and not self.inited and api not in INIT_APIS:
            self.forbidden.append(api)
            return route.fulfill(status=403, body="<html><body><h1>403 Forbidden</h1></body></html>", content_type="text/html")
        if api in INIT_CALLS:
            self.inited = 1
        if self.inited and self.outage and api == "xqsystem/init_info":
            self.outage -= 1
            return route.abort("connectionrefused")
        if api == self.drop:
            return route.abort("connectionreset")
        if api == self.fail:
            return self.json(route, {"code": 1523, "msg": "Something went wrong on the router"})
        answer = {
            "xqsystem/init_info": {"code": 0, "inited": self.inited, "newEncryptMode": 1, "romversion": "1.1.123"},
            "misystem/router_info": {"mac": FACTORY_MAC, "name": "Factory name", "hardware": "RD08"},
            "xqsystem/login": {"code": self.login_code, "token": ("tok-2" if self.inited else "tok-1") if self.login_code == 0 else None},
            "xqnetwork/check_wan_type": {"code": 0, "wanType": self.wan_type},
            "misystem/devicelist": {"code": 0, "mac": "00:00:5e:00:53:77", "list": []},
            "xqnetwork/wan_link": {"code": 0, "link": 1},
            "xqnetwork/wifi_list": {"code": 0, "list": [
                {"ssid": "Upstairs", "band": "5g", "channel": 36, "rssi": -48, "encryption": "WPA2PSK", "enctype": "AES"},
                {"ssid": "Cafe", "band": "2g", "channel": 6, "rssi": -78, "encryption": "NONE", "enctype": "NONE"}
            ]},
            "misystem/set_router_normal": {"code": 0, "ip": "192.168.31.1", "cac_time": 69},
            "misystem/set_router_lanap_init": {"code": 0, "ip": "192.168.0.57"},
            "misystem/set_router_wifiap_init": {"code": 0, "ip": "192.168.0.58"}
        }.get(api, {"code": 0})
        if api == "xqsystem/login" and self.login_code:
            answer = {"code": self.login_code, "msg": "not allowed"}
        if self.inited and api in ("misystem/set_sys_time", "xqnetwork/mac_clone") and token != "tok-2":
            answer = {"code": 401, "msg": "Invalid token"}
        return self.json(route, answer)

    @staticmethod
    def json(route, body):
        return route.fulfill(body=json.dumps(body), content_type="application/json")

    def call(self, api, last=False):
        return next((call for call in (reversed(self.calls) if last else self.calls) if call[0] == api), None)

    def apis(self):
        return [call[0] for call in self.calls]


def open_page(browser, router, scheme="light", width=1280, hash=""):
    context = browser.new_context(viewport={"width": width, "height": 900}, color_scheme=scheme, timezone_id="Europe/Moscow")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route(ORIGIN + "/**", router.handle)
    page.goto(ORIGIN + "/static/rd08-design/setup.html" + hash)
    page.wait_for_timeout(300)
    return page, errors


def verify_secret(page, params, nonce_key="nonce", old="oldPwd", plain="admin", new=None):
    return page.evaluate("""([params, oldKey, plain, next]) => {
      const KEY = "a2ffa5c9be07488bbb04a3a47d3c5f6a";
      const proof = CryptoJS.SHA256(params.nonce + CryptoJS.SHA256(plain + KEY).toString()).toString();
      const result = {proof: params[oldKey] === proof};
      if (next) {
        const open = (algorithm, sealedText) => CryptoJS.AES.decrypt(sealedText, CryptoJS.enc.Hex.parse(CryptoJS[algorithm](plain + KEY).toString().slice(0, 32)), {iv: CryptoJS.enc.Hex.parse("64175472480004614961023454661220"), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7}).toString(CryptoJS.enc.Utf8);
        result.sha1 = open("SHA1", params.newPwd) === CryptoJS.SHA1(next + KEY).toString();
        result.sha256 = open("SHA256", params.newPwd256) === CryptoJS.SHA256(next + KEY).toString();
        result.plain = params.routerPwd === next;
      }
      return result;
    }""", [params, old, plain, new])


def fill_wifi(page, name="Home Base", password="correct horse"):
    page.fill("#ssid", name)
    page.fill("#wifi-pass", password)
    page.click('[data-step="wifi"] [data-next]')
    page.wait_for_timeout(100)


def start(page):
    page.click("#start")
    page.wait_for_function("location.hash === '#mode'", timeout=5000)


def wait_done(page, timeout=10000):
    page.wait_for_function("['Done', 'Not applied'].includes(document.querySelector('#step-count').textContent)", timeout=timeout)


def wait_review(page):
    page.wait_for_function("location.hash === '#review' && document.querySelector('#review').textContent.length > 0", timeout=5000)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch()

    router = Router()
    page, errors = open_page(browser, router)
    check("fresh: demo banner hidden", page.locator(".demo").is_hidden())
    check("fresh: shows the router firmware", page.locator("[data-firmware]").text_content() == "MiWiFi 1.1.123")
    check("fresh: time zone guessed from the device", "Moscow" in page.locator("#time-zone option:checked").inner_text(), page.locator("#time-zone option:checked").inner_text())
    page.goto(ORIGIN + "/static/rd08-design/setup.html#internet")
    page.wait_for_timeout(300)
    check("fresh: deep link without sign-in goes back to welcome", page.evaluate("location.hash") == "#welcome")
    page.select_option("#time-zone", label="Guernsey, Isle of Man, Jersey, London (UTC+0)")
    start(page)
    login = router.call("xqsystem/login")
    check("login: init sign-in with the default password", login and login[3].get("init") == "1" and login[3].get("username") == "admin" and login[3].get("logtype") == "2" and login[3].get("privacy") == "0", login)
    check("login: nonce carries the router mac", login and login[3]["nonce"].startswith("0_" + FACTORY_MAC + "_"), login)
    check("login: password proof is SHA256 of admin", verify_secret(page, {**login[3], "oldPwd": login[3]["password"]})["proof"])
    check("login: token stored", page.evaluate("sessionStorage.getItem('rd08-token')") == "tok-1")
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_function("document.querySelector('#detect').textContent.includes('DHCP')", timeout=5000)
    check("internet: cable detection calls check_wan_type with the token", router.call("xqnetwork/check_wan_type")[2] == "tok-1")
    check("internet: DHCP picked", page.locator('#wan-type [aria-pressed="true"]').inner_text() == "Automatic")
    check("mac: built-in by default, no field", page.locator('#mac-source [aria-pressed="true"]').inner_text() == "Built-in" and page.locator("#wan-mac").is_hidden())
    check("mac: device option off while the router hides its device list", page.locator('#mac-source [data-value="device"]').is_disabled())
    page.click('#mac-source [data-value="custom"]')
    check("mac: custom shows the field", page.locator("#wan-mac").is_visible())
    page.fill("#wan-mac", "01:00:5e:00:53:10")
    page.click('[data-step="internet"] [data-next]')
    check("mac: group address rejected", "second character" in page.locator('[data-mac] .error').inner_text(), page.locator('[data-mac] .error').inner_text())
    page.fill("#wan-mac", "02:00:5e:00:53:10")
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "internet-1280-light.png"), full_page=True)
    page.click('[data-step="internet"] [data-next]')
    page.wait_for_function("location.hash === '#wifi'")
    fill_wifi(page)
    page.click('[data-step="admin"] [data-next]')
    wait_review(page)
    review = page.locator("#review").inner_text()
    check("review: time zone row", "Jersey, London (UTC+0)" in review, review)
    check("review: MAC row", "02:00:5E:00:53:10" in review, review)
    check("review: firmware updates off", "Off, to keep this English console" in review, review)
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "review-1280-light.png"), full_page=True)
    page.click('[data-step="review"] .btn-primary')
    wait_done(page)
    order = [api for api in router.apis() if api not in ("xqsystem/init_info", "misystem/router_info", "xqsystem/login", "xqnetwork/check_wan_type", "misystem/devicelist")]
    check("apply: calls in order", order == ["misystem/vas_switch", "xqnetwork/set_wan_new", "misystem/set_router_normal", "misystem/set_sys_time", "xqnetwork/mac_clone"], order)
    check("apply: nothing the router forbids before setup", router.forbidden == ["misystem/devicelist"], router.forbidden)
    again = router.call("xqsystem/login", last=True)[3]
    check("finish: signs in again without the init flag", "init" not in again and again.get("username") == "admin" and again.get("nonce", "").startswith("0_" + FACTORY_MAC + "_"), again)
    check("finish: sign-in proof uses the new password", verify_secret(page, {**again, "oldPwd": again["password"]}, plain="correct horse")["proof"])
    check("finish: time zone and MAC sent with the new session", router.call("misystem/set_sys_time")[2] == "tok-2" and router.call("xqnetwork/mac_clone")[2] == "tok-2")
    check("finish: console session kept", page.evaluate("sessionStorage.getItem('rd08-token')") == "tok-2")
    zone = router.call("misystem/set_sys_time")[3]
    check("apply: time zone from ZONES", zone.get("timezone") == page.evaluate("index => ZONES.find(([i]) => i === index)?.[1]", zone.get("index")) and "London" in page.evaluate("index => ZONES.find(([i]) => i === index)[2]", zone.get("index")), zone)
    check("apply: auto upgrade off", router.call("misystem/vas_switch")[3] == {"info": "auto_upgrade=0"}, router.call("misystem/vas_switch"))
    check("apply: DHCP wan", router.call("xqnetwork/set_wan_new")[3] == {"wanType": "dhcp", "autoset": "1"}, router.call("xqnetwork/set_wan_new"))
    check("apply: mac clone", router.call("xqnetwork/mac_clone")[3] == {"mac": "02:00:5E:00:53:10"}, router.call("xqnetwork/mac_clone"))
    normal = router.call("misystem/set_router_normal")[3]
    check("apply: wifi fields", normal.get("ssid") == "Home Base" and normal.get("password") == "correct horse" and normal.get("bsd") == "1" and normal.get("encryption") == "mixed-psk" and normal.get("update") == "0" and "ssid5g" not in normal and normal.get("name") == "Factory name", normal)
    sealed = verify_secret(page, normal, new="correct horse")
    check("apply: old password proof and sealed new password", all(sealed.values()), sealed)
    check("done: title", page.locator("#done-title").inner_text() == "Your router is ready", page.locator("#done-title").inner_text())
    check("done: console link", page.locator("#done-foot a").get_attribute("href") == "/static/rd08-design/index.html#overview", page.locator("#done-foot a").get_attribute("href"))
    check("done: lead names the network", "“Home Base”" in page.locator("#done-lead").inner_text(), page.locator("#done-lead").inner_text())
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "done-1280-light.png"), full_page=True)
    check("no script errors", not errors, errors)
    page.context.close()

    router = Router(wan_type=1, gate=False)
    page, errors = open_page(browser, router, "dark", 320)
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "welcome-320-dark.png"), full_page=True)
    page.click("#diagnostics")
    start(page)
    check("privacy follows the toggle", router.call("xqsystem/login")[3].get("privacy") == "1")
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_function("document.querySelector('#detect').textContent.includes('PPPoE')", timeout=5000)
    check("pppoe detected and picked", page.locator('#wan-type [aria-pressed="true"]').inner_text() == "PPPoE" and page.locator("#pppoe-user").is_visible())
    page.click('#mac-source [data-value="custom"]')
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "internet-320-dark.png"), full_page=True)
    page.click('#mac-source [data-value="device"]')
    check("mac: device option shows this device's address", "00:00:5E:00:53:77" in page.locator("#mac-hint").inner_text(), page.locator("#mac-hint").inner_text())
    page.fill("#pppoe-user", "user@isp")
    page.fill("#pppoe-pass", "isp-pass")
    page.click('[data-step="internet"] [data-next]')
    fill_wifi(page)
    page.click("#same-pass")
    page.fill("#admin-pass", "admin pass 1")
    page.fill("#admin-again", "admin pass 1")
    page.click('[data-step="admin"] [data-next]')
    wait_review(page)
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "review-320-dark.png"), full_page=True)
    page.click('[data-step="review"] .btn-primary')
    wait_done(page)
    check("pppoe wan params", router.call("xqnetwork/set_wan_new")[3] == {"wanType": "pppoe", "pppoeName": "user@isp", "pppoePwd": "isp-pass"}, router.call("xqnetwork/set_wan_new"))
    check("device mac cloned after setup", router.call("xqnetwork/mac_clone")[3] == {"mac": "00:00:5E:00:53:77"}, router.call("xqnetwork/mac_clone"))
    normal = router.call("misystem/set_router_normal")[3]
    check("separate admin password sealed", all(verify_secret(page, normal, new="admin pass 1").values()))
    again = router.call("xqsystem/login", last=True)[3]
    check("separate admin password signs in after setup", verify_secret(page, {**again, "oldPwd": again["password"]}, plain="admin pass 1")["proof"])
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "done-320-dark.png"), full_page=True)
    check("no script errors (pppoe)", not errors, errors)
    page.context.close()

    router = Router()
    page, errors = open_page(browser, router)
    start(page)
    page.check('input[name="mode"][value="ap"]', force=True)
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_function("document.querySelector('[data-mode=\"ap\"]').textContent.includes('Cable found')", timeout=5000)
    page.click('[data-step="internet"] [data-next]')
    page.click("#merge")
    page.fill("#ssid5", "Home Base 5")
    fill_wifi(page)
    page.click('[data-step="admin"] [data-next]')
    page.click('[data-step="review"] .btn-primary')
    wait_done(page)
    lanap = router.call("misystem/set_router_lanap_init")
    check("ap: lanap init with initialize", lanap and lanap[3].get("initialize") == "1" and lanap[3].get("bsd") == "0" and lanap[3].get("ssid5g") == "Home Base 5" and lanap[3].get("password5g") == "correct horse", lanap)
    check("ap: no wan or mac calls", router.call("xqnetwork/set_wan_new") is None and router.call("xqnetwork/mac_clone") is None)
    check("ap: done names the address", "192.168.0.57" in page.locator("#done-lead").inner_text())
    check("ap: time zone left for Settings, nothing forbidden", router.call("misystem/set_sys_time") is None and not router.forbidden and "set the time zone to" in page.locator("#done-lead").inner_text(), (router.forbidden, page.locator("#done-lead").inner_text()))
    check("no script errors (ap)", not errors, errors)
    page.context.close()

    router = Router()
    page, errors = open_page(browser, router)
    start(page)
    page.check('input[name="mode"][value="repeater"]', force=True)
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_selector('input[name="network"]', state="attached", timeout=5000)
    page.fill("#uplink-pass", "upstairs-pass")
    page.click('[data-step="internet"] [data-next]')
    fill_wifi(page, "Relay")
    page.click('[data-step="admin"] [data-next]')
    wait_review(page)
    check("repeater: review says it extends the network", "Extends Upstairs" in page.locator("#review").inner_text())
    page.click('[data-step="review"] .btn-primary')
    wait_done(page)
    relay = router.call("misystem/set_router_wifiap_init")[3]
    check("repeater: uplink fields from the scan", relay.get("ssid") == "Upstairs" and relay.get("password") == "upstairs-pass" and relay.get("encryption") == "WPA2PSK" and relay.get("enctype") == "AES" and relay.get("channel") == "36" and relay.get("band") == "5g", relay)
    check("repeater: own wifi fields", relay.get("nssid") == "Relay" and relay.get("nssid5G") == "Relay" and relay.get("npassword") == "correct horse" and relay.get("nencryption") == "psk2" and relay.get("initialize") == "1", relay)
    check("repeater: sealed admin password", all(verify_secret(page, relay, new="correct horse").values()))
    check("repeater: nothing forbidden, time zone left for Settings", not router.forbidden and router.call("misystem/set_sys_time") is None and "Settings, System" in page.locator("#done-lead").inner_text(), router.forbidden)
    check("no script errors (repeater)", not errors, errors)
    page.context.close()

    router = Router(drop="misystem/set_router_normal", outage=3)
    page, errors = open_page(browser, router)
    start(page)
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_function("document.querySelector('#detect').textContent.includes('DHCP')", timeout=5000)
    page.click('[data-step="internet"] [data-next]')
    fill_wifi(page)
    page.click('[data-step="admin"] [data-next]')
    page.click('[data-step="review"] .btn-primary')
    page.wait_for_function("document.querySelector('#tasks').textContent.includes('Waiting until this device reaches the router again')", timeout=10000)
    check("dropped answer: keeps the page waiting", page.locator("#done-title").inner_text() == "Finishing setup" and "keep this page open" in page.locator("#done-lead").inner_text(), page.locator("#done-title").inner_text())
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "waiting-1280-light.png"), full_page=True)
    wait_done(page, 20000)
    check("dropped answer: finishes once the router is back", page.locator("#done-title").inner_text() == "Your router is ready" and router.call("misystem/set_sys_time") is not None, page.locator("#done-title").inner_text())
    check("no script errors (dropped answer)", not errors, errors)
    page.context.close()

    router = Router(fail="misystem/set_sys_time")
    page, errors = open_page(browser, router)
    start(page)
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_function("document.querySelector('#detect').textContent.includes('DHCP')", timeout=5000)
    page.click('[data-step="internet"] [data-next]')
    fill_wifi(page)
    page.click('[data-step="admin"] [data-next]')
    page.click('[data-step="review"] .btn-primary')
    wait_done(page)
    check("time zone refused after setup: almost ready", page.locator("#done-title").inner_text() == "Almost ready" and "Something went wrong" in page.locator("#tasks").inner_text(), page.locator("#done-title").inner_text())
    check("time zone refused after setup: sign-in link, no way back to review", page.locator("#done-foot a").get_attribute("href") == "http://192.168.31.1/", page.locator("#done-foot a").get_attribute("href"))
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "almost-1280-light.png"), full_page=True)
    page.context.close()

    router = Router(fail="xqnetwork/set_wan_new")
    page, errors = open_page(browser, router)
    start(page)
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_function("document.querySelector('#detect').textContent.includes('DHCP')", timeout=5000)
    page.click('[data-step="internet"] [data-next]')
    fill_wifi(page)
    page.click('[data-step="admin"] [data-next]')
    page.click('[data-step="review"] .btn-primary')
    page.wait_for_function("document.querySelector('#step-count').textContent === 'Not applied'", timeout=10000)
    check("failure: setup stopped with the router message", "Something went wrong" in page.locator("#tasks").inner_text() and page.locator("#done-title").inner_text() == "Setup stopped")
    check("failure: no password change sent", router.call("misystem/set_router_normal") is None)
    page.click("#done-foot a")
    wait_review(page)
    router.fail = None
    page.click('[data-step="review"] .btn-primary')
    wait_done(page)
    check("failure: retry applies", page.locator("#done-title").inner_text() == "Your router is ready")
    page.context.close()

    router = Router(wan_type=99)
    page, errors = open_page(browser, router)
    start(page)
    page.click('[data-step="mode"] [data-next]')
    page.wait_for_function("document.querySelector('#detect').textContent.includes('No cable')", timeout=5000)
    router.wan_type = 2
    page.click("#detect [data-retry]")
    page.wait_for_function("document.querySelector('#detect').textContent.includes('DHCP')", timeout=5000)
    check("no cable then check again finds DHCP", True)
    page.context.close()

    router = Router(login_code=401)
    page, errors = open_page(browser, router)
    page.click("#start")
    page.wait_for_function("document.querySelector('[data-step=\"welcome\"] [data-problem]').textContent.length > 0", timeout=5000)
    problem = page.locator('[data-step="welcome"] [data-problem]')
    check("sign-in failure explained with the stock fallback", "would not start setup" in problem.inner_text() and problem.locator('a[href="/xiaomi-setup.html"]').count() == 1, problem.inner_text())
    check("sign-in failure stays on welcome", page.evaluate("location.hash") in ("", "#welcome"))
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "welcome-error-1280-light.png"), full_page=True)
    page.context.close()

    router = Router(inited=1)
    page, errors = open_page(browser, router)
    page.wait_for_timeout(300)
    check("initialized router without a session goes to sign-in", page.url.endswith("/cgi-bin/luci/web"), page.url)
    page.context.close()

    browser.close()

print(f"{sum(results)}/{len(results)} passed")
