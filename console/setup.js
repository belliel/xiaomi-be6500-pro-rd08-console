"use strict";

const steps = ["welcome", "mode", "internet", "wifi", "admin", "review", "done"];
const modes = {
  router: {name: "Main router", title: "Connect to the internet"},
  ap: {name: "Access point over cable", title: "Connect to your main router"},
  repeater: {name: "Wireless repeater", title: "Pick a network to extend"}
};
const onRouter = location.protocol === "http:" && !new URLSearchParams(location.search).has("demo");
let live = onRouter && Boolean(remembered(TOKEN));
let fresh = false;
const sends = () => live || fresh;
const mode = () => $('input[name="mode"]:checked').value;
const flow = () => live ? ["mode", "internet", ...(mode() === "repeater" ? ["wifi"] : []), "review"] : steps.slice(1, 6);
const ssid = () => $("#ssid").value;
const merged = () => isOn($("#merge"));
const fastSsid = () => merged() ? ssid() : $("#ssid5").value;
const secret = () => isOn($("#same-pass")) ? "Wi-Fi password" : "admin password";
const adminPassword = () => isOn($("#same-pass")) ? $("#wifi-pass").value : $("#admin-pass").value;
const quoted = joiner => merged() ? "“" + ssid() + "”" : "“" + ssid() + "” " + joiner + " “" + $("#ssid5").value + "”";
const complete = name => $$("input.input", $('[data-step="' + name + '"]')).filter(input => !input.closest("[hidden]:not(.step)")).map(validate).every(Boolean);
const pickedNet = () => uplinks[$('input[name="network"]:checked')?.value];
const netName = () => sends() ? pickedNet().network : $('input[name="network"]:checked').value;
const pickedZone = () => ZONES.find(([index]) => index === $("#time-zone").value);
let detecting = null;
let scanning = null;
let applying = null;
let signing = null;
let applied = false;
let workMode = "";
let ownRadio = null;
let uplinks = [];
let ownMac = onRouter ? "" : "00:00:5E:00:53:2A";
const factory = {mac: "", name: "", algorithm: "SHA1"};

bindFields();
const preset = new URLSearchParams(location.search).get("demo")?.split("-")[0];
if (modes[preset]) $('input[name="mode"][value="' + preset + '"]').checked = true;
segmented($("#wan-type"), ({value}) => showWan(value));
segmented($("#mac-source"), ({value}) => showMac(value));
splitNames($("#merge"), $("#ssid"), $("#ssid5"));
$("#same-pass").addEventListener("change", event => { $("#admin-fields").hidden = isOn(event.currentTarget); });
function stepProblem(name) {
  if (live && name === "mode" && mode() === workMode && workMode !== "repeater") return "This router already works this way. Pick another mode.";
  if (sends() && name === "internet" && mode() === "repeater" && !pickedNet()) return "Pick the network to extend.";
  return "";
}
for (const button of $$("[data-next]")) {
  button.addEventListener("click", () => {
    const section = button.closest(".step");
    const name = section.dataset.step;
    const problem = stepProblem(name);
    const slot = $("[data-problem]", section);
    if (slot) slot.textContent = problem;
    if (!problem && validForm(section)) location.hash = flow()[flow().indexOf(name) + 1];
  });
}

function guessZone() {
  const city = (Intl.DateTimeFormat().resolvedOptions().timeZone || "").split("/").pop().replaceAll("_", " ");
  const year = new Date().getFullYear();
  const minutes = Math.min(...[0, 6].map(month => -new Date(year, month, 1).getTimezoneOffset()));
  const size = Math.abs(minutes);
  const offset = "(UTC" + (minutes < 0 ? "−" : "+") + Math.floor(size / 60) + (size % 60 ? ":" + pad(size % 60) : "") + ")";
  const places = label => label.slice(0, label.lastIndexOf(" (")).split(", ");
  return ZONES.find(([, , label]) => places(label).includes(city)) || ZONES.find(([, , label]) => label.endsWith(offset)) || ZONES.find(([, , label]) => label.startsWith("Coordinated Universal Time"));
}
$("#time-zone").innerHTML = ZONES.map(([index, , label]) => '<option value="' + index + '">' + escapeHtml(label) + '</option>').join("");
$("#time-zone").value = guessZone()[0];

