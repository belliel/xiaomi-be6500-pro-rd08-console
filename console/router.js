"use strict";

const SECURITY = {psk2: "wpa2", "psk2+ccmp": "mixed", ccmp: "wpa3", "mixed-psk": "wpa2"};
const ENCRYPTION = {wpa2: "psk2", mixed: "psk2+ccmp", wpa3: "ccmp"};
const POWER = {max: "high", mid: "standard", min: "low"};
const TXPWR = {high: "max", standard: "mid", low: "min"};
const BACKUP_KEYS = "mi_wifi_info,mi_network_info,mi_lan_info,mi_basic_info";
const REBOOT_PLAN = "重启计划";
const EVERY_DAY = "每天";
const WEEKDAYS = "周一至周五";
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const bit = flag => flag ? 1 : 0;
const toRouter = value => value === "auto" ? "0" : value;
const fromRouter = value => String(value) === "0" ? "auto" : String(value);
const dbmLabel = value => value.replace("-", "−") + " dBm";
const cardOf = element => element.closest(".card");
const statusOf = card => $(".card-head .status", card) || $(".status", card);
const changes = (state, before) => key => state[key] !== before[key];

const loaders = [];
function connect(elements, load) {
  const cards = elements.map(cardOf);
  for (const card of cards) card.dataset.wired = "";
  loaders.push({cards, load});
}
async function refresh(loader) {
  const statuses = loader.cards.map(statusOf).filter(Boolean);
  for (const card of loader.cards) card.inert = true;
  for (const status of statuses) say(status, "Loading from the router", "neutral");
  try {
    await loader.load();
    for (const status of statuses) say(status, "");
  } catch (error) {
    for (const status of statuses) {
      say(status, icon("alert") + escapeHtml(error.message) + ' <button type="button" class="undo">Try again</button>', "bad");
      $(".undo", status).addEventListener("click", () => refresh(loader), {once: true});
    }
  } finally {
    for (const card of loader.cards) card.inert = false;
  }
}
function unwired(element) {
  element.dataset.unwired = "";
  element.inert = true;
}
function unavailable(card) {
  unwired(card);
  const status = statusOf(card);
  if (status) say(status, "Not available on this firmware", "neutral");
}

const answers = () => fetch("/rd08/live", {cache: "no-store", signal: AbortSignal.timeout(2500)}).then(response => response.status === 401, () => false);
const stockAnswers = () => fetch("/cgi-bin/luci/api/xqsystem/init_info", {cache: "no-store", signal: AbortSignal.timeout(2500)}).then(response => response.ok, () => false);
async function settle(status, message, mustDrop, {probe = answers, minutes = 5} = {}) {
  say(status, message, "neutral");
  let dropped = !mustDrop;
  const started = Date.now();
  while (Date.now() - started < minutes * 60000) {
    await wait(3000);
    if (!(await probe())) dropped = true;
    else if (dropped) return;
  }
  throw new Error("The router has not answered for " + minutes + " minutes. Check that it is on, then reload this page.");
}
function offer(select, value, label) {
  if (value && !$$("option", select).some(option => option.value === value)) select.add(new Option(label, value));
}

const wifiForm = $("#wifi-form");
const radioForm = $("#radio-form");
const extraForm = $("#extra-form");
let radios = [];
let merged = false;

