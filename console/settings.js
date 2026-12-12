"use strict";

const read = control =>
  control.matches("input, select, textarea") ? control.value
  : control.matches('[role="switch"]') ? isOn(control)
  : control.matches(".days") ? $$('[aria-pressed="true"]', control).map(button => button.dataset.value).join(" ")
  : pressed(control);
function write(control, value) {
  if (control.matches("input, select, textarea")) control.value = value;
  else if (control.matches('[role="switch"]')) control.setAttribute("aria-checked", String(value));
  else {
    const chosen = control.matches(".days") ? value.split(" ") : [value];
    for (const button of $$("button", control)) button.setAttribute("aria-pressed", String(chosen.includes(button.dataset.value)));
  }
}
function say(status, html, tone = "") {
  const look = "status" + (tone && " " + tone);
  const fresh = html && (!status.innerHTML || status.className !== look);
  status.className = look;
  status.innerHTML = html;
  if (fresh) animate(status, [{opacity: 0, translate: "0 4px"}, {opacity: 1, translate: "0 0"}], {duration: 200});
}
const recheck = (...forms) => { for (const form of forms) form.dispatchEvent(new Event("input")); };
const rebase = (form, values, fresh = false) => form.dispatchEvent(new CustomEvent("rebase", {detail: {values, fresh}}));
const optionText = (select, value) => $('option[value="' + value + '"]', select).textContent;

const byMac = mac => known.find(device => device.mac === mac);
const isHost = value => /^\d{1,3}$/.test(value) && value >= 1 && value <= 254;
const isPort = value => /^\d{1,5}$/.test(value) && value >= 1 && value <= 65535;
const isIpv4 = value => new RegExp("^" + IPV4 + "$").test(value);
const isIpv6 = value => /^[0-9a-f:]+$/i.test(value) && /:.*:/.test(value) && value.split("::").length <= 2 && value.split(":").length <= 8 && value.split(":").every(group => group.length <= 4);
const DOMAIN = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const lines = text => text.split("\n").map(line => line.trim()).filter(Boolean);
const siteOf = line => line.replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "");
function portRange(value) {
  const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(value.replace(/\s/g, ""));
  if (!match) return null;
  const [first, last = first] = match.slice(1).filter(Boolean).map(Number);
  return first >= 1 && last <= 65535 && first <= last ? [first, last] : null;
}
const spanText = ([first, last]) => first === last ? String(first) : first + "-" + last;
const overlaps = (a, b) => a[0] <= b[1] && b[0] <= a[1];
const sameProto = (a, b) => a === b || [a, b].includes("TCP and UDP");
const prefixOf = ip => ip.split(".").slice(0, 3).join(".") + ".";
let lanIp = "192.168.31.1";
const address = host => prefixOf(mode() === "router" ? lanIp : apNet.ip) + host;
const deviceOptions = list => list.map(device => '<option value="' + device.mac + '">' + escapeHtml(device.name) + ' (' + address(device.host) + ')</option>').join("");
const who = (device, detail = "") =>
  '<span class="device-icon">' + icon(device.glyph) + '</span><span class="device-name"><span data-name="' + device.mac + '">' + escapeHtml(device.name) + '</span>' +
  (detail ? '<small>' + detail + '</small>' : '') + '</span>';
function rerender(list, html) {
  const active = list.contains(document.activeElement) ? document.activeElement : null;
  const key = active && [...active.attributes].filter(attr => attr.name.startsWith("data-")).map(attr => "[" + attr.name + '="' + CSS.escape(attr.value) + '"]').join("");
  list.innerHTML = html;
  if (key) $(key, list)?.focus();
}
const labelled = (verb, device) => ' aria-label="' + verb + ' ' + escapeHtml(device.name) + '" data-verb="' + verb + '" data-for="' + device.mac + '"';
const thisDevice = devices.find(device => device.self);

let reservations = [{mac: "00:00:5E:00:53:2B", host: 20}];
let rules = [{name: "SSH", proto: "TCP", ext: [2222, 2222], mac: thisDevice.mac, port: 22}];
const triggers = [{name: "Voice chat", proto: "UDP", trigger: 5060, open: [10000, 10100]}];
const mappings = [
  {mac: "00:00:5E:00:53:4D", app: "Media streaming", proto: "UDP", port: 49152},
  {mac: "00:00:5E:00:53:3C", app: "Video call", proto: "UDP", port: 3478}
];
const meshNodes = [{name: "Hallway node", model: "Xiaomi AX3000T", mac: "00:00:5E:00:53:6F", link: "Wireless 5 GHz backhaul, strong signal", rate: 1201}];
const meshNearby = [{name: "Bedroom node", model: "Xiaomi BE3600", mac: "00:00:5E:00:53:7A", signal: "strong signal"}];
const vpns = [{name: "Office", proto: "L2TP", server: "vpn.example.net", user: "studio", password: "sample"}];
const prefs = Object.fromEntries(known.map(device => [device.mac, {
  name: device.name, internet: true, steer: true, limit: false, down: "", up: "", schedule: false, days: "mon tue wed thu fri", from: "08:00", to: "21:00", filter: false, sites: ""
}]));
prefs["00:00:5E:00:53:4D"].steer = false;
Object.assign(prefs["00:00:5E:00:53:5E"], {schedule: true, days: "mon tue wed thu fri sat sun", to: "20:00", filter: true, sites: "example.com\nvideo.example.org"});
const speed = {down: 938, up: 412, ping: 6};
let wifiNow, guestNow, radioNow, extraNow, wanNow, ipv6Now, ddnsNow, ddnsAt = "";
let qosOn = false;
let vpnLive = null;
let vpnSince = 0;
let upnpOn = true;
let backhaul = "auto";
let accessNow, firewallNow;

function listProblem(input, addresses) {
  const entries = lines(input.value);
  if (!entries.length) return input.dataset.required;
  const bad = entries.find(line => !DOMAIN.test(siteOf(line)) && !(addresses && isIpv4(line)));
  return bad ? "“" + bad + "” is not a site" + (addresses ? " or address" : "") + ". Use names like example.com." : "";
}
Object.assign(checks, {
  text: input => input.value.trim() ? "" : input.dataset.required,
  lanIp: input => {
    const [a, b, , d] = input.value.split(".").map(Number);
    if (!(a === 10 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168)) return "Use a private address that starts with 10, 172.16 to 172.31, or 192.168.";
    if (d === 0 || d === 255) return "End the address with a number from 1 to 254.";
  },
  host: input => isHost(input.value) ? "" : "Use a number from 1 to 254.",
  rangeEnd: input => !isHost(input.value) ? "Use a number from 1 to 254." : Number(input.value) < Number($("#dhcp-start").value) ? "End the range at or after the first address." : "",
  reserveHost: input => {
    if (!isHost(input.value)) return "Use a number from 1 to 254.";
    if (address(input.value) === lanIp) return "That is the router's own address.";
    const taken = reservations.find(item => item.host === Number(input.value));
    if (taken) return "Already reserved for " + reservedDevice(taken).name + ".";
  },
  port: input => isPort(input.value) ? "" : "Use a port from 1 to 65535.",
  portSpan: input => portRange(input.value) ? "" : "Use a port from 1 to 65535, or a range like 6000-6010.",
  extPort: input => {
    const range = portRange(input.value);
    if (!range) return "Use a port from 1 to 65535, or a range like 6000-6010.";
    const proto = pressed($("#rule-proto"));
    const clash = rules.find(rule => overlaps(rule.ext, range) && sameProto(rule.proto, proto));
    if (clash) return "Port " + spanText(clash.ext) + " already goes to " + (byMac(clash.mac)?.name ?? clash.who) + ".";
  },
  devicePort: input => {
    if (!isPort(input.value)) return "Use a port from 1 to 65535.";
    const range = portRange($("#rule-ext").value);
    if (range && range[0] !== range[1]) return "Leave it empty for a range. Each port goes to the same port on the device.";
  },
  mtu: input => /^\d{3,4}$/.test(input.value) && input.value >= 576 && input.value <= 1500 ? "" : "Use a number from 576 to 1500.",
  mbps: input => /^\d{1,5}$/.test(input.value) && input.value >= 1 && input.value <= 10000 ? "" : "Use a whole number from 1 to 10000.",
  vlan: input => /^\d{1,4}$/.test(input.value) && input.value >= 1 && input.value <= 4094 ? "" : "Use a number from 1 to 4094.",
  prefix: input => /^\d{2}$/.test(input.value) && input.value >= 48 && input.value <= 64 ? "" : "Use a number from 48 to 64.",
  ipv6: input => isIpv6(input.value.trim()) ? "" : "Use an IPv6 address, like 2001:db8::1.",
  domain: input => DOMAIN.test(input.value.trim()) ? "" : "Use a full domain, like studio.example.net.",
  server: input => DOMAIN.test(input.value.trim()) || isIpv4(input.value.trim()) ? "" : "Use a domain like vpn.example.net or an address like 198.51.100.7.",
  sites: input => listProblem(input, false),
  hosts: input => listProblem(input, true)
});

const real = {};
async function attempt(button, label, status, task) {
  try {
    say(status, icon("check") + escapeHtml(await busy(button, label, task()) + " at " + timeNow()));
  } catch (error) {
    say(status, icon("alert") + escapeHtml(error.message), "bad");
  }
}
const dirty = new Set();
const holds = (rule, raw) => {
  const [, key, op, value] = /^(\w+)(?:([:!])(.*))?$/.exec(rule);
  return op === ":" ? String(raw[key]) === value : op === "!" ? String(raw[key]) !== value : Boolean(raw[key]);
};
function settingsForm(form, {prepare, check, confirm, apply} = {}) {
  const card = form.closest(".card");
  const status = $(".card-head .status", card);
  const section = form.closest(".section").dataset.section;
  const changes = $("[data-changes]", form);
  const save = $("[data-save]", form);
  const discard = $("[data-discard]", form);
  const problem = $("[data-problem]", form);
  const controls = $$("[data-key]", form);
  const all = () => Object.fromEntries(controls.map(control => [control.dataset.key, read(control)]));
  const shown = () => Object.fromEntries(controls.filter(control => !form.contains(control.closest("[hidden]"))).map(control => [control.dataset.key, read(control)]));
  let saved;
  let note = "";
  function sync() {
    const raw = all();
    for (const box of $$("[data-when]", form)) box.hidden = !box.dataset.when.split(" ").every(rule => holds(rule, raw));
    prepare?.(raw);
    const state = shown();
    const message = check?.(state) || "";
    if (problem) problem.textContent = message;
    const changed = Boolean(saved) && JSON.stringify(state) !== JSON.stringify(saved);
    if (changed) dirty.add(form);
    else dirty.delete(form);
    const link = $('#subnav [data-section="' + section + '"]');
    const unsaved = [...dirty].some(other => other.closest(".section").dataset.section === section);
    link.toggleAttribute("data-dirty", unsaved);
    if (unsaved) link.setAttribute("aria-label", link.textContent + ", unsaved changes");
    else link.removeAttribute("aria-label");
    if (changed) say(status, "");
    else say(status, note);
    changes.textContent = changed ? "Unsaved changes" : "";
    changes.parentElement.hidden = !changed;
    save.disabled = !changed || Boolean(message);
    discard.disabled = !changed;
    return state;
  }
  form.addEventListener("input", sync);
  form.addEventListener("change", sync);
  for (const group of $$(".seg[data-key]", form)) segmented(group, sync);
  for (const button of $$(".days button", form)) {
    button.addEventListener("click", () => {
      button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
      sync();
    });
  }
  discard.addEventListener("click", () => {
    for (const control of controls) if (control.dataset.key in saved) write(control, saved[control.dataset.key]);
    for (const input of $$(FIELDS, form)) setError(input, "");
    sync();
  });
  form.addEventListener("rebase", ({detail: {values, fresh}}) => {
    for (const control of controls) if (control.dataset.key in values) write(control, values[control.dataset.key]);
    if (fresh) {
      for (const input of $$(FIELDS, form)) setError(input, "");
      note = "";
      saved = undefined;
      sync();
      saved = shown();
    } else {
      sync();
      const now = shown();
      if (saved) saved = Object.fromEntries(Object.keys(now).map(key => [key, key in values ? values[key] : key in saved ? saved[key] : now[key]]));
    }
    sync();
  });
  form.addEventListener("forget", () => {
    saved = undefined;
    sync();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled || !validForm(form)) return;
    const state = sync();
    const question = confirm?.(state, saved);
    if (question && !(await confirmDialog(question))) return;
    const before = saved;
    try {
      const fresh = await busy(save, "Applying", form.save ? form.save(state, before) : 1100);
      if (fresh) rebase(form, fresh, true);
      else saved = state;
    } catch (error) {
      say(status, icon("alert") + escapeHtml(error.message), "bad");
      return;
    }
    apply?.(saved, before);
    note = icon("check") + "Applied at " + timeNow();
    sync();
  });
  sync();
  saved = shown();
  return saved;
}