function showWan(value) {
  for (const box of $$("[data-wan]")) box.hidden = box.dataset.wan !== value;
  $("#wan-hint").textContent = wanHints[value];
}
showWan("dhcp");

const macHints = {
  builtin: () => "The router uses its own address. Keep it unless your provider lets only a registered device online.",
  device: () => "Copies " + ownMac + " from this device. Works best from a computer on a cable, since phones and laptops use private addresses on Wi-Fi.",
  custom: () => "Enter the address your provider registered, usually the one of your old router."
};
function showMac(value) {
  $("[data-mac]").hidden = value !== "custom";
  $("#mac-hint").textContent = macHints[value]();
}
showMac("builtin");
const chosenMac = () => ({builtin: "", device: ownMac, custom: $("#wan-mac").value.toUpperCase()})[pressed($("#mac-source"))];
const macSummary = () => ({builtin: "Built-in", device: "This device, " + ownMac, custom: chosenMac()})[pressed($("#mac-source"))];

function showMode() {
  for (const box of $$("[data-mode]")) box.hidden = box.dataset.mode !== mode();
  $("#internet-title").textContent = modes[mode()].title;
}

const problemBox = message => '<div class="callout" role="status">' + icon("alert") + '<p>' + message + '</p></div>';
const retry = label => ' <button type="button" class="undo" data-retry>' + label + '</button>';
async function checkCable() {
  const box = $('[data-mode="ap"] .panel-box');
  box.innerHTML = '<p class="detect" role="status"><span class="spinner"></span>Checking the internet port</p>';
  try {
    const {link} = await routerCall("xqnetwork/wan_link");
    box.innerHTML = link == 1 ? '<p class="detect" role="status">' + icon("check") + "Cable found in the internet port.</p>" : problemBox("No cable in the internet port. Connect it to a LAN port on your main router.");
  } catch (error) {
    box.innerHTML = problemBox(escapeHtml(error.message));
  }
}
async function findWan() {
  const status = $("#detect");
  status.innerHTML = '<span class="spinner"></span>Looking for the internet cable';
  try {
    const [{wanType}, {mac = ""}] = await Promise.all([routerCall("xqnetwork/check_wan_type"), routerCall("misystem/devicelist").catch(() => ({}))]);
    ownMac = mac.toUpperCase();
    $('[data-value="device"]', $("#mac-source")).disabled = !ownMac;
    const found = {1: "pppoe", 2: "dhcp"}[wanType];
    if (found) $('[data-value="' + found + '"]', $("#wan-type")).click();
    if (wanType == 99) detecting = null;
    status.innerHTML = wanType == 99 ? icon("alert") + "No cable in the internet port. Plug in the cable from your modem." + retry("Check again")
      : found === "dhcp" ? icon("check") + "Found an automatic (DHCP) connection."
      : found === "pppoe" ? icon("check") + "Your provider uses PPPoE. Enter the user name and password it gave you."
      : icon("alert") + "Could not tell the connection type. Pick the one your provider uses.";
  } catch (error) {
    detecting = null;
    status.innerHTML = icon("alert") + escapeHtml(error.message) + retry("Try again");
  }
}
$("#detect").addEventListener("click", event => { if (event.target.closest("[data-retry]")) detecting ||= findWan(); });
async function scanUplinks() {
  const list = $("#networks");
  const legend = '<legend class="sr-only">Network to extend</legend>';
  list.innerHTML = legend + '<p class="detect" role="status"><span class="spinner"></span>Looking for Wi-Fi networks</p>';
  try {
    uplinks = await nearbyWifi();
  } catch (error) {
    uplinks = [];
    scanning = null;
    list.innerHTML = legend + problemBox(escapeHtml(error.message) + retry("Try again"));
    return;
  }
  if (!uplinks.length) scanning = null;
  list.innerHTML = legend + (uplinks.length ? uplinks.map((net, i) =>
    '<label class="choice"><input type="radio" name="network" value="' + i + '"' + (i ? "" : " checked") + '><span class="device-icon">' + icon("wifi") + '</span><span><strong>' + escapeHtml(net.network) + '</strong><small>' +
    net.band + (net.signal < -70 ? ", weak signal" : "") + (net.open ? ", no password" : "") + '</small></span></label>').join("")
    : problemBox("No Wi-Fi networks found nearby." + retry("Search again")));
  $("#uplink-pass").closest(".field").hidden = Boolean(pickedNet()?.open);
}
function detect() {
  if (sends()) {
    if (mode() === "ap") checkCable();
    if (mode() === "repeater") scanning ||= scanUplinks();
    if (fresh && mode() === "router") detecting ||= findWan();
    return;
  }
  if (mode() === "router") detecting ||= (async () => {
    $("#detect").innerHTML = '<span class="spinner"></span>Looking for the internet cable';
    await wait(1400);
    $("#detect").innerHTML = icon("check") + "Found an automatic (DHCP) connection on port 1.";
  })();
}