function fillRadio(radio, channel, width) {
  channel.innerHTML = radio.available_channels.map(({c}) => c
    ? '<option value="' + c + '">' + c + (c >= 52 && c <= 144 ? ", radar check" : "") + '</option>'
    : '<option value="auto">Automatic</option>').join("");
  width.innerHTML = '<option value="auto">Automatic</option>' + radio.channelInfo.bandList.map(mhz => '<option value="' + mhz + '">' + mhz + ' MHz</option>').join("");
}
function lockBands() {
  const band = mode() === "repeater" ? uplink.band : "";
  for (const [key, name] of [["band24", "2.4 GHz"], ["band5", "5 GHz"]]) {
    const toggle = $('[data-key="' + key + '"]', wifiForm);
    const note = $("small", toggle.closest(".toggle"));
    note.dataset.text ??= note.textContent;
    toggle.disabled = name === band;
    note.textContent = name === band ? "Carries the link to " + uplink.network + ", so it stays on." : note.dataset.text;
  }
}
async function survey() {
  let report;
  try {
    report = await (await liveFetch("/rd08/scan", 10000)).json();
  } catch {
    throw new Error(UNREACHABLE);
  }
  for (const {band, channels} of report.bands) {
    const key = band === "5 GHz" ? "ch5" : "ch24";
    airwaves[key].channels = channels;
    airwaves[key].stale = key === "ch5";
  }
  return report;
}
async function scanChannels() {
  await routerCall("xqnetwork/channel_scan_start", {}, true);
  await wait(6000);
  for (let tries = 0; tries < 15; tries++) {
    const report = await survey();
    if (!report.bands.some(band => band.scanning)) return;
    await wait(2000);
  }
  throw new Error("The scan has not finished after 40 seconds. Try again in a minute.");
}
async function loadWifi() {
  const [detail, mlo, twt, nfc] = await Promise.all(["xqnetwork/wifi_detail_all", "xqnetwork/get_hostap_mlo", "xqnetwork/get_twt", "xqnetwork/get_nfc_info"].map(path => routerCall(path)).concat(survey()));
  radios = detail.info;
  merged = detail.bsd == 1;
  const [low, high] = radios;
  airwaves.ch24.auto = Number(low.channelInfo.channel);
  airwaves.ch5.auto = Number(high.channelInfo.channel);
  fillRadio(low, $("#ch24"), $("#width24"));
  fillRadio(high, $("#ch5"), $("#width5"));
  wifiNow = {merge: merged, ssid: low.ssid, ssid5: high.ssid, password: low.password, security: SECURITY[low.encryption] || "wpa2", hidden: low.hidden == 1, band24: low.status == 1, band5: high.status == 1};
  rebase(wifiForm, wifiNow, true);
  $(".hint", $("#set-wifi-pass").closest(".field")).textContent = merged || high.password === low.password ? "8 to 63 characters." : "8 to 63 characters. The 5 GHz band has its own password now. A new password here goes to both bands.";
  bandsOn = {band24: wifiNow.band24, band5: wifiNow.band5};
  radioNow = {ch24: fromRouter(low.channel), width24: fromRouter(low.bandwidth), power24: POWER[low.txpwr] || "high", ch5: fromRouter(high.channel), width5: fromRouter(high.bandwidth), power5: POWER[high.txpwr] || "high"};
  rebase(radioForm, radioNow, true);
  lockChannels();
  const level = value => Number(value) < 0 ? String(value) : "off";
  offer($("#roam-reject"), level(high.weakthreshold), dbmLabel(String(high.weakthreshold)));
  offer($("#roam-kick"), level(high.kickthreshold), dbmLabel(String(high.kickthreshold)));
  $('[data-key="mlo"]', extraForm).closest(".toggle").hidden = mlo.mlo_support != 1;
  $('[data-key="nfc"]', extraForm).closest(".toggle").hidden = nfc.nfc_support != 1;
  extraNow = {mlo: mlo.mlo_enable == 1, twt: twt.status == 1, compat: low.ax != 1, roam: low.weakenable == 1 || high.weakenable == 1, reject: level(high.weakthreshold), kick: level(high.kickthreshold), nfc: nfc.nfc_enable == 1};
  rebase(extraForm, extraNow, true);
  lockBands();
  renderWireless();
  rescan();
}
function allWifi(changes) {
  const params = {bsd: bit(merged)};
  for (const n of [1, 2, 3]) {
    const radio = radios[n - 1] || {};
    const now = {on: radio.status, ssid: radio.ssid, pwd: radio.password, encryption: radio.encryption, channel: radio.channel, bandwidth: radio.bandwidth, hidden: radio.hidden, txpwr: radio.txpwr};
    for (const key in now) params[key + n] = now[key] ?? "";
  }
  Object.assign(params, changes);
  const channel = Number(params.channel2);
  params.isDFS = params.on2 == 1 && channel >= 52 && channel <= 144 ? 1 : 0;
  return params;
}
async function wifiRestarted(form, cac = 0) {
  const status = statusOf(cardOf(form));
  say(status, "Wi-Fi is restarting. Wireless devices reconnect in a minute or so.", "neutral");
  await wait(Math.max(cac, 10) * 1000);
  await settle(status, "Wi-Fi is restarting. Wireless devices reconnect in a minute or so.", false);
  await loadWifi();
}
async function restartWifi(form, changes) {
  const answer = await routerCall("xqnetwork/set_all_wifi", allWifi(changes), true);
  await wifiRestarted(form, Number(answer.cac_time) || 0);
}
async function saveWifi(state, before) {
  const changed = changes(state, before);
  const next = {bsd: bit(state.merge), on1: bit(state.band24), on2: bit(state.band5), ssid1: state.ssid, ssid2: state.merge ? state.ssid : state.ssid5};
  if (changed("password") || state.merge) next.pwd1 = next.pwd2 = state.password;
  if (changed("security")) next.encryption1 = next.encryption2 = ENCRYPTION[state.security];
  else if (state.merge) next.encryption2 = radios[0].encryption;
  if (changed("hidden") || state.merge) next.hidden1 = next.hidden2 = bit(state.hidden);
  await restartWifi(wifiForm, next);
  return wifiNow;
}
async function saveRadio(state, before) {
  const changed = changes(state, before);
  const [low, high] = radios;
  await restartWifi(radioForm, {
    channel1: $("#ch24").disabled ? low.channel : toRouter(state.ch24), bandwidth1: toRouter(state.width24), txpwr1: changed("power24") ? TXPWR[state.power24] : low.txpwr,
    channel2: $("#ch5").disabled ? high.channel : toRouter(state.ch5), bandwidth2: toRouter(state.width5), txpwr2: changed("power5") ? TXPWR[state.power5] : high.txpwr
  });
  return radioNow;
}
async function saveExtra(state, before) {
  const changed = changes(state, before);
  let restart = false;
  if (changed("nfc")) await routerCall("xqnetwork/set_nfc_status", {nfc_enable: bit(state.nfc)}, true);
  if (changed("twt")) await routerCall("xqnetwork/set_twt", {on: bit(state.twt)}, true);
  if (changed("compat")) {
    await routerCall("xqnetwork/set_wifi_ax", {ax: bit(!state.compat), isDFS: allWifi({}).isDFS}, true);
    restart = true;
  }
  if (changed("mlo") && !state.compat) {
    await routerCall("xqnetwork/set_hostap_mlo", {mlo_enable: bit(state.mlo)}, true);
    restart = true;
  }
  if (["roam", "reject", "kick"].some(changed)) {
    const level = value => !value || value === "off" ? "0" : value;
    for (const wifiIndex of [1, 2]) await routerCall("xqnetwork/set_wifi_weak", {wifiIndex, weakenable: bit(state.roam), weakthreshold: level(state.reject), kickthreshold: level(state.kick)}, true);
    restart = true;
  }
  if (restart) await wifiRestarted(extraForm);
  else await loadWifi();
  return extraNow;
}