function listCard(list, {items, row, label, onChange}) {
  const card = list.closest(".card");
  const status = $(".card-head .status", card);
  const empty = $(".empty", card);
  function render() {
    list.innerHTML = items.map((item, i) =>
      '<li>' + row(item) + '<button type="button" class="icon-btn" data-remove="' + i + '" aria-label="Remove ' + escapeHtml(label(item)) + '">' + icon("close") + '</button></li>'
    ).join("");
    empty.hidden = items.length > 0;
    onChange?.();
  }
  list.addEventListener("click", event => {
    const button = event.target.closest("[data-remove]");
    if (!button) return;
    const index = Number(button.dataset.remove);
    const [item] = items.splice(index, 1);
    render();
    say(status, "Removed " + escapeHtml(label(item)) + '. <button type="button" class="undo">Undo</button>', "neutral");
    const undo = $(".undo", status);
    undo.addEventListener("click", () => {
      items.splice(index, 0, item);
      render();
      say(status, icon("check") + "Restored " + escapeHtml(label(item)));
      $('[data-remove="' + index + '"]', list).focus();
    });
    const next = list.children[index] || list.lastElementChild;
    (next ? $("[data-remove]", next) : undo).focus();
  });
  render();
  return {
    render,
    add(item, text) {
      items.push(item);
      render();
      say(status, icon("check") + escapeHtml(text) + " at " + timeNow());
    }
  };
}
function addRow(form, button, make, list, text) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!validForm(form)) return;
    const item = make();
    const status = $(".card-head .status", form.closest(".card"));
    try {
      await busy(button, "Adding", form.add ? form.add(item) : 700);
    } catch (error) {
      return say(status, icon("alert") + escapeHtml(error.message), "bad");
    }
    if (form.add) say(status, icon("check") + escapeHtml(text(item)) + " at " + timeNow());
    else list.add(item, text(item));
    for (const input of $$("input", form)) input.value = "";
    $("input", form).focus();
  });
}

const securityHints = {
  mixed: "Works with older devices and uses WPA3 where it can.",
  wpa3: "Strongest. Some older phones and smart-home devices cannot join.",
  wpa2: "Only for devices that fail to join while WPA3 is on."
};
const ipv6Hints = {
  off: "Every device still reaches the internet over IPv4.",
  auto: "Picks DHCPv6 or NAT6, whichever your provider supports.",
  native: "Your provider hands out IPv6 addresses, and every device gets a public one behind the firewall. Turn on NAT6 if the provider gives the router a single address.",
  pppoe: "Opens a separate IPv6 session over PPPoE.",
  static: "Enter the IPv6 details your provider gave you.",
  pass: "Devices get IPv6 straight from the provider, outside this router's firewall."
};
const accessHints = {
  anyone: "Any device with the Wi-Fi password can join. Wired devices are never affected.",
  block: "Devices you switch on here cannot join, even with the password.",
  allow: "Only devices you switch on here can join. New devices stay out until you allow them."
};
const qosHints = {
  auto: "Watches what each device does and shares the line on its own.",
  game: "Games and voice calls go ahead of downloads and video.",
  video: "Streaming video goes first, so it does not buffer.",
  web: "Web pages load first while big downloads wait.",
  priority: "Devices set to High go first, then Normal, then Low. Pick a level for each device below."
};
const smartHints = {
  all: "Every device and every site goes through the VPN.",
  devices: "Only the devices you switch on use the VPN. The rest go straight to the internet.",
  sites: "Only these sites and addresses go through the VPN, from every device."
};
const connectionNames = {dhcp: "Automatic (DHCP)", pppoe: "PPPoE", static: "Static IP"};
const roleLabels = {wan: "the internet", wan2: "the second line", iptv: "IPTV", game: "the gaming port"};
const wifiDevices = known.filter(device => device.link === "wifi");

const row = device => '<li' + (device.pending ? ' hidden' : '') + '>';
const accessRow = (device, kind) =>
  row(device) + who(device, device.mac + (device.self ? " · This device" : device.rate ? "" : " · Offline")) +
  '<button type="button" class="switch" role="switch" aria-checked="' + (kind === "allow") + '"' + labelled(kind === "allow" ? "Allow" : "Block", device) + ' data-key="' + kind + ':' + device.mac + '"></button></li>';
$("#block-list").innerHTML = wifiDevices.map(device => accessRow(device, "block")).join("");
$("#allow-list").innerHTML = wifiDevices.map(device => accessRow(device, "allow")).join("");
$("#smart-devices").innerHTML = known.map(device =>
  row(device) + who(device) + '<button type="button" class="switch" role="switch" aria-checked="false"' + labelled("Use the VPN on", device) + ' data-key="via:' + device.mac + '"></button></li>'
).join("");
$("#qos-priority").innerHTML = known.map(device =>
  row(device) + who(device) + '<div class="pick compact"><select class="input"' + labelled("Priority for", device) + ' data-key="prio:' + device.mac + '">' +
  ["high", "normal", "low"].map(level => '<option value="' + level + '"' + (level === (device.self ? "high" : "normal") ? " selected" : "") + '>' + level[0].toUpperCase() + level.slice(1) + '</option>').join("") +
  '</select></div></li>'
).join("");
$("#dmz-device").innerHTML = deviceOptions(listed());
$("#rule-device").innerHTML = deviceOptions(listed());
bindFields($("#settings-panel"));
bindFields($("#confirm"));
for (const group of ["#trigger-proto", "#vpn-proto"]) segmented($(group), () => {});

let guestName = "";
function renderWireless() {
  const bands = feed ? feed.wifi : [
    {band: "2.4 GHz", name: wifiNow.ssid, on: wifiNow.band24},
    {band: "5 GHz", name: wifiNow.merge ? wifiNow.ssid : wifiNow.ssid5, on: wifiNow.band5}
  ].map(net => ({...net, clients: connected().filter(device => device.via === net.band).length}));
  const live = bands.filter(net => net.on);
  const merged = feed ? new Set(live.map(net => net.name)).size === 1 : wifiNow.merge;
  const shownNames = merged ? live.slice(0, 1).map(net => ["Network name", net.name]) : live.map(net => [net.band, net.name]);
  $(".ssid").classList.toggle("twin", shownNames.length > 1);
  $(".ssid").innerHTML = shownNames.map(([label, name]) => '<span class="eyebrow">' + label + '</span><strong>' + escapeHtml(name) + '</strong>').join("");
  $("#band-list").innerHTML = bands.map(net =>
    '<div><dt>' + net.band + '</dt><dd' + (net.on ? '>' : ' class="off">') +
    (net.on ? '<span data-roll="' + net.band + '">' + plural(net.clients, "device") + '</span><i></i>Enabled' : 'Off') + '</dd></div>'
  ).join("") + (guestName && !feed ? '<div><dt>Guest</dt><dd><span>' + escapeHtml(guestName) + '</span><i></i>Enabled</dd></div>' : '');
}
const showNames = splitNames($('[data-key="merge"]'), $("#set-ssid"), $("#set-ssid5"));
wifiNow = settingsForm($("#wifi-form"), {
  prepare: state => {
    showNames();
    $("#security-hint").textContent = securityHints[state.security];
  },
  check: state => {
    if (!state.band24 && !state.band5) return "Keep at least one band on, or no device can join over Wi-Fi.";
    if (state.merge && !(state.band24 && state.band5)) return "One name needs both bands. Turn off One name for 2.4 and 5 GHz to switch a single band off.";
    return "";
  },
  confirm: state => ({
    title: "Restart Wi-Fi with the new settings?",
    body: ["Every wireless device drops off for a few seconds, including this one if it uses Wi-Fi. If you changed the name or password, reconnect to " + (state.merge ? "“" + state.ssid + "”" : "“" + state.ssid + "” and “" + state.ssid5 + "”") + ".",
      !state.merge && extraNow.mlo && "MLO turns off too, because it needs one name for both bands."].filter(Boolean).join(" "),
    action: "Apply and restart Wi-Fi"
  }),
  apply: state => {
    wifiNow = state;
    bandsOn = {band24: state.band24, band5: state.band5};
    if (!state.merge && extraNow.mlo) {
      extraNow = {...extraNow, mlo: false};
      rebase($("#extra-form"), {mlo: false});
    }
    renderWireless();
    showDevices();
    showUsage();
    showDeviceRows();
    recheck($("#extra-form"), $("#guest-form"), $("#backhaul-form"), deviceForm);
    rescan();
  }
});
renderWireless();
guestNow = settingsForm($("#guest-form"), {
  apply: state => {
    guestNow = state;
    guestName = state.on ? state.ssid : "";
    renderWireless();
  }
});
const radar = channel => Number(channel) >= 52 && Number(channel) <= 64;
radioNow = settingsForm($("#radio-form"), {
  check: state => {
    if (state.width5 === "160" && Number(state.ch5) > 64) return "160 MHz works only on channels 36 to 64. Pick one of them, Automatic, or a narrower width.";
    if (meshNodes.length && radar(state.ch5)) return "Channels 52 to 64 need a radar check, which mesh nodes cannot do. Pick 36 to 48, 149 to 165 or Automatic.";
    return "";
  },
  confirm: () => ({title: "Restart Wi-Fi with the new channels?", body: "Wireless devices drop off for a few seconds and reconnect on their own.", action: "Apply and restart Wi-Fi"}),
  apply: state => {
    radioNow = state;
    rescan();
  }
});
const airwaves = {
  ch24: {band: "2.4 GHz", on: "band24", auto: 6, channels: [[1, 6, 58], [2, 1, 20], [3, 0, 14], [4, 1, 18], [5, 2, 30], [6, 9, 72], [7, 2, 26], [8, 0, 12], [9, 1, 16], [10, 1, 14], [11, 1, 8], [12, 0, 11], [13, 2, 22]]},
  ch5: {band: "5 GHz", on: "band5", auto: 44, channels: [[36, 3, 41], [40, 2, 30], [44, 4, 52], [48, 1, 18], [52, 0, 4], [56, 0, 3], [60, 1, 9], [64, 0, 5], [149, 5, 63], [153, 2, 27], [157, 1, 15], [161, 0, 6], [165, 0, 10]]}
};
let scannedAt = "";
function airtime(key) {
  const {band, on, auto, channels, stale} = airwaves[key];
  const setting = radioNow[key];
  const current = setting === "auto" ? auto : Number(setting);
  const offered = $$("option", $("#" + key)).map(option => Number(option.value));
  const allowed = channels.filter(([channel]) => offered.includes(channel) && (key === "ch24" || (!meshNodes.length || !radar(channel)) && (radioNow.width5 !== "160" || channel <= 64)));
  const row = channels.find(([channel]) => channel === current);
  const [, nets, load] = row || [current, 0, 0];
  const [best, , quietest] = allowed.reduce((a, b) => b[2] < a[2] ? b : a, row || [current, 0, Infinity]);
  return {band, channels, stale, setting, current, best, quietest, nets, load, scanned: Boolean(row), off: !wifiNow[on], locked: $("#" + key).disabled};
}
function scanBand(key) {
  const {band, channels, stale, setting, current, best, quietest, nets, load, scanned, off, locked} = airtime(key);
  let note = "";
  let action = "";
  if (off) note = "The " + band + " band is off.";
  else if (locked) note = "Follows " + uplink.network + " on channel " + current + ", so it cannot move.";
  else if (!scanned) note = "Channel " + current + " was not part of the last scan.";
  else if (best === current) note = (setting === "auto" ? "Automatic is on channel " : "Channel ") + current + ", already the quietest.";
  else {
    note = "Now on " + current + (setting === "auto" ? ", picked by Automatic" : "") + ": " + plural(nets, "network") + ", " + load + "% busy. Channel " + best + " is the quietest at " + quietest + "%" +
      (radar(best) ? ". It needs a radar check, so 5 GHz takes about a minute to start on it." : ".");
    action = '<button type="button" class="btn btn-quiet" data-use="' + key + '" data-channel="' + best + '">Use channel ' + best + '</button>';
  }
  if (stale && !off && !locked) note += " These numbers are from when Wi-Fi last started.";
  const bars = channels.map(([channel, count, busy]) =>
    '<li' + (channel === current ? ' data-current' : '') + (channel === best && !off && !locked ? ' data-best' : '') + '><span class="level" style="height:' + Math.max(busy, 4) + '%"></span><span class="ch">' + channel + '</span>' +
    '<span class="sr-only">: ' + plural(count, "network") + ', ' + busy + '% busy' + (channel === current ? ', current' : '') + (channel === best ? ', quietest' : '') + '</span></li>'
  ).join("");
  return '<div class="scan-band"><h3>' + band + '</h3><ol class="spectrum" aria-label="' + band + ' channels">' + bars + '</ol><div class="scan-foot"><p class="hint">' + escapeHtml(note) + '</p>' + action + '</div></div>';
}
function rescan() {
  if ($("#scan-result").hidden) return;
  $("#scan-result").innerHTML = scanBand("ch24") + scanBand("ch5") +
    '<p class="legend"><span><i data-current></i>Current</span><span><i data-best></i>Quietest</span><span>Scanned at ' + scannedAt + '</span></p>';
}
$("#scan-run").addEventListener("click", async () => {
  const status = $(".status", $("#scan-run").closest(".card"));
  try {
    await busy($("#scan-run"), "Scanning", real.scan ? real.scan() : 1800);
  } catch (error) {
    say(status, icon("alert") + escapeHtml(error.message), "bad");
    return;
  }
  if (status.classList.contains("bad")) say(status, "");
  $("#scan-run").textContent = "Scan again";
  scannedAt = timeNow();
  $("#scan-result").hidden = false;
  rescan();
});
$("#scan-result").addEventListener("click", event => {
  const button = event.target.closest("[data-use]");
  if (!button) return;
  const select = $("#" + button.dataset.use);
  write(select, button.dataset.channel);
  select.dispatchEvent(new Event("change", {bubbles: true}));
  button.replaceWith(Object.assign(document.createElement("p"), {className: "hint", textContent: "Picked. Save the changes below to switch."}));
  select.focus();
});
extraNow = settingsForm($("#extra-form"), {
  check: state => {
    if (state.mlo && !wifiNow.merge) return "MLO needs one name for both bands. Turn on One name for 2.4 and 5 GHz in the Wi-Fi card first.";
    if (state.compat && (state.mlo || state.twt)) return "Wi-Fi 5 compatibility mode cannot run with MLO or TWT. Turn those off first.";
    if (state.roam && state.reject !== "off" && state.kick !== "off" && Number(state.kick) >= Number(state.reject)) return "Set the disconnect level below the refuse level, or devices join and drop right away.";
    return "";
  },
  confirm: (state, before) => before.mlo && !state.mlo ? {title: "Turn off MLO?", body: "Wi-Fi restarts and every wireless device disconnects for a few seconds.", action: "Turn off MLO"} : null,
  apply: state => { extraNow = state; }
});

