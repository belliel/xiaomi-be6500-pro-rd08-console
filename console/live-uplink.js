"use strict";

const WIFI_BANDS = {"2g": "2.4 GHz", "5g": "5 GHz", "5gh": "5 GHz"};
const addressForm = $("#lan-ap-form");

async function nearbyWifi() {
  const {list = []} = await routerCall("xqnetwork/wifi_list");
  const seen = new Set();
  return list.filter(item => item.ssid).sort((a, b) => b.rssi - a.rssi)
    .filter(item => !seen.has(item.ssid + item.band) && seen.add(item.ssid + item.band)).slice(0, 12)
    .map(scan => ({network: scan.ssid, band: WIFI_BANDS[scan.band] || "2.4 GHz", channel: scan.channel, signal: scan.rssi, open: scan.encryption === "NONE", scan}));
}
function relayParams(net, password, wifi = {}) {
  const {scan} = net;
  const target = scan ? {encryption: scan.encryption, enctype: scan.enctype, channel: scan.channel, bandwidth: "", band: scan.band} : {};
  return {ssid: net.network, password: net.open ? "" : password, ...target, ...wifi};
}
// set_wifi_ap ignores npassword without nencryption, and writes nencryption as is without the SAE keys WPA3 needs.
function wifiParams(name, fast, password, radio) {
  const params = {nssid: name};
  if (fast && fast !== name) params.nssid5G = fast;
  if (!radio || password !== radio.password) Object.assign(params, {nencryption: password ? (radio?.encryption === "mixed-psk" ? "mixed-psk" : "psk2") : "none", npassword: password});
  return params;
}
const routerRefused = (error, message) => /^The router (said|refused)/.test(error.message) ? new Error(message) : error;

const movedTo = ip => /^\d+\.\d+\.\d+\.\d+$/.test(location.hostname) && ip && ip !== location.hostname;
async function joinUplink(net, password, copy, step) {
  const status = $("#link-status");
  const name = "“" + net.network + "”";
  step(0, "active");
  say(status, "Joining " + escapeHtml(name) + ". This takes up to a minute.", "neutral");
  let answer;
  try {
    answer = await routerCall("xqnetwork/set_wifi_ap", relayParams(net, password, copy ? wifiParams(net.network, "", password, radios[0]) : {}), true);
  } catch (error) {
    say(status, "");
    throw routerRefused(error, name + " did not let this router join. Check the password and that the network is in range.");
  }
  step(0, "done");
  step(1, "done", "This router got " + answer.ip + ".");
  step(2, "active");
  if (movedTo(answer.ip)) {
    closeLink();
    say(status, icon("check") + escapeHtml("Joined " + name + ". This router moved to " + answer.ip + ". Open that address once this device is back on the network."), "neutral");
    return;
  }
  try {
    await settle(status, escapeHtml("The network restarts on " + name + ". Devices on this router drop off for about a minute." + (copy ? " Reconnect this device to " + name + " if it does not rejoin on its own." : "")), true);
    await poll();
  } catch (error) {
    step(2, "bad", error.message);
    say(status, icon("alert") + escapeHtml(error.message), "bad");
    return;
  }
  closeLink();
  say(status, icon("check") + escapeHtml("Connected to " + name + " at " + timeNow() + (online() ? "" : ", but the main router has no internet") + (copy ? ". Wi-Fi now uses the same name and password." : ".")), online() ? "" : "neutral");
  for (const loader of loaders) if (!loader.cards.includes(cardOf(status))) refresh(loader);
}

async function loadBridgeAddress() {
  if (mode() === "router") return;
  const {ipv4} = await routerCall("xqnetwork/bridge_lan_status");
  apNet = {ip: ipv4.ip.address, gateway: ipv4.gw};
  rebase(addressForm, {type: "auto", ip: ipv4.ip.address, mask: ipv4.ip.mask, gateway: ipv4.gw, dns: ipv4.dns[0] || ipv4.gw}, true);
}

let firmwareNews = null;
async function healthCheck() {
  const [rom] = await Promise.all([routerCall("xqsystem/check_rom_update").catch(error => ({error: error.message})), radios.length ? survey() : loadWifi(), poll()]);
  const now = "MiWiFi " + feed.firmware;
  firmwareNews = rom.error ? ["warn", "Firmware", now + ". The update check failed: " + rom.error]
    : rom.needUpdate == 1 ? ["warn", "Firmware " + rom.version + " is available", now + " runs now. New firmware removes this English interface and may close root SSH for good, so installing it sits in Danger zone behind the admin password.", ["Open firmware", "system", "#fw-check"]]
    : ["ok", "Firmware", now + ", the latest version."];
}

wiring.push(() => {
  Object.assign(real, {
    networks: nearbyWifi,
    join: joinUplink,
    health: healthCheck,
    firmware: () => firmwareNews || ["warn", "Firmware", "MiWiFi " + feed.firmware + ". Not checked for updates yet."],
    trusts: selector => "wired" in cardOf($(selector)).dataset
  });
  const idle = async () => {};
  connect([$("#link-change"), $("#link-cancel")], idle);
  connect([$("#change-mode")], idle);
  connect([addressForm], loadBridgeAddress);
  unwired($('[data-value="static"]', addressForm));
  connect([$("#health-run")], idle);
});