const timeForm = $("#time-form");
let scenes = [];
let plan = null;
async function loadTime() {
  const [clock, list] = await Promise.all([
    routerCall("misystem/sys_time"),
    routerCall("xqsmarthome/request_smartcontroller", {payload: JSON.stringify({command: "get_multiple_scene_setting", start_id: 30010, end_id: 30019})}, true)
  ]);
  $("#time-zone").innerHTML = ZONES.map(([index, , label]) => '<option value="' + index + '">' + escapeHtml(label) + '</option>').join("");
  offer($("#time-zone"), clock.time.index, clock.time.timezone);
  scenes = list.scene_list || [];
  plan = scenes.find(scene => scene.action_list?.[0]?.type === "normal_reboot") || null;
  const timer = plan?.launch?.timer || {};
  const repeat = String(timer.repeat || "");
  const day = repeat === EVERY_DAY ? "daily" : repeat === WEEKDAYS ? "weekdays" : DAYS[Number(repeat.split(",")[0])] || "mon";
  rebase(timeForm, {zone: clock.time.index, reboot: Boolean(timer.enabled), day, at: (timer.time || "04:00").slice(0, 5)}, true);
}
async function savePlan(state) {
  const timer = plan?.launch?.timer || {};
  const day = state.day || "mon";
  const at = state.at || (timer.time || "04:00").slice(0, 5);
  const [hour, minute] = at.split(":").map(Number);
  const used = new Set(scenes.map(scene => scene.id));
  const payload = {
    action_list: [{delay: 0, extra: {duration: ((8 * 60 - hour * 60 - minute) * 60000 + 86400000) % 86400000}, keyName: REBOOT_PLAN, name: "MiWiFi 2.0", payload: {}, thirdParty: "xmrouter", type: "normal_reboot"}],
    command: plan ? "scene_update" : "scene_setting",
    id: plan ? plan.id : [...Array(10).keys()].map(n => 30010 + n).find(id => !used.has(id)),
    launch: {timer: {enabled: state.reboot, time: at + ":00", repeat: day === "daily" ? EVERY_DAY : day === "weekdays" ? WEEKDAYS : String(DAYS.indexOf(day)), utc_time: 0}},
    name: REBOOT_PLAN
  };
  await routerCall("xqsmarthome/request_smartcontroller", {payload: JSON.stringify(payload)}, true);
}
async function saveTime(state, before) {
  const changed = changes(state, before);
  if (changed("zone")) {
    const [index, timezone] = ZONES.find(([index]) => index === state.zone) || [state.zone, $("#time-zone").selectedOptions[0].textContent];
    await routerCall("misystem/set_sys_time", {timezone, index}, true);
  }
  if (["reboot", "day", "at"].some(changed) && (state.reboot || plan)) await savePlan(state);
  await loadTime();
}