const meshStep = $("#mesh-step");
const meshTips = '<ul class="tips"><li>Keep the new node within 3 metres of this router while it pairs. Move it into place afterwards.</li><li>Reset the node to factory settings if it was set up before.</li><li>Update the node to the latest firmware.</li></ul>';
const meshFoot = button => '<div class="form-foot"><span></span><div class="actions">' + button + '</div></div>';
const meshFound = () => meshNearby.filter(node => !meshNodes.some(added => added.mac === node.mac));
let meshRun = 0;
let meshChoices = [];
function showMesh() {
  const cut = backhaul === "wired";
  $("#mesh-list").innerHTML = '<li><span class="device-icon">' + icon("tower") + '</span><span class="device-name">This router<small>Xiaomi BE6500 Pro, main router</small></span><span class="connection">Online</span></li>' +
    meshNodes.map((node, i) => '<li><span class="device-icon">' + icon("tower") + '</span><span class="device-name">' + escapeHtml(node.name) + '<small>' + escapeHtml(node.model) + ' · ' + (cut ? "Needs a cable to this router" : escapeHtml(node.link) + ("rate" in node ? ' · <span data-mesh-rate data-roll="' + i + '">' + node.rate + '</span> Mbps' : '')) + '</small></span>' +
      '<span class="connection">' + (cut ? "Offline" : "Online") + '</span><button type="button" class="icon-btn" data-drop="' + i + '" aria-label="Remove ' + escapeHtml(node.name) + '">' + icon("close") + '</button></li>').join("");
}
function closeMesh() {
  meshRun++;
  $("#mesh-add").hidden = true;
  $("#mesh-search").disabled = false;
  $("#mesh-search").focus();
}
async function meshSearch() {
  const run = ++meshRun;
  $("#mesh-add").hidden = false;
  $("#mesh-search").disabled = true;
  $("#mesh-cancel").disabled = false;
  $("#mesh-add-title").focus();
  if (!bandsOn.band5) {
    meshStep.innerHTML = '<div class="callout">' + icon("alert") + '<p>Nodes pair over 5 GHz, and that band is off. Turn it on in <a href="#settings/wifi">Wi-Fi</a>, then search again.</p></div>';
    return;
  }
  meshStep.innerHTML = '<p class="detect" role="status"><span class="spinner"></span>Looking for nodes nearby</p>' + meshTips;
  const again = meshFoot('<button type="button" class="btn btn-quiet" data-mesh="search">Search again</button>');
  try {
    meshChoices = real.scanMesh ? await real.scanMesh() : (await wait(1600), meshFound());
  } catch (error) {
    if (run === meshRun) meshStep.innerHTML = '<div class="callout">' + icon("alert") + '<p>' + escapeHtml(error.message) + '</p></div>' + again;
    return;
  }
  if (run !== meshRun) return;
  const found = meshChoices;
  meshStep.innerHTML = found.length
    ? '<p class="detect" role="status">' + icon("check") + 'Found ' + plural(found.length, "node") + '.</p><fieldset class="choices"><legend class="sr-only">Nodes found</legend>' +
      found.map((node, i) => '<label class="choice"><input type="radio" name="mesh-node" value="' + i + '"' + (i ? '' : ' checked') + '><span class="device-icon">' + icon("tower") + '</span><span><strong>' + escapeHtml(node.model) + '</strong><small>' + escapeHtml(node.mac + ', ' + node.signal) + '</small></span></label>').join("") +
      '</fieldset>' + meshFoot('<button type="button" class="btn btn-primary" data-mesh="add">Add node</button>')
    : '<p class="detect" role="status">No nodes found nearby.</p>' + meshTips + again;
}
async function meshAdd() {
  const node = meshChoices[Number($('[name="mesh-node"]:checked', meshStep).value)];
  $("#mesh-cancel").disabled = true;
  meshStep.innerHTML = '<ul class="tasks">' + ["Pairing with the node", "Copying the Wi-Fi name and password", "Extending the mesh network"].map(task => '<li><span></span><span>' + task + '</span></li>').join("") + '</ul>';
  const items = $$("li", meshStep);
  const reach = step => items.slice(0, step + 1).forEach((item, i) => {
    item.dataset.state = i < step ? "done" : "active";
    item.firstElementChild.innerHTML = i < step ? icon("check") : '<span class="spinner"></span>';
  });
  if (real.addMesh) {
    try {
      await real.addMesh(node, reach);
    } catch (error) {
      const stuck = items.find(item => item.dataset.state === "active") || items[0];
      stuck.dataset.state = "bad";
      stuck.firstElementChild.innerHTML = icon("alert");
      meshStep.insertAdjacentHTML("beforeend", '<div class="callout">' + icon("alert") + '<p>' + escapeHtml(error.message) + '</p></div>' + meshTips + meshFoot('<button type="button" class="btn btn-quiet" data-mesh="search">Search again</button>'));
      $("#mesh-cancel").disabled = false;
      return;
    }
    reach(items.length);
    closeMesh();
    say($("#mesh-status"), icon("check") + "Added " + escapeHtml(node.name) + " at " + timeNow());
    rescan();
    recheck($("#radio-form"));
    return;
  }
  for (const step of items.keys()) {
    reach(step);
    await wait(800);
  }
  reach(items.length);
  meshNodes.push({name: node.name, model: node.model, mac: node.mac, link: "Wireless 5 GHz backhaul, " + node.signal, rate: 1201});
  const moved = radar(radioNow.ch5);
  if (moved) {
    radioNow = {...radioNow, ch5: "auto"};
    rebase($("#radio-form"), {ch5: "auto"});
  }
  showMesh();
  rescan();
  closeMesh();
  say($("#mesh-status"), icon("check") + "Added " + node.name + " at " + timeNow() + (moved ? ". 5 GHz moved to an automatic channel, because nodes cannot run the radar check." : ""));
  recheck($("#radio-form"));
}
showMesh();
$("#mesh-search").addEventListener("click", meshSearch);
$("#mesh-cancel").addEventListener("click", closeMesh);
meshStep.addEventListener("click", event => {
  const action = event.target.closest("[data-mesh]")?.dataset.mesh;
  if (action === "add") meshAdd();
  if (action === "search") meshSearch();
});
$("#mesh-list").addEventListener("click", async event => {
  const button = event.target.closest("[data-drop]");
  if (!button) return;
  const node = meshNodes[Number(button.dataset.drop)];
  const confirmed = await confirmDialog({
    title: "Remove " + node.name + "?",
    body: "It resets to factory settings and stops repeating Wi-Fi. Devices near it move to this router or another node.",
    action: "Remove node",
    tone: "btn-danger"
  });
  if (!confirmed) return;
  meshNodes.splice(meshNodes.indexOf(node), 1);
  showMesh();
  rescan();
  say($("#mesh-status"), icon("check") + "Removed " + node.name + " at " + timeNow());
  $("#mesh-search").focus();
  recheck($("#radio-form"));
});

const backhaulHints = {
  auto: "Nodes use a cable when one is plugged in and 5 GHz Wi-Fi otherwise.",
  wired: "Every node needs a cable to this router or to a switch on its network. Wi-Fi airtime stays free for devices.",
  wireless: "Nodes talk to this router over 5 GHz, even when a cable is plugged in."
};
settingsForm($("#backhaul-form"), {
  prepare: state => { $("#backhaul-hint").textContent = backhaulHints[state.mode]; },
  check: state => state.mode === "wireless" && !wifiNow.band5 ? "Wi-Fi backhaul runs on 5 GHz, and that band is off. Turn it on in the Wi-Fi card first." : "",
  confirm: (state, before) => state.mode === before.mode ? null : {
    title: state.mode === "wired" ? "Connect the nodes by cable?" : "Change how the nodes connect?",
    body: "Nodes reconnect, and devices near them drop off for a few seconds." + (state.mode === "wired" ? " A node without a cable goes offline until you plug one in." : ""),
    action: "Apply"
  },
  apply: state => {
    backhaul = state.mode;
    showMesh();
  }
});