function internetSummary() {
  if (mode() === "ap") return sends() ? "Cable to the main router" : "Main router, port 1";
  if (mode() === "repeater") return "Extends " + netName();
  if (live) return "Settings from before";
  const wan = pressed($("#wan-type"));
  if (wan === "pppoe") return "PPPoE as " + $("#pppoe-user").value;
  if (wan === "static") return "Static IP " + $("#static-ip").value;
  return "Automatic (DHCP)";
}

function fillReview() {
  const rows = [
    ["Time zone", pickedZone()[2], "welcome"],
    ["Mode", modes[mode()].name, "mode"],
    ["Internet", internetSummary(), "internet"],
    ...(mode() === "router" && !live ? [["MAC address", macSummary(), "internet"]] : []),
    ["Wi-Fi name", merged() ? ssid() : ssid() + " and " + $("#ssid5").value, "wifi"],
    ["Wi-Fi password", plural($("#wifi-pass").value.length, "character"), "wifi"],
    ["Admin password", isOn($("#same-pass")) ? "Same as Wi-Fi" : "Separate password", "admin"],
    ["Firmware updates", "Off, to keep this English console", ""],
    ["Diagnostics", isOn($("#diagnostics")) ? "Shared with Xiaomi" : "Off", "welcome"]
  ].filter(([, , step]) => !live || flow().includes(step));
  $("#review").innerHTML = rows.map(([label, value, step]) =>
    '<div><dt>' + label + '</dt><dd>' + escapeHtml(value) + (step ? '<a href="#' + step + '">Edit<span class="sr-only"> ' + label.toLowerCase() + '</span></a>' : "") + '</dd></div>'
  ).join("");
  const drop = " Devices on it drop off for about a minute.";
  $("#review-note").textContent = !live ? (fresh && mode() === "repeater" ? "This router joins “" + netName() + "” and restarts Wi-Fi, so this device disconnects." : "Applying restarts Wi-Fi and this device disconnects.") + " Reconnect it to " + quoted("or") + " with the new password."
    : mode() === "repeater" ? "This router joins “" + pickedNet().network + "” and restarts its network." + drop + " Reconnect them to " + quoted("or") + " if they do not rejoin on their own."
    : mode() === "ap" ? "Your main router takes over addresses, so this router gets a new address from it." + drop
    : "This router brings back the settings it used as a main router, its own address included." + drop;
}

function listTasks(tasks) {
  $("#tasks").innerHTML = tasks.map(task => '<li><span></span><span>' + escapeHtml(task) + '</span></li>').join("");
  return (i, state, note) => {
    const item = $$("#tasks li")[i];
    item.dataset.state = state;
    item.firstElementChild.innerHTML = state === "active" ? '<span class="spinner"></span>' : icon(state === "bad" ? "alert" : "check");
    if (note) item.lastElementChild.insertAdjacentHTML("beforeend", "<small>" + escapeHtml(note) + "</small>");
  };
}
const applyingText = [$("#done-title").textContent, $("#done-lead").textContent];
function headline(title, lead, href, label) {
  $("#done-title").textContent = title;
  $("#done-lead").textContent = lead;
  $("#done-foot").hidden = !href;
  if (!href) return;
  Object.assign($("#done-foot a"), {href, textContent: label});
  $("#done-title").focus();
}
function finish(...text) {
  applied = true;
  $("#step-count").textContent = "Done";
  headline(...text);
}