let lightRules = {};
const lightCall = (query, method = "GET") => liveFetch("/rd08/light" + (query ? "?" + new URLSearchParams(query) : ""), 20000, method).then(response => response.json());
async function loadLights() {
  const [led, eth, light] = await Promise.all([routerCall("misystem/led"), routerCall("misystem/ethled"), lightCall()]);
  lightRules = light.rules;
  const rules = Object.entries(lightRules).map(([event, rule]) => ({[event + "On"]: rule.on, [event + "Color"]: rule.color, [event + "Rhythm"]: rule.rhythm}));
  rebase(lightsForm, Object.assign({status: led.status == 1, ports: eth.status == 1}, ...rules), true);
  showLightNow(light.now);
}
async function saveLights(state, before) {
  const changed = changes(state, before);
  if (changed("status")) await routerCall("misystem/led", {on: bit(state.status)}, true);
  const parts = event => [event + "On", event + "Color", event + "Rhythm"];
  if (state.status && Object.keys(lightRules).flatMap(parts).some(changed)) {
    const rule = ([event, saved]) => [event, [bit(state[event + "On"]), state[event + "Color"] ?? saved.color, state[event + "Rhythm"] ?? saved.rhythm].join(".")];
    await lightCall(Object.fromEntries(Object.entries(lightRules).map(rule)), "POST");
  }
  if (changed("ports")) await routerCall("misystem/ethled", {on: bit(state.ports)}, true);
  await loadLights();
}
const tryLight = (event, color, rhythm) => lightCall({show: event, color, rhythm}, "POST");