wanNow = settingsForm($("#wan-form"), {
  prepare: state => { $("#wan-hint").textContent = wanHints[state.type]; },
  check: state => state.type === "static" && state.dns === "auto" ? "A static connection gets no DNS from the provider. Choose Custom and enter the DNS servers." : "",
  confirm: () => ({title: "Reconnect to the internet?", body: "The internet drops for up to a minute while the router reconnects. Wi-Fi stays on.", action: "Reconnect"}),
  apply: state => {
    wanNow = state;
    showInternet();
    recheck($("#ipv6-form"));
  }
});
ipv6Now = settingsForm($("#ipv6-form"), {
  prepare: state => { $("#ipv6-hint").textContent = ipv6Hints[state.type]; },
  check: state => state.type === "pppoe" && state.same && wanNow.type !== "pppoe" ? "Connection does not use PPPoE, so there is no account to reuse. Turn the switch off and enter the IPv6 account." : "",
  confirm: () => ({title: "Apply the IPv6 settings?", body: "The internet connection restarts and drops for up to a minute.", action: "Apply"}),
  apply: state => {
    ipv6Now = state;
    showInternet();
  }
});
ddnsNow = settingsForm($("#ddns-form"), {
  apply: state => {
    ddnsNow = state;
    if (!feed) ddnsAt = timeNow();
    showInternet();
  }
});
function portProblem(set) {
  const used = Object.keys(roleLabels).filter(key => set[key]);
  for (const [i, key] of used.entries()) {
    const other = used.slice(i + 1).find(next => set[next] === set[key]);
    if (other) return "Port " + set[key] + " cannot carry both " + roleLabels[key] + " and " + roleLabels[other] + ". Pick another port.";
  }
  const bonded = set.lag && used.find(key => set[key] >= 3);
  return bonded ? "Port " + set[bonded] + " carries " + roleLabels[bonded] + ", so it cannot join the combined pair. Move " + roleLabels[bonded] + " to port 1 or 2 first." : "";
}
function portsChanged() {
  showInternet();
  showConflicts();
  recheck(...["#ports-form", "#game-form", "#dualwan-form", "#iptv-form", "#qos-form"].map(id => $(id)));
}
const dropNote = "Wired devices drop off for a few seconds while the ports switch.";
settingsForm($("#dualwan-form"), {
  prepare: state => {
    const [first, second] = $$('[data-key="main"] button', $("#dualwan-form"));
    first.textContent = "Port " + roles.wan;
    second.textContent = "Port " + state.port;
    const [main, spare] = state.main === "second" ? [state.port, roles.wan] : [roles.wan, state.port];
    $("#dualwan-hint").textContent = state.mode === "backup" ? "Uses port " + spare + " only while port " + main + " is down." : "Spreads connections across both lines. Some sites sign you out when your address changes.";
    $("#dualwan-split-hint").textContent = "Port " + roles.wan + " takes " + state.split + "% and port " + state.port + " takes " + (100 - state.split) + "%. Match it to the speed of each line.";
  },
  check: state => {
    if (!state.on) return "";
    const busyWith = [qosOn && "QoS", vpnLive && "the VPN"].filter(Boolean);
    if (busyWith.length) return "Dual WAN cannot run alongside QoS or a VPN. Turn off " + busyWith.join(" and ") + " first.";
    return portProblem({...roles, wan2: Number(state.port)});
  },
  confirm: (state, before) => state.on === before.on && state.port === before.port ? null : {
    title: state.on ? "Use port " + state.port + " for a second line?" : "Turn off dual WAN?",
    body: dropNote + (state.on && state.port !== before.port ? " A device plugged into port " + state.port + " loses its connection." : ""),
    action: state.on ? "Apply" : "Turn off dual WAN"
  },
  apply: state => {
    roles.wan2 = state.on ? Number(state.port) : 0;
    portsChanged();
  }
});
settingsForm($("#iptv-form"), {
  check: state => state.on ? portProblem({...roles, iptv: Number(state.port)}) : "",
  confirm: (state, before) => ({
    title: !state.on ? "Turn off IPTV?" : before.on ? "Apply the IPTV settings?" : "Turn on IPTV on port " + state.port + "?",
    body: "The network drops briefly while the ports switch." + (state.on && state.port !== before.port ? " A device plugged into port " + state.port + " loses its connection." : ""),
    action: !state.on ? "Turn off IPTV" : "Apply"
  }),
  apply: state => {
    roles.iptv = state.on ? Number(state.port) : 0;
    portsChanged();
  }
});
const wanLive = {};
function showInternet() {
  const up = online();
  const live = $("#wan-state");
  live.className = "note " + (up ? "live" : "warn");
  live.innerHTML = up ? "<i></i>Connected" : icon("alert") + (linkUp() ? "No internet" : "No cable in port " + roles.wan);
  const fromProvider = value => up && value || "None";
  const fixed = wanNow.type === "static";
  const wanIp = feed ? feed.uplink.ip : fixed ? wanNow.ip : "203.0.113.24";
  const cable = cables[roles.wan2 - 1];
  const second = roles.wan2 && ((feed ? cable : cable?.modem) ? "Connected on port " : "No cable in port ") + roles.wan2;
  const rows = [
    ["Connection", connectionNames[wanNow.type]],
    ["IP address", fromProvider(wanIp)],
    ["Gateway", fromProvider(feed ? feed.uplink.gateway : fixed ? wanNow.gateway : "203.0.113.1")],
    ["DNS", feed ? fromProvider(wanLive.dns) : wanNow.dns === "custom" ? [wanNow.dns1, wanNow.dns2].filter(Boolean).join(", ") : fromProvider("203.0.113.53")]
  ];
  $("#wan-facts").innerHTML = factRows([
    ...rows,
    ["IPv6", optionText($("#ipv6-type"), ipv6Now.type)],
    ["Internet port", "Port " + roles.wan],
    ...(second ? [["Second line", second]] : [])
  ]);
  if (!feed) wanFacts = rows;
  const v6 = ipv6Now.type !== "off";
  $("#ipv6-facts").hidden = !v6;
  if (v6) $("#ipv6-facts").innerHTML = factRows([
    ["Router address", !up ? "Waiting for internet" : feed ? wanLive.address6 || "Waiting for an address" : ipv6Now.type === "static" ? ipv6Now.address : "2001:db8:1f::24"],
    ["Network prefix", !up ? "None" : feed ? wanLive.prefix6 || "None" : ipv6Now.type === "static" ? ipv6Now.lanPrefix + "/" + ipv6Now.prefix : ipv6Now.type === "native" && ipv6Now.nat6 ? "fd00:31::/64" : "2001:db8:1f:31::/64"],
    ["Firewall", ipv6Now.type === "pass" ? "Bypassed" : ipv6Now.firewall ? "On" : "Off"]
  ]);
  $("#ddns-facts").hidden = !ddnsNow.on;
  if (ddnsNow.on) $("#ddns-facts").innerHTML = factRows([
    ["Domain", ddnsNow.host],
    ["Points to", !up ? "Waiting for internet" : feed ? wanLive.ddnsIp || "Not yet" : wanIp],
    ["Service", optionText($("#ddns-provider"), ddnsNow.provider)],
    ["Updated", up && ddnsAt || "Not yet"]
  ]);
  showPorts();
}
showInternet();
$("#change-mode").addEventListener("click", async () => {
  const confirmed = await confirmDialog({
    title: "Change the router mode?",
    body: mode() === "router"
      ? "Setup opens at the mode step. As an access point or repeater, your main router takes over addresses, port forwarding and the firewall, so those settings leave this console."
      : "Setup opens at the mode step. Wi-Fi and wired devices drop off for about a minute while the router switches modes.",
    action: "Open setup"
  });
  if (confirmed) location.href = "setup.html" + location.search + "#mode";
});

settingsForm($("#lan-form"), {
  prepare: state => {
    if (isIpv4(state.ip)) for (const span of $$("#lan-form [data-prefix]")) span.textContent = prefixOf(state.ip);
    if ($("#dhcp-end").getAttribute("aria-invalid") === "true") validate($("#dhcp-end"));
  },
  check: state => {
    if (!state.dhcp || !isHost(state.start) || !isHost(state.end)) return "";
    const router = Number(state.ip.split(".")[3]);
    return router >= Number(state.start) && router <= Number(state.end) ? "The range covers the router's own address, " + state.ip + ". Start it above " + router + " or end it below." : "";
  },
  confirm: (state, before) =>
    state.ip !== before.ip ? {
      title: "Move the router to " + state.ip + "?",
      body: "The router restarts at the new address, which takes about 2 minutes, and this console follows it there. Every device picks up a new address once it is back. Devices with a fixed address need it changed by hand.",
      action: "Move router"
    } : before.dhcp && !state.dhcp ? {
      title: "Stop handing out addresses?",
      body: "New devices cannot join the network until another device on it runs DHCP.",
      action: "Turn off DHCP",
      tone: "btn-danger"
    } : null,
  apply: state => {
    lanIp = state.ip;
    showAddresses();
  }
});

const reservedDevice = item => byMac(item.mac) || {name: item.name || item.mac, glyph: "devices", mac: item.mac};
const reserveChoices = () => real.reservable?.() || listed();
const reserveChoice = () => reserveChoices().find(device => device.mac === $("#reserve-device").value);
const reserveStatus = $(".card-head .status", $("#reserve-list").closest(".card"));
const reserveList = listCard($("#reserve-list"), {
  items: reservations,
  row: item => who(reservedDevice(item), item.mac) + '<span class="connection addr">' + address(item.host) + '</span>',
  label: item => "reservation for " + reservedDevice(item).name,
  onChange: () => fillReserveForm()
});
async function removeReservation(item) {
  const name = reservedDevice(item).name;
  const card = reserveStatus.closest(".card");
  card.inert = true;
  try {
    await real.unreserve(item);
    say(reserveStatus, "Removed reservation for " + escapeHtml(name) + '. <button type="button" class="undo">Undo</button>', "neutral");
    const undo = $(".undo", reserveStatus);
    undo.addEventListener("click", () => attempt(undo, "Restoring", reserveStatus, () => real.reserve(item).then(() => "Restored reservation for " + name)), {once: true});
  } catch (error) {
    say(reserveStatus, icon("alert") + escapeHtml(error.message), "bad");
  } finally {
    card.inert = false;
  }
  $(".undo", reserveStatus)?.focus();
}
$("#reserve-list").addEventListener("click", event => {
  const button = event.target.closest("[data-remove]");
  if (!button || !real.unreserve) return;
  event.stopPropagation();
  removeReservation(reservations[Number(button.dataset.remove)]);
}, true);
function suggestHost() {
  const device = reserveChoice();
  $("#reserve-host").value = device ? device.host : "";
  setError($("#reserve-host"), "");
}
function fillReserveForm() {
  const free = reserveChoices().filter(device => !reservations.some(item => item.mac === device.mac));
  $("#reserve-device").innerHTML = free.length ? deviceOptions(free) : '<option value="">' + (reserveChoices().length ? "Every device has a reservation" : "No devices are connected") + '</option>';
  for (const control of $$("select, input, button", $("#reserve-form"))) control.disabled = !free.length;
  suggestHost();
}
$("#reserve-device").addEventListener("change", suggestHost);
$("#reserve-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!validForm($("#reserve-form"))) return;
  const device = reserveChoice();
  const host = Number($("#reserve-host").value);
  if (real.reserve) return attempt($("#reserve-add"), "Reserving", reserveStatus, () => real.reserve({mac: device.mac, host, name: device.name}).then(() => "Reserved " + address(host) + " for " + device.name));
  await busy($("#reserve-add"), "Reserving", 700);
  device.host = host;
  reserveList.add({mac: device.mac, host}, "Reserved " + address(host) + " for " + device.name);
  showAddresses();
});

const wanPort = state => state.auto ? cables.findIndex(cable => cable?.modem) + 1 || roles.wan : Number(state.wan);
settingsForm($("#ports-form"), {
  prepare: state => { $("#port-roles").innerHTML = portTiles({...roles, wan: wanPort(state), lag: state.lag}); },
  check: state => portProblem({...roles, wan: wanPort(state), lag: state.lag}),
  confirm: (state, before) => state.auto && !before.auto ? {
    title: "Detect the internet port?",
    body: "The internet drops for a few seconds while the router finds the port with the cable from your provider.",
    action: "Detect port"
  } : state.wan !== before.wan ? {
    title: "Move the internet to port " + state.wan + "?",
    body: "The internet drops until the cable from your provider is in port " + state.wan + ". A device plugged into that port now loses its connection.",
    action: "Move internet port"
  } : state.lag !== before.lag ? {
    title: state.lag ? "Combine ports 3 and 4?" : "Split ports 3 and 4?",
    body: dropNote,
    action: state.lag ? "Combine ports" : "Split ports"
  } : null,
  apply: state => {
    roles.wan = wanPort(state);
    roles.lag = state.lag;
    portsChanged();
  }
});
settingsForm($("#game-form"), {
  check: state => state.on ? portProblem({...roles, game: Number(state.port)}) : "",
  apply: state => {
    roles.game = state.on ? Number(state.port) : 0;
    portsChanged();
  }
});
function showConflicts() {
  recheck($("#dualwan-form"), $("#qos-form"));
  showQosLimits();
  const reason = vpnLive ? "a VPN is connected" : qosOn ? "QoS is on" : "";
  $("#game-paused").hidden = !(reason && roles.game);
  $("#game-paused p").textContent = "Priority is paused while " + reason + ". Port " + roles.game + " works as a normal LAN port until then.";
  $("#limit-note").textContent = qosOn ? "" : "Limits work only while QoS is on. Turn it on in the QoS section.";
}