const publicCall = (path, params) => fetch("/cgi-bin/luci/api/" + path, {method: params ? "POST" : "GET", body: params && new URLSearchParams(params), cache: "no-store", signal: AbortSignal.timeout(10000)})
  .then(response => response.json()).catch(() => { throw new Error(UNREACHABLE); });
const nonceFor = mac => [0, mac, Math.floor(Date.now() / 1000), Math.floor(Math.random() * 10000)].join("_");
function unlock() {
  const nonce = nonceFor(factory.mac);
  return {nonce, oldPwd: passwordProof(factory.algorithm, nonce, "admin")};
}
const lock = () => ({...unlock(), newPwd: sealed("SHA1", "admin", adminPassword()), newPwd256: sealed("SHA256", "admin", adminPassword()), routerPwd: adminPassword()});
async function signInFresh() {
  const [info] = await Promise.all([publicCall("misystem/router_info"), loadCipher()]);
  factory.mac = info.mac || "";
  factory.name = info.name || "";
  const {nonce, oldPwd} = unlock();
  const answer = await publicCall("xqsystem/login", {username: "admin", logtype: 2, nonce, password: oldPwd, init: 1, privacy: isOn($("#diagnostics")) ? 1 : 0});
  if (answer.code != 0 || !answer.token) throw new Error("The router would not start setup (code " + answer.code + "). Restart it and try again.");
  sessionStorage.setItem(TOKEN, answer.token);
}

function wanParams() {
  const wan = pressed($("#wan-type"));
  if (wan === "pppoe") return {wanType: "pppoe", pppoeName: $("#pppoe-user").value, pppoePwd: $("#pppoe-pass").value};
  if (wan === "static") return {wanType: "static", staticIp: $("#static-ip").value, staticMask: $("#static-mask").value, staticGateway: $("#static-gateway").value, dns1: $("#static-dns").value};
  return {wanType: "dhcp", autoset: 1};
}
function turnOnWifi() {
  const password = $("#wifi-pass").value;
  if (mode() === "repeater") return routerCall("misystem/set_router_wifiap_init", relayParams(pickedNet(), $("#uplink-pass").value, {name: ssid(), nssid: ssid(), nssid5G: fastSsid(), nencryption: "psk2", npassword: password, initialize: 1, locale: "Home", ...lock()}), true);
  const wifi = {name: factory.name || ssid(), locale: "Home", ssid: ssid(), password, encryption: "mixed-psk", txpwr: 1, bw160: 1, bsd: merged() ? 1 : 0, update: 0, ...(merged() ? {} : {ssid5g: fastSsid(), password5g: password}), ...lock()};
  return mode() === "ap" ? routerCall("misystem/set_router_lanap_init", {...wifi, initialize: 1}, true) : routerCall("misystem/set_router_normal", wifi, true);
}
function setupPlan() {
  return [
    ["Turning off automatic firmware updates", () => routerCall("misystem/vas_switch", {info: "auto_upgrade=0"}, true)],
    ...(mode() === "router" ? [["Saving the internet connection", () => routerCall("xqnetwork/set_wan_new", wanParams(), true)]] : []),
    [(mode() === "repeater" ? "Joining “" + netName() + "”, turning on Wi-Fi " : "Turning on Wi-Fi ") + quoted("and") + " and protecting the settings with the " + secret(), turnOnWifi]
  ];
}