const homeForm = $("#home-form");
async function loadHome() {
  const [relay, info] = await Promise.all([routerCall("xqnetwork/get_miotrelay_switch"), routerCall("xqsystem/init_info")]);
  rebase(homeForm, {aiot: relay.enabled == 1}, true);
  $(".action-row small", cardOf(homeForm)).textContent = info.bound == 1 ? "Linked. Alerts and lighting schedules live in the app." : "Not linked. Link the router in the app for alerts and lighting schedules.";
}
async function saveHome(state) {
  await routerCall("xqnetwork/miotrelay_switch", {on: bit(state.aiot)}, true);
  await loadHome();
}

const FLASHING = [5, 11, 12];
const DOWNLOADING = 3;
const UPDATE_FAILED = {
  6: "The download failed. Check the internet connection, then try again.",
  7: "The router has no room for the download. Restart it, then try again.",
  8: "The download failed. Check the internet connection, then try again.",
  9: "The downloaded firmware failed its check. Nothing was installed.",
  10: "Installing failed. The router keeps the firmware it has."
};
async function loadFirmware() {
  const info = await routerCall("xqsystem/init_info");
  $("#fw-current").textContent = info.romversion;
}
async function checkFirmware() {
  const update = await routerCall("xqsystem/check_rom_update");
  offerUpdate(update.needUpdate == 1 ? update.version : "");
  return (update.needUpdate == 1 ? "Version " + update.version + " is available" : "Up to date") + ", checked";
}
let ota = {};
async function loadUpdates() {
  ota = await routerCall("misystem/ota");
  $("#auto-update").setAttribute("aria-checked", String(ota.auto == 1));
}
async function autoUpdate(on) {
  await routerCall("misystem/set_ota", {auto: bit(on), time: ota.time, plugin: ota.plugin}, true);
  await loadUpdates();
}
async function untilFlashing(status, label) {
  for (let idle = 0; idle < 10;) {
    await wait(3000);
    let state;
    try {
      state = await routerCall("xqsystem/upgrade_status");
    } catch (error) {
      if (error.message === UNREACHABLE) return;
      throw error;
    }
    const code = Number(state.status);
    if (UPDATE_FAILED[code]) throw new Error(UPDATE_FAILED[code]);
    if (FLASHING.includes(code)) return;
    const percent = (Number(state.percent) || 0) + "%";
    if (code === DOWNLOADING) say(status, escapeHtml(label) + ': <span data-roll="percent" aria-hidden="true">' + percent + '</span><span class="sr-only">' + percent + "</span>", "neutral");
    if (code === 0) idle += 1;
  }
  throw new Error("The router did not start the update. Nothing was installed.");
}
async function flash(name) {
  const status = $("#danger-status");
  await untilFlashing(status, "Downloading " + name);
  await routerCall("xqsystem/flash_permission").catch(() => {});
  await settle(status, "Installing " + name + ". Do not unplug the router. It restarts on its own within 10 minutes, then this page asks you to sign in.", true, {probe: stockAnswers, minutes: 15});
  return signInAgain();
}
async function installUpdate(version) {
  await routerCall("xqsystem/upgrade_rom", {needpermission: 1});
  return flash("MiWiFi " + version);
}
async function installFile(file) {
  const body = new FormData();
  body.append("image", file);
  const upload = await routerCall("xqsystem/upload_rom", body, true, "/uploadfile");
  if (upload.downgrade) throw new Error("This file is older than the firmware the router runs, and the router does not go back to an older version.");
  await routerCall("xqsystem/flash_rom", {custom: 1});
  return flash(file.name);
}

async function backup() {
  const answer = await routerCall("misystem/c_backup", {keys: BACKUP_KEYS});
  location.href = stockPage(remembered(TOKEN), "api/misystem/c_download/" + encodeURIComponent(answer.file));
  return "Backup downloaded";
}
async function sendLog() {
  await routerCall("xqsystem/upload_log");
  return "Log sent to Xiaomi";
}
async function restore(file) {
  const body = new FormData();
  body.append("image", file);
  const upload = await routerCall("misystem/c_upload", body, true);
  await routerCall("misystem/c_restore", {keys: Object.keys(upload.des || {}).join(",")});
  await settle($("#backup-status"), "Restoring. The router restarts and comes back in about 2 minutes.", true);
  return "Restored and back online";
}