const picker = $("#device-pick");
const deviceForm = $("#device-form");
let deviceMac = known[0].mac;
function deviceLine(device) {
  const pref = prefs[device.mac];
  const state = isBlocked(device) ? "Blocked from Wi-Fi" : connected().includes(device) ? device.via : "Offline";
  const where = device.ip || address(device.host);
  if (mode() !== "router") return where + " · " + state;
  return [
    where,
    state,
    device.link === "wifi" && !pref.steer && "Stays on " + (device.via || "one band"),
    !pref.internet && "Internet paused",
    pref.limit && "Limited to " + pref.down + "/" + pref.up + " Mbps",
    pref.schedule && "Online " + pref.from + " to " + pref.to,
    pref.filter && plural(lines(pref.sites).length, "blocked site")
  ].filter(Boolean).join(" · ");
}
function showDeviceRows() {
  const rows = listed();
  const seen = rows.length || !feed ? [] : liveDevices();
  $("#devices-count").textContent = rows.length ? connected().length + " of " + rows.length + " online" : seen.length ? seen.length + " online" : "";
  rerender($("#device-rows"), rows.length ? rows.map(device =>
    '<li>' + who(device, deviceLine(device)) + (mode() === "router" ? '<button type="button" class="icon-btn go" data-edit="' + device.mac + '"' + labelled("Edit", device) + '>' + icon("chevron") + '</button>' : '') + '</li>'
  ).join("") : seen.length ? seen.map(device => '<li>' + who(device, device.via) + '</li>').join("") : '<li class="quiet"><span>' + (real.noDevices?.() || "") + '</span></li>');
  picker.innerHTML = listed().map(device => '<option value="' + device.mac + '">' + escapeHtml(device.name) + '</option>').join("");
  picker.value = deviceMac;
}
async function pickDevice(mac) {
  if (mac !== deviceMac && dirty.has(deviceForm)) {
    picker.value = deviceMac;
    const discard = await confirmDialog({title: "Discard the changes to " + prefs[deviceMac].name + "?", body: "Switching devices drops the changes you have not saved.", action: "Discard changes"});
    if (!discard) return false;
  }
  deviceMac = mac;
  picker.value = mac;
  rebase(deviceForm, prefs[mac], true);
  return true;
}
function peopleChanged() {
  for (const span of $$("[data-name]")) span.textContent = byMac(span.dataset.name)?.name ?? span.textContent;
  for (const control of $$("[data-verb]")) control.setAttribute("aria-label", control.dataset.verb + " " + byMac(control.dataset.for).name);
  showAddresses();
  showDevices();
  showUsage();
  showPorts();
  showQosLimits();
  showMappings();
  showNewcomers();
}
showDeviceRows();
for (const control of $$("[data-key]", deviceForm)) write(control, prefs[deviceMac][control.dataset.key]);
settingsForm(deviceForm, {
  prepare: () => {
    $("#device-band").hidden = byMac(deviceMac).link !== "wifi";
    $("#device-steer-hint").textContent = wifiNow.merge ? "" : "Works only while both bands share one name. With separate names, each device stays on the network it joined.";
  },
  check: state => {
    if (state.schedule && !state.days) return "Pick at least one day for the schedule.";
    if (state.schedule && state.from && state.from === state.to) return "The schedule starts and ends at the same time. Change one of them.";
    return "";
  },
  confirm: (state, before) => before.internet && !state.internet && byMac(deviceMac).self ? {
    title: "Pause the internet on " + state.name + "?",
    body: "You are using it. This console keeps working, but websites stop loading until you turn it back on.",
    action: "Pause internet",
    tone: "btn-danger"
  } : real.deviceConfirm?.(state, before) || null,
  apply: state => {
    const device = byMac(deviceMac);
    Object.assign(prefs[deviceMac], state);
    device.name = state.name;
    device.paused = !state.internet;
    peopleChanged();
  }
});
picker.addEventListener("change", () => pickDevice(picker.value));
$("#device-rows").addEventListener("click", async event => {
  const button = event.target.closest("[data-edit]");
  if (!button || !(await pickDevice(button.dataset.edit))) return;
  $("#device-title").scrollIntoView({behavior: calm.matches ? "auto" : "smooth", block: "start"});
  $("#device-name").focus({preventScroll: true});
});

settingsForm($("#qos-form"), {
  prepare: state => { $("#qos-hint").textContent = qosHints[state.mode]; },
  check: state => state.on && roles.wan2 ? "QoS cannot run alongside dual WAN. Turn off dual WAN in Internet first." : "",
  apply: state => {
    qosOn = state.on;
    showConflicts();
    showQosLimits();
  }
});
function showQosLimits() {
  const rows = real.qosLimits ? real.qosLimits() : known.filter(device => prefs[device.mac].limit).map(device =>
    '<li>' + who(device, !qosOn ? "Waiting for QoS" : 'Active, using <span data-roll="' + device.mac + '">' + Math.min(device.rate?.[0] || 0, Number(prefs[device.mac].down)) + "</span> of " + prefs[device.mac].down + " Mbps") + '<span class="connection addr">' + prefs[device.mac].down + ' / ' + prefs[device.mac].up + ' Mbps</span></li>');
  $("#qos-limits").innerHTML = rows.length ? rows.join("") : '<li class="quiet"><span>No device has a speed limit. Set one in <a href="#settings/devices">Devices</a>.</span></li>';
}
async function speedTest(button, label) {
  if (real.speedTest) return busy(button, label, real.speedTest());
  await busy(button, label, 2000);
  return online() ? speed : null;
}
function showSpeed(result) {
  for (const label of ["Download", "Upload", "Latency"]) rollFrom("speed-facts/" + label, 0);
  $("#speed-facts").hidden = false;
  $("#speed-facts").innerHTML = factRows([["Download", result.down + " Mbps"], ["Upload", result.up + " Mbps"], ...(result.ping == null ? [] : [["Latency", result.ping + " ms"]])]);
}
$("#qos-measure").addEventListener("click", async () => {
  let result;
  try {
    result = await speedTest($("#qos-measure"), "Measuring");
  } catch (error) {
    $("#qos-line-hint").textContent = error.message;
    return;
  }
  if (!result) {
    $("#qos-line-hint").textContent = "No internet on port " + roles.wan + ", so there is nothing to measure.";
    return;
  }
  write($("#qos-down"), String(result.down));
  write($("#qos-up"), String(result.up));
  for (const input of [$("#qos-down"), $("#qos-up")]) setError(input, "");
  recheck($("#qos-form"));
  $("#qos-line-hint").textContent = "Measured at " + timeNow() + ". Save to use these numbers.";
});
$("#speed-run").addEventListener("click", async () => {
  let result;
  try {
    result = await speedTest($("#speed-run"), "Testing");
  } catch (error) {
    return say($("#speed-status"), icon("alert") + escapeHtml(error.message), "bad");
  }
  if (!result) return say($("#speed-status"), icon("alert") + "No internet on port " + roles.wan + ", so there is nothing to test.", "bad");
  showSpeed(result);
  say($("#speed-status"), icon("check") + "Tested at " + timeNow());
});

const vpnList = listCard($("#vpn-list"), {
  items: vpns,
  row: vpn => '<span class="device-icon">' + icon("lock") + '</span><span class="device-name">' + escapeHtml(vpn.name) +
    '<small>' + (vpn === vpnLive ? "Connected for " + since(vpnSince) + " · " : "") + vpn.proto + ' · ' + escapeHtml(vpn.server) + '</small></span>' +
    '<button type="button" class="btn btn-quiet" data-connect="' + vpns.indexOf(vpn) + '">' + (vpn === vpnLive ? "Disconnect" : "Connect") + '</button>',
  label: vpn => "server “" + vpn.name + "”",
  onChange: () => {
    if (vpnLive && !vpns.includes(vpnLive)) {
      vpnLive = null;
      showConflicts();
    }
  }
});
$("#vpn-list").addEventListener("click", async event => {
  const button = event.target.closest("[data-connect]");
  if (!button) return;
  const vpn = vpns[Number(button.dataset.connect)];
  const list = $("#vpn-list");
  const status = $("#vpn-status");
  if (vpn !== vpnLive && roles.wan2) return say(status, icon("alert") + "A VPN cannot run alongside dual WAN. Turn off dual WAN in Internet first.", "bad");
  list.inert = true;
  try {
    if (vpn === vpnLive) {
      await busy(button, "Disconnecting", real.vpnSwitch ? real.vpnSwitch(vpn, false) : 700);
      vpnLive = null;
      say(status, "Disconnected from " + escapeHtml(vpn.name) + " at " + timeNow(), "neutral");
    } else if (!(await busy(button, "Connecting", real.vpnSwitch ? real.vpnSwitch(vpn, true) : wait(1500).then(() => vpn.password !== "wrong")))) {
      say(status, icon("alert") + "Could not connect to " + escapeHtml(vpn.name) + ". Check the server address, user name and password.", "bad");
    } else {
      vpnLive = vpn;
      vpnSince = Date.now();
      say(status, icon("check") + "Connected to " + escapeHtml(vpn.name) + " at " + timeNow());
    }
  } catch (error) {
    say(status, icon("alert") + escapeHtml(error.message), "bad");
  }
  list.inert = false;
  vpnList.render();
  showConflicts();
  $('[data-connect="' + vpns.indexOf(vpn) + '"]', list).focus();
});
addRow($("#vpn-form"), $("#vpn-add"), () => ({
  name: $("#vpn-name").value.trim(),
  proto: pressed($("#vpn-proto")),
  server: $("#vpn-server").value.trim(),
  user: $("#vpn-user").value,
  password: $("#vpn-pass").value
}), vpnList, vpn => "Added “" + vpn.name + "”");
settingsForm($("#smart-form"), {
  prepare: state => {
    $("#smart-hint").textContent = smartHints[state.route];
    real.smartDevices?.(state);
  },
  check: state => state.route === "devices" && !(state.macs || known.some(device => state["via:" + device.mac])) ? "Switch on at least one device, or send everything through the VPN." : "",
  confirm: () => vpnLive ? {title: "Reconnect the VPN?", body: "The new routing starts after the VPN reconnects, which takes a few seconds.", action: "Reconnect"} : null
});