async function settle(run) {
  const until = Date.now() + 120000;
  for (;;) {
    try {
      return await run();
    } catch (error) {
      if (error.message !== UNREACHABLE || Date.now() > until) throw error;
      await wait(2000);
    }
  }
}
async function signInAfterSetup(waiting) {
  const until = Date.now() + 600000;
  for (;;) {
    const info = await publicCall("xqsystem/init_info").catch(() => ({}));
    if (info.inited == 1) {
      try {
        const {mac} = await publicCall("misystem/router_info");
        const nonce = nonceFor(mac || factory.mac);
        const answer = await publicCall("xqsystem/login", {username: "admin", logtype: 2, nonce, password: passwordProof(info.newEncryptMode == 1 ? "SHA256" : "SHA1", nonce, adminPassword())});
        if (answer.code != 0 || !answer.token) throw new Error("The router did not take the new " + secret() + " (code " + answer.code + ").");
        return sessionStorage.setItem(TOKEN, answer.token);
      } catch (error) {
        if (error.message !== UNREACHABLE) throw error;
      }
    }
    if (Date.now() > until) throw new Error("The router did not answer for 10 minutes.");
    waiting();
    await wait(2000);
  }
}
function finishPlan() {
  if (mode() !== "router") return [];
  const [index, timezone, place] = pickedZone();
  const mac = chosenMac();
  return [
    ["Signing in with the " + secret(), signInAfterSetup],
    ["Setting the clock to " + place, () => settle(() => routerCall("misystem/set_sys_time", {timezone, index}, true))],
    ...(mac ? [["Using the MAC address " + mac, () => settle(() => routerCall("xqnetwork/mac_clone", {mac}))]] : [])
  ];
}
const zoneLater = () => " Then set the time zone to " + pickedZone()[2] + " under Settings, System: the router takes it only once setup is done.";

async function apply() {
  const plan = [...setupPlan(), ...finishPlan()];
  const mark = listTasks(plan.map(([task]) => task));
  for (const i of plan.keys()) {
    mark(i, "active");
    await wait(700);
    mark(i, "done");
  }
  finish("Your router is ready", "Reconnect this device to " + quoted("or") + ", then sign in with the " + secret() + "." + (mode() === "router" ? "" : zoneLater()), "login.html" + (mode() === "router" ? "" : "?demo=" + mode()), "Sign in");
}

async function applyFresh() {
  const plan = setupPlan();
  const after = finishPlan();
  const mark = listTasks([...plan, ...after].map(([task]) => task));
  headline(...applyingText);
  let at = 0;
  let answer = {};
  try {
    await loadCipher();
    for (const [, run] of plan) {
      mark(at, "active");
      answer = await run();
      mark(at++, "done");
    }
  } catch (error) {
    if (at !== plan.length - 1 || error.message !== UNREACHABLE) {
      mark(at, "bad", error.message);
      applying = null;
      $("#step-count").textContent = "Not applied";
      return headline("Setup stopped", "Fix the problem below, then apply again.", "#review", "Back to review");
    }
    mark(at++, "done", "Sent. Wi-Fi restarted before the router could answer.");
  }
  const address = answer.ip || "miwifi.com";
  const join = " with the new password";
  if (!after.length) {
    const title = mode() === "repeater" ? "Joined “" + netName() + "”" : "Your access point is ready";
    const where = answer.ip ? "sign in at " + address : "find this router in your main router's device list and sign in";
    return finish(title, "Wi-Fi restarts, which takes about a minute. Join " + quoted("or") + join + ", then " + where + " with the " + secret() + "." + zoneLater() + " If the address changes later, find this router in your main router's device list.", "http://" + address + "/", answer.ip ? "Sign in at " + address : "Open miwifi.com");
  }
  headline("Finishing setup", "Wi-Fi restarts, which takes about a minute. If this device is on Wi-Fi, join " + quoted("or") + join + " and keep this page open: setup finishes once you are back.");
  let waited = false;
  const waiting = () => waited || (waited = true, mark(at, "active", "Waiting until this device reaches the router again."));
  try {
    for (const [, run] of after) {
      mark(at, "active");
      await run(waiting);
      mark(at++, "done");
    }
  } catch (error) {
    mark(at, "bad", error.message);
    return finish("Almost ready", "Wi-Fi, the internet connection and the admin password are set. Sign in with the " + secret() + " and finish the marked steps in Settings.", "http://" + address + "/", "Sign in at " + address);
  }
  finish("Your router is ready", "Everything is set and this page is signed in. Other devices join " + quoted("or") + join + ".", "/static/rd08-design/index.html#overview", "Open the console");
}