async function restart() {
  await routerCall("xqsystem/reboot", {client: "web"});
  await settle($("#time-status"), "Restarting. A restart signs everyone out, so this page asks you to sign in again once the router is back, in about 2 minutes.", true);
  return signInAgain();
}
async function startOver() {
  const response = await fetch("/rd08/reset", {method: "POST", cache: "no-store", headers: {"X-Rd08-Token": remembered(TOKEN) || ""}, signal: AbortSignal.timeout(60000)}).catch(() => null);
  if (!response) throw new Error(UNREACHABLE);
  if (response.status === 401) return signInAgain();
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.msg ? "Nothing changed: " + answer.msg : "Nothing changed. The router could not prepare the fresh settings.");
  const names = answer.ssid5 && answer.ssid5 !== answer.ssid ? "“" + answer.ssid + "” or “" + answer.ssid5 + "”" : "“" + answer.ssid + "”";
  say($("#danger-status"), "Restarting into setup. In about 2 minutes, join the open Wi-Fi " + escapeHtml(names) + " and open " + escapeHtml(answer.ip || "192.168.31.1") + " to set the router up.", "neutral");
}
async function reset() {
  await routerCall("xqsystem/reset", {format: 0});
  say($("#danger-status"), "The router is erasing its settings and restarting. This interface and root SSH access are gone with them. Join the Wi-Fi printed on the router's label to set it up again.", "neutral");
}

function startRouter() {
  Object.assign(wifiForm, {save: saveWifi});
  Object.assign(radioForm, {save: saveRadio});
  Object.assign(extraForm, {save: saveExtra});
  Object.assign(timeForm, {save: saveTime});
  Object.assign(lightsForm, {save: saveLights});
  Object.assign(homeForm, {save: saveHome});
  Object.assign(real, {checkFirmware, autoUpdate, installUpdate, installFile, backup, sendLog, restore, restart, startOver, reset, scan: scanChannels, tryLight});
  const idle = async () => {};
  connect([wifiForm, radioForm, extraForm], loadWifi);
  connect([timeForm], loadTime);
  connect([lightsForm], loadLights);
  connect([homeForm], loadHome);
  connect([$("#fw-check")], loadFirmware);
  connect([$("#auto-update")], loadUpdates);
  connect([$("#backup-save"), $("#diag-run")], idle);
  setInterval(() => routerCall("misystem/sys_time").catch(() => {}), 600000);
  meshNodes.length = 0;
  for (const wire of wiring) wire();
  for (const card of $$("#settings-panel .card")) {
    if ("wired" in card.dataset || "unwired" in card.dataset) continue;
    unwired(card);
    const status = statusOf(card);
    if (status) say(status, "Not connected to the router yet", "neutral");
  }
  for (const form of $$("#settings-panel form")) form.dispatchEvent(new Event("forget"));
  const inSettings = () => location.hash.startsWith("#settings");
  const sectionOf = loader => loader.cards[0].closest("[data-section]")?.dataset.section;
  async function loadSettings() {
    const current = location.hash.split("/")[1];
    const queue = loaders.toSorted((a, b) => (sectionOf(b) === current) - (sectionOf(a) === current));
    await Promise.all([1, 2].map(async () => {
      while (queue.length) await refresh(queue.shift());
    }));
  }
  if (inSettings()) loadSettings();
  else window.addEventListener("hashchange", function opened() {
    if (!inSettings()) return;
    window.removeEventListener("hashchange", opened);
    loadSettings();
  });
}
if ("live" in document.documentElement.dataset) startRouter();
else document.addEventListener("live", startRouter, {once: true});