const ruleList = listCard($("#forward-list"), {
  items: rules,
  row: rule => {
    const device = byMac(rule.mac);
    const target = device ? '<span data-name="' + device.mac + '">' + escapeHtml(device.name) + '</span>' : escapeHtml(rule.who);
    return '<span class="device-icon">' + icon(device?.glyph || "devices") + '</span><span class="device-name">' + escapeHtml(rule.name) +
      '<small>' + rule.proto + ' ' + spanText(rule.ext) + ' to ' + target +
      (rule.ext[0] === rule.ext[1] ? ', port ' + rule.port : ', same ports') + '</small></span>';
  },
  label: rule => "rule “" + rule.name + "”"
});
function pickedDevice(select) {
  const device = byMac(select.value);
  const option = select.selectedOptions[0];
  return device ? {name: device.name, mac: device.mac, ip: address(device.host)} : {name: option?.dataset.name || select.value, mac: option?.dataset.mac || "", ip: select.value};
}
function ruleHint() {
  const {name, mac} = pickedDevice($("#rule-device"));
  $("#rule-hint").textContent = !name || reservations.some(item => item.mac.toUpperCase() === mac.toUpperCase()) ? "" : "Reserve an address for " + name + " in Local network, or the rule breaks when its address changes.";
}
segmented($("#rule-proto"), () => { if ($("#rule-ext").value) validate($("#rule-ext")); });
$("#rule-ext").addEventListener("input", () => { if ($("#rule-port").value) validate($("#rule-port")); });
$("#rule-device").addEventListener("change", ruleHint);
ruleHint();
addRow($("#forward-form"), $("#rule-add"), () => {
  const ext = portRange($("#rule-ext").value);
  return {name: $("#rule-name").value.trim(), proto: pressed($("#rule-proto")), ext, mac: $("#rule-device").value, port: Number($("#rule-port").value) || ext[0]};
}, ruleList, rule => "Added rule “" + rule.name + "”");
const triggerList = listCard($("#trigger-list"), {
  items: triggers,
  row: item => '<span class="device-icon">' + icon("port") + '</span><span class="device-name">' + escapeHtml(item.name) +
    '<small>' + item.proto + ' ' + item.trigger + ' opens ' + spanText(item.open) + '</small></span>',
  label: item => "trigger “" + item.name + "”"
});
addRow($("#trigger-form"), $("#trigger-add"), () => ({
  name: $("#trigger-name").value.trim(),
  proto: pressed($("#trigger-proto")),
  trigger: Number($("#trigger-port").value),
  open: portRange($("#trigger-open").value)
}), triggerList, item => "Added trigger “" + item.name + "”");

function showMappings() {
  const rows = real.mappings ? real.mappings() : mappings.filter(mapping => connected().some(device => device.mac === mapping.mac)).map(mapping =>
    '<li>' + who(byMac(mapping.mac), mapping.app) + '<span class="connection addr">' + mapping.proto + ' ' + mapping.port + '</span></li>');
  $("#upnp-box").hidden = !upnpOn;
  $("#upnp-list").innerHTML = rows.length ? rows.join("") : '<li class="quiet">No app has opened a port.</li>';
}
showMappings();
settingsForm($("#upnp-form"), {
  confirm: state => state.on ? null : {title: "Turn off UPnP?", body: "Ports that apps opened close right away. Game consoles and video calls may stop taking incoming connections.", action: "Turn off UPnP"},
  apply: state => {
    upnpOn = state.on;
    showMappings();
  }
});
settingsForm($("#dmz-form"), {
  confirm: (state, before) => {
    if (!state.on || before.on && state.device === before.device) return null;
    const {name, ip} = pickedDevice($("#dmz-device"));
    return {title: "Expose " + name + " to the internet?", body: "Every connection that no forwarding rule covers goes straight to " + ip + ".", action: "Expose device", tone: "btn-danger"};
  }
});
function showAddresses() {
  for (const span of $$("[data-prefix]")) span.textContent = prefixOf(lanIp);
  if (real.fillPickers) real.fillPickers();
  else for (const select of [$("#dmz-device"), $("#rule-device")]) {
    const value = select.value;
    select.innerHTML = deviceOptions(listed());
    select.value = value;
  }
  reserveList.render();
  ruleList.render();
  ruleHint();
  showDeviceRows();
}

const adminForm = $("#admin-form");
adminForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!validForm(adminForm)) return;
  try {
    await busy($("#admin-save"), "Saving", real.changePassword ? real.changePassword($("#admin-current").value, $("#admin-new").value) : 900);
  } catch (error) {
    if (!error.field) return say($("#admin-status"), icon("alert") + escapeHtml(error.message), "bad");
    setError($(error.field), error.message, true);
    return $(error.field).focus();
  }
  adminForm.reset();
  for (const input of $$("input", adminForm)) setError(input, "");
  say($("#admin-status"), icon("check") + "Changed at " + timeNow());
});
adminForm.addEventListener("input", () => say($("#admin-status"), ""));
function applyAccess() {
  blocked = real.blocked ? real.blocked() : new Set(wifiDevices.filter(device => accessNow.mode === "block" ? accessNow["block:" + device.mac] : accessNow.mode === "allow" && !accessNow["allow:" + device.mac]).map(device => device.mac));
  renderWireless();
  showDevices();
  showUsage();
  showMappings();
  showDeviceRows();
  showNewcomers();
}
accessNow = settingsForm($("#access-form"), {
  prepare: state => {
    $("#access-hint").textContent = accessHints[state.mode];
    real.joinSync?.(state);
  },
  check: state => {
    if (real.joinProblem) return real.joinProblem(state);
    if (state.mode === "block" && state["block:" + thisDevice.mac]) return "You are using " + thisDevice.name + ". Blocking it cuts this console off.";
    if (state.mode === "allow" && !state["allow:" + thisDevice.mac]) return "Keep " + thisDevice.name + " allowed. You are using it, and it would lose Wi-Fi.";
    return "";
  },
  confirm: state => state.mode === "anyone" ? null : {title: "Apply the access list?", body: "Devices that are not allowed drop off Wi-Fi right away, even if they know the password.", action: "Apply list"},
  apply: state => {
    accessNow = state;
    applyAccess();
  }
});