const restarting = "Started. Devices on this router drop off for about a minute.";
async function applyLive() {
  const target = mode();
  const net = pickedNet();
  const mark = listTasks({
    repeater: ["Joining “" + net?.network + "”", "Getting an address from the main router", "Restarting network services"],
    ap: ["Checking the cable to the main router", "Getting an address from the main router", "Restarting network services"],
    router: ["Switching to main router mode", "Restarting network services"]
  }[target]);
  headline(...applyingText);
  let at = 0;
  const next = note => {
    mark(at, "done", note);
    mark(++at, "active");
  };
  mark(0, "active");
  try {
    let answer;
    if (target === "repeater") {
      const wifi = wifiParams(ssid(), merged() ? "" : $("#ssid5").value, $("#wifi-pass").value, ownRadio);
      answer = await routerCall("xqnetwork/set_wifi_ap", relayParams(net, $("#uplink-pass").value, wifi), true)
        .catch(error => { throw routerRefused(error, "“" + net.network + "” did not let this router join. Check the password and that the network is in range."); });
      next();
      next("This router got " + answer.ip + ".");
    } else if (target === "ap") {
      const {link} = await routerCall("xqnetwork/wan_link");
      if (link != 1) throw new Error("No cable in the internet port. Connect it to a LAN port on your main router, then apply again.");
      next();
      answer = await routerCall("xqnetwork/set_lan_ap", {ssid: "", password: ""}, true)
        .catch(error => { throw routerRefused(error, "Your main router gave this router no address. Check the cable, and that the main router hands out addresses (DHCP)."); });
      next("This router got " + answer.ip + ".");
    } else {
      answer = await routerCall(workMode === "ap" ? "xqnetwork/disable_lan_ap" : "xqnetwork/disable_ap");
      next();
    }
    mark(at, "done", restarting);
    const address = answer.ip || answer.lanip || "miwifi.com";
    const back = address === location.hostname;
    const reach = back ? "go back to the console." : "sign in at " + address + ".";
    const [href, label] = back ? ["index.html#settings/internet", "Back to the console"] : ["http://" + address + "/", "Sign in at " + address];
    if (target === "repeater") finish("Joined “" + net.network + "”", "Reconnect this device to " + quoted("or") + " if it drops off, then " + reach, href, label);
    else if (target === "ap") finish("Switched to access point", "Reconnect this device to “" + ownRadio.ssid + "”, then " + reach + " If the address changes later, find this router in your main router's device list.", href, label);
    else finish("Switched to main router", "Plug the cable from your modem into the internet port. Reconnect this device to “" + (answer.ssid || ownRadio.ssid) + "”, then " + reach, href, label);
  } catch (error) {
    mark(at, "bad", error.message);
    applying = null;
    $("#step-count").textContent = "Not applied";
    headline("Could not switch modes", "Fix the problem below, then apply again.", "#review", "Back to review");
  }
}