firewallNow = settingsForm($("#firewall-form"), {
  apply: state => { firewallNow = state; },
  confirm: (state, before) => before.spi && !state.spi ? {
    title: "Turn off stateful inspection?",
    body: "Forged and stray packets from the internet reach your devices. NAT still blocks new connections that no rule opens.",
    action: "Turn off SPI",
    tone: "btn-danger"
  } : null
});
function showNewcomers() {
  const routed = mode() === "router";
  rerender($("#newcomer-list"), newcomers.map(({mac, seen}) => {
    const device = byMac(mac);
    const shut = isBlocked(device);
    return '<li>' + who(device, "First joined " + seen + " · " + (shut ? "Blocked from Wi-Fi" : device.via) + " · " + mac) + '<div class="actions">' +
      '<button type="button" class="btn btn-quiet" data-known="' + mac + '"' + labelled("It's mine,", device) + '>It\'s mine</button>' +
      (routed && !shut ? '<button type="button" class="btn btn-risky" data-block="' + mac + '"' + labelled("Block", device) + '>Block</button>' : '') + '</div></li>';
  }).join(""));
  $("#newcomer-list").nextElementSibling.hidden = newcomers.length > 0;
}
$("#newcomer-list").addEventListener("click", async event => {
  const button = event.target.closest("[data-known], [data-block]");
  if (!button) return;
  const mac = button.dataset.known || button.dataset.block;
  const device = byMac(mac);
  const status = $("#newcomers-status");
  if (button.dataset.block) {
    const confirmed = await confirmDialog({
      title: "Block " + device.name + " from Wi-Fi?",
      body: "It drops off right away and cannot join again, even with the password. You can let it back in under Who can join Wi-Fi.",
      action: "Block device",
      tone: "btn-danger"
    });
    if (!confirmed) return;
    const values = accessNow.mode === "allow" ? {["allow:" + mac]: false} : {mode: "block", ["block:" + mac]: true};
    accessNow = {...accessNow, ...values};
    rebase($("#access-form"), values);
    applyAccess();
    say(status, icon("check") + "Blocked " + escapeHtml(device.name) + " at " + timeNow());
    $('[data-known="' + mac + '"]').focus();
    return;
  }
  const index = newcomers.findIndex(item => item.mac === mac);
  const [item] = newcomers.splice(index, 1);
  showNewcomers();
  showDevices();
  say(status, "Marked " + escapeHtml(device.name) + ' as yours. <button type="button" class="undo">Undo</button>', "neutral");
  const undo = $(".undo", status);
  undo.addEventListener("click", () => {
    newcomers.splice(index, 0, item);
    showNewcomers();
    showDevices();
    say(status, icon("check") + "Back in the list: " + escapeHtml(device.name));
    $('[data-known="' + mac + '"]').focus();
  });
  const next = $("#newcomer-list").children[index] || $("#newcomer-list").lastElementChild;
  (next ? $("button", next) : undo).focus();
});
const adminGate = password => real.verifyAdmin ? real.verifyAdmin(password) : wait(700).then(() => {
  if (password === "wrong") throw new Error(BAD_PASSWORD);
});
const dangerous = (title, body, action) => confirmDialog({title, body, action, tone: "btn-danger", verify: adminGate});
const FIRMWARE_RISK = "New firmware removes this English interface and may close root SSH for good.";
function offerUpdate(version) {
  $("#fw-version").textContent = version;
  $("#fw-offer").hidden = !version;
}
$("#fw-check").addEventListener("click", () => attempt($("#fw-check"), "Checking", $("#fw-status"), real.checkFirmware || (async () => {
  await wait(1300);
  offerUpdate("1.1.96");
  return "Version 1.1.96 is available, checked";
})));
$("#fw-install").addEventListener("click", async () => {
  const version = $("#fw-version").textContent;
  if (!(await dangerous("Install MiWiFi " + version + "?", "The router downloads it from Xiaomi, installs it and restarts. The network is down for up to 10 minutes. " + FIRMWARE_RISK, "Install firmware"))) return;
  if (real.installUpdate) return attempt($("#fw-install"), "Installing", $("#danger-status"), () => real.installUpdate(version));
  await busy($("#fw-install"), "Installing", 1500);
  say($("#danger-status"), escapeHtml("Demo: MiWiFi " + version + " was not installed."), "neutral");
});
$("#auto-update").addEventListener("change", async event => {
  const toggle = event.currentTarget;
  const on = isOn(toggle);
  const status = $("#danger-status");
  if (on && !(await dangerous("Turn on automatic updates?", "Xiaomi installs new firmware overnight without asking. " + FIRMWARE_RISK, "Turn on"))) return toggle.setAttribute("aria-checked", "false");
  toggle.disabled = true;
  toggle.setAttribute("aria-busy", "true");
  try {
    await (real.autoUpdate ? real.autoUpdate(on) : wait(600));
    say(status, icon("check") + "Automatic updates " + (on ? "on" : "off") + " at " + timeNow());
  } catch (error) {
    toggle.setAttribute("aria-checked", String(!on));
    say(status, icon("alert") + escapeHtml(error.message), "bad");
  } finally {
    toggle.disabled = false;
    toggle.removeAttribute("aria-busy");
  }
});
function pickFile(button, input, onFile) {
  button.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const [file] = input.files;
    input.value = "";
    if (file) onFile(file);
  });
}
pickFile($("#fw-pick"), $("#fw-file"), async file => {
  const name = "“" + file.name + "”";
  const status = $("#danger-status");
  if (!/\.bin$/i.test(file.name)) return say(status, icon("alert") + escapeHtml(name + " is not a firmware file. Choose the .bin file for the RD08."), "bad");
  if (!(await dangerous("Install " + name + "?", "The router installs it and restarts. The network is down for up to 10 minutes. Do not unplug it. " + FIRMWARE_RISK, "Install firmware"))) return;
  if (real.installFile) return attempt($("#fw-pick"), "Installing", status, () => real.installFile(file));
  await busy($("#fw-pick"), "Installing", 2000);
  say(status, escapeHtml("Demo: " + name + " was not installed."), "neutral");
});
function diagSteps() {
  const offline = "The main router has no internet. Check its connection, or restart it.";
  const leased = !feed || Boolean(feed.uplink.ip);
  const lease = ["Address from the main router", leased ? "" : "The main router gave this router no address. Restart the main router, or check that it hands out addresses (DHCP)."];
  if (mode() === "ap") return [
    ["Cable to the main router", linkUp() ? "" : "No cable. Plug a cable from a LAN port on the main router into any port on this router."],
    lease,
    ["Internet reachable", online() ? "" : offline]
  ];
  if (mode() === "repeater") return [
    ["Signal from " + uplink.network, linkUp() ? "" : uplink.network + " cannot be found. Check that the main router is on and within range, or choose another network in Internet.",
      weak() ? "Weak signal, " + dbm(uplink.signal) + ". Moving this router closer to the main router speeds it up." : ""],
    lease,
    ["Internet reachable", online() ? "" : offline]
  ];
  const cable = cables[roles.wan - 1];
  return [
    ["Cable in port " + roles.wan, cable ? "" : "No cable. Plug in the cable from your provider, or pick another internet port in Ethernet ports."],
    ["Address from the provider", !cable?.modem ? "Port " + roles.wan + " leads to " + peerOf(cable) + ", not to a modem. Pick the port with the provider's cable in Ethernet ports." : leased ? "" : "The provider gave no address. Restart the modem, or check the sign-in details in Internet."],
    ["Internet reachable", online() ? "" : "The provider's network does not reach the internet. Restart the modem, or call the provider."]
  ];
}
$("#diag-run").addEventListener("click", async () => {
  if (feed) await poll();
  const steps = diagSteps();
  const list = $("#diag-steps");
  list.hidden = false;
  list.innerHTML = steps.map(([label]) => '<li><span></span><span>' + label + '</span></li>').join("");
  say($("#diag-status"), "");
  let failed = false;
  await busy($("#diag-run"), "Checking", (async () => {
    for (const [i, item] of $$("li", list).entries()) {
      if (failed) {
        item.lastElementChild.insertAdjacentHTML("beforeend", "<small>Skipped</small>");
        continue;
      }
      item.dataset.state = "active";
      item.firstElementChild.innerHTML = '<span class="spinner"></span>';
      await wait(700);
      const [, problem, note] = steps[i];
      item.dataset.state = problem ? "bad" : "done";
      item.firstElementChild.innerHTML = icon(problem ? "alert" : "check");
      if (problem || note) item.lastElementChild.insertAdjacentHTML("beforeend", "<small>" + escapeHtml(problem || note) + "</small>");
      failed ||= Boolean(problem);
    }
  })());
  const noted = steps.some(step => step[2]);
  say($("#diag-status"), failed ? icon("alert") + "Found a problem at " + timeNow() : noted ? icon("alert") + "Works with a weak signal, checked at " + timeNow() : icon("check") + "No problems at " + timeNow(), failed ? "bad" : noted ? "neutral" : "");
});
function healthFindings() {
  const found = [];
  const add = (state, title, detail, action, source) => found.push({state, title, detail, action, source});
  const steps = diagSteps();
  const problem = steps.find(step => step[1]);
  const note = steps.find(step => step[2]);
  const link = {router: "Internet connection", ap: "Connection to the main router", repeater: "Link to " + uplink.network}[mode()];
  const fine = {router: "Works through port " + roles.wan + ".", ap: "Works through the main router.", repeater: "Strong signal, " + dbm(uplink.signal) + "."}[mode()];
  add(problem ? "bad" : note ? "warn" : "ok", link, problem ? problem[1] : note ? note[2] : fine, problem || note ? ["Check the connection", "system", "#diag-run"] : null);
  add(...real.firmware?.() || ["ok", "Firmware", "MiWiFi 1.1.26, the latest version."]);
  const crowded = ["ch24", "ch5"].map(airtime).filter(band => !band.off && !band.locked && band.best !== band.current && band.load - band.quietest >= 30);
  if (crowded.length) add("warn", "Busy Wi-Fi channels", crowded.map(band => band.band + " channel " + band.current + " is " + band.load + "% busy, channel " + band.best + " is at " + band.quietest + "%.").join(" "), ["Scan channels", "wifi", "#scan-run"]);
  else add("ok", "Wi-Fi channels", "Every band is on a quiet channel or follows the main router.");
  if (wifiNow.security === "wpa2") add("warn", "Wi-Fi uses WPA2 only", "WPA2/WPA3 keeps older devices working and protects the rest better.", ["Open Wi-Fi", "wifi", '#security [aria-pressed="true"]']);
  else add("ok", "Wi-Fi security", wifiNow.security === "wpa3" ? "WPA3." : "WPA2/WPA3.");
  if (mode() === "router") {
    const wall = "#firewall-form";
    if (!firewallNow.spi) add("bad", "Stateful inspection is off", "Stray packets from the internet reach your devices.", ["Open firewall", "security", '#firewall-form [data-key="spi"]'], wall);
    else if (!firewallNow.arp) add("warn", "Gateway spoofing protection is off", "Turn it on to cut off a device that poses as this router.", ["Open firewall", "security", '#firewall-form [data-key="arp"]'], wall);
    else add("ok", "Firewall", "Stateful inspection and gateway spoofing protection are on.", null, wall);
  }
  if (newcomers.length) add("warn", plural(newcomers.length, "new device") + " this week", newcomers.map(item => byMac(item.mac).name).join(" and ") + " joined for the first time. Check that you know " + (newcomers.length === 1 ? "it." : "them."), ["Review devices", "security", "#newcomer-list button"], "#newcomer-list");
  else add("ok", "New devices", "None this week.", null, "#newcomer-list");
  if (mode() === "router" && meshNodes.length) {
    if (backhaul === "wired") add("warn", plural(meshNodes.length, "mesh node") + " offline", "Backhaul is set to Cable, and " + meshNodes.map(node => node.name).join(" and ") + " has no cable to this router.", ["Open mesh", "mesh", '#backhaul-form [aria-pressed="true"]'], "#mesh-list");
    else add("ok", "Mesh", plural(meshNodes.length, "node") + " online.", null, "#mesh-list");
  }
  const [cpu, memory, heat] = gauges.map(gauge => gauge.value);
  add(heat < 75 && memory < 85 ? "ok" : "warn", "Hardware", heat + " °C, memory " + memory + "% used, CPU " + cpu + "%.");
  const rank = {bad: 0, warn: 1, ok: 2};
  return found.filter(item => !item.source || !real.trusts || real.trusts(item.source)).sort((a, b) => rank[a.state] - rank[b.state]);
}
function showHealth() {
  const found = healthFindings();
  const bad = found.filter(item => item.state === "bad").length;
  const warn = found.filter(item => item.state === "warn").length;
  $("#health-list").innerHTML = found.map(({state, title, detail, action}) =>
    '<li data-state="' + state + '"><span class="device-icon">' + icon(state === "ok" ? "check" : "alert") + '</span><span class="device-name"><span class="sr-only">' + {ok: "Fine", warn: "Worth a look", bad: "Problem"}[state] + ': </span>' + escapeHtml(title) + '<small>' + escapeHtml(detail) + '</small></span>' +
    (action ? '<a class="btn btn-quiet" href="#settings/' + action[1] + '" data-jump="' + escapeHtml(action[2]) + '">' + action[0] + '</a>' : '') + '</li>'
  ).join("");
  $("#health-list").hidden = false;
  const summary = [bad && plural(bad, "problem"), warn && warn + " to check"].filter(Boolean).join(", ") || "All good";
  say($("#health-status"), icon(bad || warn ? "alert" : "check") + summary, bad ? "bad" : warn ? "neutral" : "");
}
function jump(section, selector) {
  const land = () => {
    const target = $(selector);
    target.scrollIntoView({behavior: calm.matches ? "auto" : "smooth", block: "center"});
    target.focus({preventScroll: true});
  };
  if (location.hash === "#settings/" + section) return land();
  window.addEventListener("hashchange", () => requestAnimationFrame(land), {once: true});
  location.hash = "#settings/" + section;
}
$("#health-run").addEventListener("click", async () => {
  try {
    await busy($("#health-run"), "Checking", real.health ? real.health() : 1500);
  } catch (error) {
    say($("#health-status"), icon("alert") + escapeHtml(error.message), "bad");
    return;
  }
  $("#health-run").textContent = "Check again";
  showHealth();
});
document.addEventListener("click", event => {
  const link = event.target.closest("a[data-jump]");
  if (!link) return;
  event.preventDefault();
  jump(link.getAttribute("href").split("/")[1], link.dataset.jump);
});
window.addEventListener("hashchange", () => {
  if (location.hash === "#settings/system" && !$("#health-list").hidden) showHealth();
});
$("#backup-save").addEventListener("click", async () => {
  if (real.backup) return attempt($("#backup-save"), "Preparing", $("#backup-status"), real.backup);
  await busy($("#backup-save"), "Preparing", 900);
  say($("#backup-status"), icon("check") + "Backup ready at " + timeNow() + ". The demo does not download files.");
});
$("#log-upload").addEventListener("click", async () => {
  if (real.sendLog) return attempt($("#log-upload"), "Sending", $("#backup-status"), real.sendLog);
  await busy($("#log-upload"), "Sending", 1100);
  say($("#backup-status"), "Demo: the log was not sent.", "neutral");
});
pickFile($("#backup-pick"), $("#backup-file"), async file => {
  const confirmed = await confirmDialog({
    title: "Restore settings from “" + file.name + "”?",
    body: "Every setting is replaced and the router restarts. The network drops for about 2 minutes.",
    action: "Restore",
    tone: "btn-danger"
  });
  if (!confirmed) return;
  if (real.restore) return attempt($("#backup-pick"), "Restoring", $("#backup-status"), () => real.restore(file));
  await busy($("#backup-pick"), "Restoring", 1500);
  say($("#backup-status"), "Demo: nothing was restored.", "neutral");
});
settingsForm($("#time-form"));
const LIGHT_RULES = [
  {event: "firmware", name: "Installing firmware", note: "New firmware is being written. Keep the router plugged in.", color: "orange", rhythm: "fast"},
  {event: "uplink", name: "Not connected", note: "The cable or Wi-Fi link this router gets the internet through is down.", color: "orange", rhythm: "steady"},
  {event: "internet", name: "No internet", note: "Linked, but the internet doesn't answer.", color: "orange", rhythm: "slow"},
  {event: "signal", name: "Weak signal", note: "Repeater mode: the main router comes in weaker than −70 dBm.", color: "both", rhythm: "double", traffic: true},
  {event: "device", name: "Device connects", note: "Flashes 3 times when a phone or laptop joins, then goes back.", color: "white", rhythm: "flash"},
  {event: "normal", name: "Connected", note: "Everything works. Off keeps the light dark until something goes wrong.", color: "white", rhythm: "steady", traffic: true}
];
const LIGHT_COLORS = {white: "White", orange: "Orange", both: "Both"};
const RHYTHMS = {steady: "Steady", slow: "Slow blink", fast: "Fast blink", double: "Double flash", traffic: "With traffic"};
const lightsForm = $("#lights-form");
$("#light-rules").innerHTML = LIGHT_RULES.map(({event, name, note, color, rhythm, traffic}) =>
  '<li data-event="' + event + '"><div class="toggle"><span class="led" aria-hidden="true"></span>' +
  '<span class="toggle-text"><span class="rule-name"><strong id="light-' + event + '">' + name + '</strong><span class="tag now" hidden>Now</span></span><small>' + note + '</small></span>' +
  '<button type="button" class="switch" role="switch" aria-checked="true" aria-labelledby="light-' + event + '" data-key="' + event + 'On"></button></div>' +
  '<div class="rule-look" data-when="' + event + 'On">' +
  '<div class="seg" role="group" aria-label="Color for ' + name + '" data-key="' + event + 'Color">' +
  Object.entries(LIGHT_COLORS).map(([value, label]) => '<button type="button" aria-pressed="' + (value === color) + '" data-value="' + value + '">' + label + '</button>').join("") + '</div>' +
  (event === "device" ? "" : '<div class="pick"><select class="input" aria-label="Rhythm for ' + name + '" data-key="' + event + 'Rhythm">' +
    Object.entries(RHYTHMS).filter(([value]) => traffic || value !== "traffic").map(([value, label]) => '<option value="' + value + '"' + (value === rhythm ? " selected" : "") + '>' + label + '</option>').join("") + '</select></div>') +
  '<button type="button" class="btn btn-quiet" data-try aria-label="Try ' + name + ' on the router">Try</button></div></li>').join("");