function show() {
  showMode();
  const step = steps.includes(location.hash.slice(1)) ? location.hash.slice(1) : "welcome";
  if (fresh && !remembered(TOKEN) && step !== "welcome") return location.replace("#welcome");
  const order = flow();
  const detour = applying ? step !== "done" && "done" : ["review", "done"].includes(step) && order.slice(0, -1).find(name => !complete(name) || stepProblem(name));
  if (detour) return location.replace("#" + detour);
  for (const section of $$(".step")) section.hidden = section.dataset.step !== step;
  const index = order.indexOf(step);
  const done = step === "done";
  $("#step-count").textContent = index >= 0 ? "Step " + (index + 1) + " of " + order.length : done ? (applied ? "Done" : "Finishing") : "Welcome";
  $("#progress").style.width = (done ? 100 : (index + 1) / order.length * 100) + "%";
  $("#stepper").hidden = step === "welcome";
  $$("#stepper li").forEach((item, i) => {
    const at = order.indexOf(steps[i + 1]);
    item.hidden = at < 0;
    item.toggleAttribute("data-done", done || at < index);
    if (at === index) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  if (index > 0) $('[data-step="' + step + '"] .step-foot a.btn-quiet').setAttribute("href", "#" + order[index - 1]);
  if (step === "internet") detect();
  if (step === "review") fillReview();
  if (done) applying ||= live ? applyLive() : fresh ? applyFresh() : apply();
  window.scrollTo(0, 0);
}

function useRouter() {
  $("#networks").innerHTML = "";
  $("#networks").addEventListener("change", () => {
    $("#uplink-pass").closest(".field").hidden = Boolean(pickedNet()?.open);
    $('[data-step="internet"] [data-problem]').textContent = "";
  });
  $("#networks").addEventListener("click", event => { if (event.target.closest("[data-retry]")) scanning ||= scanUplinks(); });
}

function startFresh(info) {
  fresh = true;
  live = false;
  factory.algorithm = info.newEncryptMode == 1 ? "SHA256" : "SHA1";
  try {
    sessionStorage.removeItem(TOKEN);
  } catch {}
  useRouter();
  const start = $("#start");
  const problem = $('[data-step="welcome"] [data-problem]');
  start.addEventListener("click", event => {
    event.preventDefault();
    problem.textContent = "";
    signing ||= busy(start, "Starting", signInFresh()).then(() => { location.hash = "mode"; }, error => {
      problem.innerHTML = escapeHtml(error.message) + ' If it keeps failing, use <a href="/xiaomi-setup.html">Xiaomi\'s original setup</a>, in Chinese, and untick automatic updates there to keep this console.';
    }).finally(() => { signing = null; });
  });
}

function startLive() {
  $("#zone-field").hidden = true;
  const share = $("#diagnostics").closest(".toggle");
  share.dataset.unwired = "";
  share.inert = true;
  $('[data-mode="router"] .lead').textContent = "This router brings back the internet connection it used as a main router. Plug the cable from your modem into its internet port.";
  $('[data-mode="router"] .panel-box').hidden = true;
  useRouter();
  $("#mode-choices").addEventListener("change", () => { $('[data-step="mode"] [data-problem]').textContent = ""; });
  const proceed = $('[data-step="mode"] [data-next]');
  proceed.disabled = true;
  Promise.all([routerCall("xqnetwork/get_netmode"), routerCall("xqnetwork/wifi_detail_all")]).then(([{netmode}, {bsd, info: [low, high]}]) => {
    workMode = {1: "repeater", 2: "ap"}[netmode] || "router";
    ownRadio = low;
    for (const input of $$('input[name="mode"]')) {
      const choice = input.closest(".choice");
      const note = $("small", choice);
      input.checked = input.value === workMode;
      if (input.value === workMode) note.textContent += " Works this way now.";
      else if (workMode !== "router" && input.value !== "router") {
        choice.dataset.unwired = "";
        choice.inert = true;
        note.textContent = "Switch to Main router first.";
      }
    }
    $("#ssid").value = low.ssid;
    $("#ssid5").value = high.ssid;
    $("#wifi-pass").value = low.password;
    if ((bsd == 1 || low.ssid === high.ssid) !== merged()) $("#merge").click();
    proceed.disabled = false;
    show();
  }, error => { $('[data-step="mode"] [data-problem]').textContent = error.message; });
}

window.addEventListener("beforeunload", event => {
  if (applying ? !applied : (location.hash.slice(1) || "welcome") !== "welcome") event.preventDefault();
});
window.addEventListener("hashchange", () => {
  show();
  $(".step:not([hidden]) h1").focus({preventScroll: true});
});
$(".demo").hidden = onRouter;
const stock = onRouter ? fetch("/cgi-bin/luci/api/xqsystem/init_info", {cache: "no-store", signal: AbortSignal.timeout(5000)}).then(response => response.json()).catch(() => ({})) : Promise.resolve({});
stock.then(info => {
  const firmware = onRouter ? info.romversion : "1.1.26";
  if (firmware) $("[data-firmware]").textContent = "MiWiFi " + firmware;
  if (info.inited == 0) startFresh(info);
  else if (live) startLive();
  else if (info.inited == 1) return location.replace("/cgi-bin/luci/web");
  $(".demo").hidden = sends();
  show();
});