bindFields($("#light-rules"));
const lightLook = (state, event) => [state[event + "Color"] ?? "white", event === "device" ? "flash" : state[event + "Rhythm"] ?? "steady"];
settingsForm(lightsForm, {prepare: state => {
  for (const {event} of LIGHT_RULES) {
    const led = $('[data-event="' + event + '"] .led', lightsForm);
    const [color, rhythm] = lightLook(state, event);
    Object.assign(led.dataset, state[event + "On"] ? {color, rhythm} : {color: "", rhythm: ""});
  }
}});
function showLightNow(event) {
  for (const tag of $$(".now", lightsForm)) tag.hidden = tag.closest("[data-event]").dataset.event !== event;
}
showLightNow("normal");
for (const button of $$("[data-try]", lightsForm)) {
  button.addEventListener("click", async () => {
    const {event} = button.closest("[data-event]").dataset;
    const status = $(".card-head .status", lightsForm.closest(".card"));
    const name = $("#light-" + event).textContent;
    const state = Object.fromEntries($$("[data-key]", lightsForm).map(control => [control.dataset.key, read(control)]));
    try {
      await busy(button, "Showing", real.tryLight ? real.tryLight(event, ...lightLook(state, event)) : 800);
      say(status, real.tryLight ? icon("check") + escapeHtml(name + " is on the router's light for 5 seconds") : "Demo: the router's light stays as it is.", real.tryLight ? "" : "neutral");
    } catch (error) {
      say(status, icon("alert") + escapeHtml(error.message), "bad");
    }
  });
}
settingsForm($("#home-form"));
$("#restart").addEventListener("click", async () => {
  const confirmed = await confirmDialog({
    title: "Restart the router?",
    body: "Wi-Fi and wired connections drop for about 2 minutes, and everyone signs in again afterwards.",
    action: "Restart"
  });
  if (!confirmed) return;
  if (real.restart) return attempt($("#restart"), "Restarting", $("#time-status"), real.restart);
  await busy($("#restart"), "Restarting", 1500);
  say($("#time-status"), icon("check") + "Back online at " + timeNow());
  bootedAt(Date.now() - 60000);
});
$("#start-over").addEventListener("click", async () => {
  const confirmed = await dangerous("Start over with setup?", "This erases the Wi-Fi names and passwords, the admin password and every other setting, then restarts the router into setup. This English interface and root SSH stay. Every device drops off until you finish setup over the router's own Wi-Fi.", "Start over");
  if (!confirmed) return;
  if (!real.startOver) return location.assign("setup.html");
  try {
    await busy($("#start-over"), "Starting over", real.startOver());
  } catch (error) {
    say($("#danger-status"), icon("alert") + escapeHtml(error.message), "bad");
  }
});
$("#reset").addEventListener("click", async () => {
  const confirmed = await dangerous("Reset to factory defaults?", "This erases the Wi-Fi names and passwords, the admin password, this English interface and root SSH access. You set the router up again from the start over its own Wi-Fi.", "Reset router");
  if (!confirmed) return;
  if (!real.reset) return location.assign("setup.html");
  try {
    await busy($("#reset"), "Resetting", real.reset());
  } catch (error) {
    say($("#danger-status"), icon("alert") + escapeHtml(error.message), "bad");
  }
});

const modeTexts = {
  router: ["Main router", "Connects to the internet, hands out addresses and runs the firewall."],
  ap: ["Access point over cable", "Adds Wi-Fi to the main router's network over a cable. The main router hands out addresses and runs the firewall."],
  repeater: ["Wireless repeater", "Repeats the main router's Wi-Fi without a cable. The main router hands out addresses and runs the firewall."]
};
const devicesLead = $("#devices-lead").textContent;
const setRadio = values => {
  radioNow = {...radioNow, ...values};
  rebase($("#radio-form"), values);
};
let channelsBefore = null;
function lockChannels() {
  if (channelsBefore) setRadio(channelsBefore);
  channelsBefore = null;
  for (const select of [$("#ch24"), $("#ch5")]) {
    select.disabled = false;
    $(".hint", select.closest(".field")).textContent = "";
  }
  if (mode() !== "repeater") return;
  const select = uplink.band === "5 GHz" ? $("#ch5") : $("#ch24");
  channelsBefore = {[select.dataset.key]: select.value};
  setRadio({[select.dataset.key]: String(uplink.channel)});
  select.disabled = true;
  $(".hint", select.closest(".field")).textContent = "Follows " + uplink.network + ", the network this router repeats.";
}
function showLink() {
  showUplinkState($("#link-state"));
  const problem = uplinkProblem(false);
  $("#link-problem").hidden = !problem;
  $("#link-problem p").innerHTML = problem;
  $("#link-facts").innerHTML = factRows(uplinkFacts());
}
function showMode() {
  const kind = mode();
  for (const box of $$("[data-modes]")) box.hidden = !box.dataset.modes.split(" ").includes(kind);
  $("#scenario").value = scenario;
  [$("#mode-name").textContent, $("#mode-text").textContent] = modeTexts[kind];
  $("#devices-lead").textContent = kind === "router" ? devicesLead : "Every device on this router's Wi-Fi and ports. In this mode the main router handles pausing, speed limits and schedules.";
  closeLink(false);
  lockChannels();
  rescan();
  showNewcomers();
  if (!$("#health-list").hidden) showHealth();
  showLink();
  showAddresses();
  showInternet();
  renderWireless();
  showView();
}
$("#scenario").addEventListener("change", async () => {
  const scenarioPick = $("#scenario");
  const key = scenarioPick.value;
  if (dirty.size) {
    scenarioPick.value = scenario;
    const confirmed = await confirmDialog({title: "Switch to " + scenarios[key].name + "?", body: "The demo drops the changes you have not saved in Settings.", action: "Switch"});
    if (!confirmed) return;
    for (const form of [...dirty]) $("[data-discard]", form).click();
  }
  useScenario(key);
  showMode();
  try {
    history.replaceState(null, "", (key === "router" ? location.pathname : "?demo=" + key) + location.hash);
  } catch {}
});

const nearbyNets = [homeNet, {network: "Home", band: "2.4 GHz", channel: 6, signal: -41, rate: 344}, {network: "Corner Cafe", band: "2.4 GHz", channel: 11, signal: -81, rate: 29}];
let shownNets = nearbyNets;
const linkForm = $("#link-form");
const linkStep = $("#link-step");
let linkRun = 0;
function closeLink(focus = true) {
  linkRun++;
  $("#link-pick").hidden = true;
  $("#link-change").disabled = false;
  if (focus) $("#link-change").focus();
}
const netChoice = (value, glyph, name, detail) =>
  '<label class="choice"><input type="radio" name="link-net" value="' + value + '"' + (value === "0" ? " checked" : "") + '><span class="device-icon">' + icon(glyph) + '</span><span><strong>' + escapeHtml(name) + '</strong><small>' + escapeHtml(detail) + '</small></span></label>';
const pickNet = () => {
  const choice = $('[name="link-net"]:checked').value;
  $("#link-name-field").hidden = choice !== "manual";
  $("#link-pass").closest(".field").hidden = Boolean(shownNets[choice]?.open);
};
async function linkSearch() {
  const run = ++linkRun;
  $("#link-pick").hidden = false;
  $("#link-change").disabled = true;
  $("#link-cancel").disabled = false;
  linkForm.hidden = true;
  $("#link-pick-title").focus();
  linkStep.innerHTML = '<p class="detect" role="status"><span class="spinner"></span>Looking for Wi-Fi networks</p>';
  let nets;
  try {
    nets = real.networks ? await real.networks() : (await wait(1400), nearbyNets);
  } catch (error) {
    if (run === linkRun) linkStep.innerHTML = '<div class="callout">' + icon("alert") + '<p>' + escapeHtml(error.message) + ' <button type="button" class="undo" data-retry>Try again</button></p></div>';
    return;
  }
  if (run !== linkRun) return;
  shownNets = nets;
  const current = linkUp() ? uplink.network : "";
  $("#link-nets").innerHTML = nets.map((net, i) => netChoice(String(i), "wifi", net.network, net.band + ", " + quality(net.signal) + " signal" + (net.open ? ", no password" : "") + (net.network === current && net.band === uplink.band ? " · Connected now" : ""))).join("") +
    netChoice("manual", "add", "Enter the name manually", "For a network that hides its name");
  linkStep.innerHTML = '<p class="detect" role="status">' + icon("check") + "Found " + plural(nets.length, "network") + ".</p>";
  for (const input of $$("input.input", linkForm)) {
    input.value = "";
    setError(input, "");
  }
  pickNet();
  linkForm.hidden = false;
}
$("#link-nets").addEventListener("change", pickNet);
linkStep.addEventListener("click", event => { if (event.target.closest("[data-retry]")) linkSearch(); });
$("#link-change").addEventListener("click", linkSearch);
$("#link-cancel").addEventListener("click", () => closeLink());
linkForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!validForm(linkForm)) return;
  const choice = $('[name="link-net"]:checked').value;
  const net = choice === "manual" ? {network: $("#link-name").value.trim(), band: "5 GHz", channel: 36, signal: -52, rate: 960} : shownNets[Number(choice)];
  const password = $("#link-pass").value;
  const copy = isOn($("#link-copy"));
  linkForm.hidden = true;
  $("#link-cancel").disabled = true;
  linkStep.innerHTML = '<ul class="tasks">' + ["Joining " + net.network, "Getting an address from the main router", "Checking the internet"].map(task => '<li><span></span><span>' + escapeHtml(task) + '</span></li>').join("") + '</ul>';
  const step = (i, state, note) => {
    const item = $$("li", linkStep)[i];
    item.dataset.state = state;
    item.firstElementChild.innerHTML = state === "active" ? '<span class="spinner"></span>' : icon(state === "bad" ? "alert" : "check");
    if (note) item.lastElementChild.insertAdjacentHTML("beforeend", "<small>" + escapeHtml(note) + "</small>");
  };
  const refuse = message => {
    const field = $("#link-pass").closest(".field");
    step(0, "bad", field.hidden && message);
    $("#link-cancel").disabled = false;
    linkForm.hidden = false;
    if (field.hidden) return;
    setError($("#link-pass"), message, true);
    $("#link-pass").focus();
  };
  if (real.join) return real.join(net, password, copy, step).catch(error => refuse(error.message));
  for (const i of [0, 1, 2]) {
    step(i, "active");
    await wait(800);
    if (!i && password === "wrong") return refuse("“" + net.network + "” did not accept this password. Check it and try again.");
    step(i, "done");
  }
  useScenario(net.signal < -70 ? "repeater-weak" : "repeater", net);
  if (copy) {
    wifiNow = {...wifiNow, merge: true, ssid: net.network, password};
    rebase($("#wifi-form"), {merge: true, ssid: net.network, password});
  }
  showMode();
  $("#link-change").focus();
  say($("#link-status"), icon("check") + "Connected to " + escapeHtml(net.network) + " at " + timeNow() + (copy ? ". Wi-Fi now uses the same name and password." : ""));
});

const apDefault = {...apNet};
settingsForm($("#lan-ap-form"), {
  prepare: state => {
    $("#lan-ap-hint").textContent = state.type === "auto" ? "The main router picks the address. If it changes, find this router in the main router's device list." : "Pick an address outside the main router's address range, so no other device gets it.";
  },
  check: state => {
    if (state.type !== "static" || !isIpv4(state.ip) || !isIpv4(state.gateway)) return "";
    if (state.ip === state.gateway) return "This router cannot take the main router's address. Pick another one.";
    return prefixOf(state.ip) === prefixOf(state.gateway) ? "" : "Put the address and the gateway in the same network, like 192.168.1.10 and 192.168.1.1.";
  },
  confirm: () => ({title: "Change this router's address?", body: "This console reloads at the new address, and devices on this router drop off for a few seconds.", action: "Apply"}),
  apply: state => {
    apNet = state.type === "static" ? {ip: state.ip, gateway: state.gateway} : {...apDefault};
    showLink();
    showAddresses();
    showPorts();
  }
});

onPresence.push((kind, device) => {
  if (kind === "join") {
    const rows = $$('[data-for="' + device.mac + '"]', $("#settings-panel")).map(control => control.closest("li"));
    for (const item of rows) item.hidden = false;
    for (const form of new Set(rows.map(item => item.closest("form")).filter(Boolean))) rebase(form, {});
    showAddresses();
    fillReserveForm();
  }
  renderWireless();
  showDeviceRows();
  showNewcomers();
  showQosLimits();
  if (location.hash === "#settings/system") showHealth();
});
onTick.push(() => {
  for (const span of $$("[data-mesh-rate]")) span.textContent = 1150 + Math.round(Math.random() * 120);
  if (qosOn && !vpnLive) showQosLimits();
  if (feed || (simulated && mode() === "repeater")) showLink();
  if (feed) renderWireless();
});
onMode.push(showMode);
showMode();
showConflicts();
showQosLimits();
window.addEventListener("beforeunload", event => {
  if (dirty.size) event.preventDefault();
});
