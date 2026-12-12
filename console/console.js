"use strict";

const TICK = 2000;
const params = new URLSearchParams(location.search);
let feed = null;
let latest = Math.floor(Date.now() / 60000);
const clock = minute => new Date((latest - 1440 + minute) * 60000).toTimeString().slice(0, 5);
const sampleAt = stamp => {
  const date = new Date(stamp * 60000);
  const hour = date.getHours() + date.getMinutes() / 60;
  const near = (peak, width) => {
    const gap = Math.abs(hour - peak);
    return Math.exp(-((Math.min(gap, 24 - gap) / width) ** 2));
  };
  const level = 0.3 + 0.7 * near(21, 3) + 0.45 * near(14, 4);
  const wave = 0.5 + 0.5 * Math.sin(stamp / 7.8);
  const burst = Math.max(0, Math.sin(stamp / 2.95));
  return [
    Math.round(12 + level * (100 + 70 * wave + 35 * Math.sin(stamp / 28) + 70 * burst + 5 * Math.sin(stamp * 2))),
    Math.round(4 + level * (26 + 13 * wave + 5 * Math.sin(stamp / 3.9) + 15 * burst))
  ];
};
const day = Array.from({length: 1441}, (_, minute) => sampleAt(latest - 1440 + minute));
const ranges = {
  live: {minutes: 2, label: "last 2 minutes"},
  "1h": {minutes: 60, label: "last hour"},
  "6h": {minutes: 360, label: "last 6 hours"},
  "24h": {minutes: 1440, label: "last 24 hours"}
};

const devices = [
  {name: "Studio laptop", glyph: "laptop", link: "wifi", via: "5 GHz", band: "band5", host: 23, mac: "00:00:5E:00:53:1A", self: true, share: [.64, .66]},
  {name: "Desk display", glyph: "display", link: "wired", via: "Ethernet", host: 20, mac: "00:00:5E:00:53:2B", share: [.27, .22]},
  {name: "Pocket phone", glyph: "phone", link: "wifi", via: "5 GHz", band: "band5", host: 31, mac: "00:00:5E:00:53:3C", share: [.07, .08]},
  {name: "android-7f3c", glyph: "phone", link: "wifi", via: "2.4 GHz", band: "band24", host: 61, mac: "00:00:5E:00:53:8B", share: [.01, .02]},
  {name: "Kitchen speaker", glyph: "speaker", link: "wifi", via: "2.4 GHz", band: "band24", host: 44, mac: "00:00:5E:00:53:4D", share: [.02, .04]},
  {name: "DESKTOP-4K2L9QF", glyph: "laptop", link: "wifi", via: "5 GHz", band: "band5", host: 73, mac: "00:00:5E:00:53:9D", share: [.05, .04], pending: true}
];
const known = [...devices, {name: "Old tablet", glyph: "tablet", link: "wifi", host: 52, mac: "00:00:5E:00:53:5E"}];
const listed = () => known.filter(device => !device.pending);
const homeNet = {network: "Home-5G", band: "5 GHz", channel: 149, signal: -44, rate: 1083};
const scenarios = {
  router: {name: "Main router", mode: "router"},
  ap: {name: "Access point", mode: "ap"},
  "ap-unplugged": {name: "Access point, unplugged", mode: "ap", down: true},
  repeater: {name: "Repeater", mode: "repeater", net: homeNet},
  "repeater-weak": {name: "Repeater, weak signal", mode: "repeater", net: {...homeNet, signal: -78, rate: 86}},
  "repeater-lost": {name: "Repeater, network lost", mode: "repeater", down: true},
  "repeater-offline": {name: "Repeater, no internet", mode: "repeater", net: homeNet, cutoff: true}
};
const modeNames = {router: "Main router", ap: "Access point", repeater: "Repeater"};
let scenario = "router";
let uplink = homeNet;
let apNet = {ip: "192.168.1.10", gateway: "192.168.1.1"};
let wanFacts = [];
let cables;
const mode = () => scenarios[scenario].mode;
function useScenario(key, net) {
  scenario = Object.hasOwn(scenarios, key) ? key : "router";
  const {mode: kind, down} = scenarios[scenario];
  const source = net || scenarios[scenario].net || uplink.base || uplink;
  uplink = {...source, base: source};
  const first = kind === "router" ? {speed: "2.5 Gbps", peer: "Provider modem", modem: true} : kind === "ap" && !down ? {speed: "1 Gbps", peer: "Main router", uplink: true} : null;
  cables = [first, {speed: "1 Gbps", mac: "00:00:5E:00:53:2B"}, null, null];
}
useScenario(params.get("demo"));

let bandsOn = {band24: true, band5: true};
let blocked = new Set();
const newcomers = [{mac: "00:00:5E:00:53:8B", seen: "today at 14:52"}, {mac: "00:00:5E:00:53:4D", seen: "Monday at 19:08"}];
const isNew = device => newcomers.some(item => item.mac === device.mac);
const isBlocked = device => mode() === "router" && blocked.has(device.mac);
const isPaused = device => mode() === "router" && device.paused;
const onUplink = device => {
  const port = cables.findIndex(cable => cable?.mac === device.mac) + 1;
  return mode() === "router" && port > 0 && [roles.wan, roles.wan2, roles.iptv].includes(port);
};
const connected = () => devices.filter(device => !device.pending && !device.away && (!device.band || bandsOn[device.band]) && !isBlocked(device) && !onUplink(device));
const peerOf = cable => cable.peer ?? devices.find(device => device.mac === cable.mac)?.name ?? "";
const roles = {wan: 1, wan2: 0, iptv: 0, game: 0, lag: false};
const roleNames = {wan: "Internet", wan2: "Internet 2", iptv: "IPTV", game: "Gaming"};
const linkUp = () => mode() === "router" ? Boolean(cables[roles.wan - 1]?.modem) : !scenarios[scenario].down;
const online = () => linkUp() && !scenarios[scenario].cutoff;
const weak = () => mode() === "repeater" && linkUp() && uplink.signal < -70;
const dbm = value => "−" + Math.abs(value) + " dBm";
const quality = value => value >= -60 ? "strong" : value >= -70 ? "fair" : "weak";
const gauges = [
  {label: "CPU load", glyph: "gauge", series: "cpu", value: 14, unit: "%", max: 100},
  {label: "Memory", glyph: "memory", series: "memory", value: 38, unit: "%", max: 100, total: 863},
  {label: "Temperature", glyph: "thermometer", series: "heat", value: 52, unit: "°C", max: 90},
  {label: "Storage", glyph: "storage", value: 58, unit: "%", max: 100, total: 9.4}
];
const pingLines = [
  {series: "gateway", get label() { return mode() === "router" ? "Provider" : "Main router"; }, unit: " ms"},
  {series: "internet", label: "Internet", unit: " ms"},
  {series: "game", label: "Game", unit: " ms", get off() { return !game; }}
];
let game = null;
let gameHeld = 0;
let serverFound = [];
const SERVERS_KEY = "rd08-game-servers";
const drift = [0, 0];
function liveSample(at) {
  if (!online()) return [0, 0];
  return sampleAt(Math.floor(at / 60000)).map((value, channel) => {
    drift[channel] = drift[channel] * 0.7 + (Math.random() - 0.5) * 0.45;
    return Math.max(1, Math.round(value * (1 + drift[channel])));
  });
}
let lastTick = Date.now();
const live = Array.from({length: 62}, (_, i) => {
  const at = lastTick - (61 - i) * TICK;
  return {at, rate: liveSample(at)};
});
let now = live.at(-1).rate;
function shareRates() {
  const active = connected().filter(device => !isPaused(device));
  for (const device of devices) {
    device.jitter = (device.jitter || 0) * 0.6 + (Math.random() - 0.5) * 0.5;
    device.rate = [0, 0];
  }
  for (const channel of [0, 1]) {
    const weight = device => device.share[channel] * (1 + device.jitter);
    const total = active.reduce((sum, device) => sum + weight(device), 0);
    let left = now[channel];
    active.forEach((device, i) => {
      const rate = i === active.length - 1 ? Math.max(0, left) : Math.round(weight(device) / total * now[channel]);
      device.rate[channel] = rate;
      left -= rate;
    });
  }
  for (const device of devices) device.trend = device.trend === undefined ? device.rate[0] : device.trend * 0.8 + device.rate[0] * 0.2;
}
shareRates();
const system = {memory: 38, heat: 52};
function demoSystem(rate) {
  system.memory = Math.min(41, Math.max(36, system.memory + (Math.random() - 0.5) * 0.4));
  system.heat = Math.min(60, Math.max(49, system.heat + (Math.random() - 0.5) * 0.5 + (rate[0] > 200 ? 0.1 : -0.05)));
  return [Math.round(5 + rate[0] / 25 + Math.random() * 5), Math.round(system.memory), Math.round(system.heat)];
}
function demoPing(rate) {
  const hop = mode() === "repeater" ? 2.4 : 1;
  const tenth = value => Math.round(value * 10) / 10;
  return [
    linkUp() ? tenth(hop + Math.random() * 0.6) : null,
    online() ? tenth(17 + rate[0] / 40 + Math.random() * 2.5 + (Math.random() < 0.03 ? 20 : 0)) : null,
    !game ? undefined : online() ? tenth(31 + rate[0] / 35 + Math.random() * 4) : null
  ];
}
for (const item of live) {
  item.system = demoSystem(item.rate);
  item.ping = demoPing(item.rate);
}
function readGauges() {
  const entry = live.at(-1);
  if (!feed) {
    [gauges[0].value, gauges[1].value, gauges[2].value] = entry.system;
    return;
  }
  const [memory, free] = feed.memory;
  gauges[0].value = feed.load;
  gauges[1].value = Math.round(100 * (1 - free / memory));
  Object.assign(gauges[1], {used: (memory - free) / 1024, total: memory / 1024});
  gauges[2].value = Math.round(feed.temp ?? 0);
  gauges[3].value = feed.storage && Math.round(100 * feed.storage[0] / (feed.storage[0] + feed.storage[1]));
  if (feed.storage) Object.assign(gauges[3], {used: feed.storage[0] / 1024, total: (feed.storage[0] + feed.storage[1]) / 1024});
  if (!reached) return;
  entry.system = gauges.slice(0, 3).map(gauge => gauge.value);
  entry.ping = feed.ping && [feed.ping.gateway?.latest ?? null, feed.ping.internet?.latest ?? null, feed.ping.game ? feed.ping.game.latest : undefined];
}

const NO_DEVICES = "No devices are connected to this router right now.";
const GLYPH_HINTS = [
  [/router|miwifi|xiaoqiang|openwrt|keenetic|mikrotik|\barcher[\s_-]?[a-z]{1,2}\d|\bdeco[\s_-]?[a-z]{0,2}\d|\brt-(ax|ac|be|n)\d/i, "router"],
  [/watch|amazfit|garmin|fitbit|wear-?os|mi-?band|smart-?band|\bband\b/i, "watch"],
  [/playstation|\bps[345]\b|xbox|nintendo|steam-?deck/i, "gamepad"],
  [/\bnas\b|synology|diskstation|qnap|truenas|unraid|server|raspberry|\brpi\b|home-?assistant|\bhass\b|proxmox/i, "server"],
  [/android-?tv|google-?tv|\btv|chromecast|roku|fire-?tv|apple-?tv|bravia|webos|tizen|mi-?box|\bmitv|shield|projector|yandex-?module|display/i, "tv"],
  [/vacuum|robovac|roborock|rockrobo|roomba|dreame|deebot|ecovacs|robot/i, "vacuum"],
  [/camera|webcam|\bcam(\b|_|\d)|cctv|\bipc\b|imou|ezviz|hikvision|dahua|wyze|\bring\b|doorbell|arlo|reolink|tapo[-_ ]?c\d|eufy/i, "camera"],
  [/printer|laserjet|deskjet|officejet|epson|canon|xerox|kyocera|pantum|\bbr[nw][0-9a-f]{12}\b|\bhp[0-9a-f]{6}\b|\bnpi[0-9a-f]{6}\b/i, "printer"],
  [/bulb|lamp|light|yeelink|yeelight|\bhue\b|lifx|\bwiz|nanoleaf|govee|led[-_ ]?strip|wled/i, "bulb"],
  [/plug|socket|outlet|sonoff|shelly|tasmota|kasa|tapo[-_ ]?p\d|\bhs1\d\d|cuco|smart-?switch|relay/i, "smartplug"],
  [/purifier|humidifier|airfresh|\bfan(\b|[-_\d])|heater|thermostat|air-?conditioner|zhimi|dmaker|smartmi|deerma|daikin/i, "fan"],
  [/kettle|cooker|fridge|refrigerator|oven|microwave|coffee|espresso|chunmi|viomi/i, "kitchen"],
  [/washer|washing|dryer|dishwasher|laundry/i, "laundry"],
  [/speaker|homepod|echo|alexa|sonos|google-?home|nest-?(mini|audio|hub)|yandex|\bstation|xiaoai|marusia|sber-?boom/i, "speaker"],
  [/tesla|\bcar\b|\bbmw\b|\baudi\b|mercedes|volvo|polestar|rivian|zeekr|\bbyd\b/i, "car"],
  [/gateway|\bhub\b|\bbridge|zigbee|aqara|homey|smartthings/i, "home"],
  [/kindle|onyx|boox|pocketbook|\bkobo\b|ipad|tablet|\btab|\bpad\b|redmi-?pad|xiaomi-?pad|mi-?pad|matepad/i, "tablet"],
  [/macbook|laptop|notebook|desktop|workstation|thinkpad|imac|windows|\bpc\b|\bmac\b|zenbook|vivobook|ideapad|thinkbook|matebook|redmibook|surface|chromebook|\bxps\b|galaxy-?book|elitebook|probook|pavilion|inspiron|latitude|legion|aspire/i, "laptop"],
  [/iphone|android|galaxy|pixel|redmi|poco|oneplus|huawei|honor|phone|xiaomi|\bvivo\b|oppo|realme|motorola/i, "phone"],
  [/tp-?link|\btl-|netgear|zyxel|tenda|mercusys|linksys|d-?link|ubnt|ubiquiti|asus-?rt/i, "router"],
  [/_miio\d|\besp(32|8266)?[-_][0-9a-f]{4,}|espressif|tuya|smart-?life|\biot\b/i, "cpu"]
];
const kindGlyph = name => name && GLYPH_HINTS.find(([hint]) => hint.test(name))?.[1];
const liveName = entry => known.find(item => item.live && item.mac === entry.mac)?.name || entry.name;
function liveDevices() {
  return feed.devices.map(entry => {
    const name = liveName(entry);
    return {...entry, name: name || "Device " + entry.mac.slice(-5), unnamed: !name, glyph: kindGlyph(name) || (entry.link === "wired" ? "cable" : "devices"), via: entry.link === "wired" ? "Ethernet" : entry.band};
  });
}

let deviceFilter = "all";
let shownClients = "";
function showDevices() {
  const present = feed ? liveDevices() : connected();
  const visible = present.filter(device => deviceFilter === "all" || device.link === deviceFilter);
  const rows = visible.map(device =>
    '<li' + (Date.now() - (device.arrived || 0) < 4000 ? ' class="arrived"' : '') + '><span class="device-icon">' + icon(device.glyph) + '</span><span class="device-name">' + escapeHtml(device.name) + (isNew(device) ? ' <span class="tag">New</span>' : '') + '</span><span class="connection">' + (isPaused(device) ? "Internet paused" : device.via) + '</span></li>'
  ).join("");
  if (rows !== shownClients) $("#client-list").innerHTML = shownClients = rows;
  $("#client-count").textContent = present.length;
  $("#client-empty").hidden = visible.length > 0;
  $("#client-empty").textContent = present.length ? "No " + (deviceFilter === "wired" ? "wired" : "Wi-Fi") + " devices are connected right now." : NO_DEVICES;
  $("#client-note").hidden = !visible.some(device => device.unnamed);
  const status = visible.length + " of " + plural(present.length, "device") + " shown";
  if ($("#client-status").textContent !== status) $("#client-status").textContent = status;
}
segmented($("#client-filter"), ({filter}) => {
  deviceFilter = filter;
  showDevices();
});
showDevices();

const rateOf = device => feed || online() ? device.rate : [0, 0];
const rateText = value => String(value >= 10 ? Math.round(value) : Math.round(value * 10) / 10);
function showMetrics() {
  for (const target of $$("[data-metrics]")) {
    target.innerHTML = ["Download", "Upload"].map((label, channel) =>
      '<div class="metric metric-' + label.toLowerCase() + '"><span class="metric-label"><i></i>' + label + '</span><strong data-roll="' + label + '">' + (online() ? now[channel] : 0) + '</strong><small>Mbps</small></div>'
    ).join("");
  }
}

const SPANS = [7, 30, 90];
const TOP = 8;
let usageSpan = 0;
let usage = null;
let usageAt = 0;
let usageFailed = false;
let shownUsage = "";
const wobble = seed => 1 + 0.15 * Math.sin(seed * 12.9898);
const demoUsage = () => ({
  since: null,
  devices: listed().map((device, i) => ({
    mac: device.mac,
    name: device.name,
    down: SPANS.map(days => Math.round(16e6 * (device.share?.[0] ?? .01) * days * wobble(i + days))),
    up: SPANS.map(days => Math.round(2.5e6 * (device.share?.[1] ?? .01) * days * wobble(i - days)))
  }))
});
function amount(kib) {
  const bytes = kib * 1024;
  const [size, unit] = [[1e12, "TB"], [1e9, "GB"], [1e6, "MB"]].find(([size]) => bytes >= size * .9995) || [1e3, "KB"];
  return [rateText(bytes / size), unit];
}
const usageRow = (glyph, name, share, cells) =>
  '<tr><th scope="row"><div class="who"><span class="device-icon">' + icon(glyph) + '</span><span class="device-name">' + escapeHtml(name) + '</span>' +
  '<span class="share" aria-hidden="true"><i style="width:' + (Math.min(1, share || 0) * 100).toFixed(1) + '%"></i></span></div></th>' + cells + '</tr>';
const quietRow = text => '<tr><td colspan="3" class="quiet">' + text + '</td></tr>';
function rateRows() {
  const rows = (feed ? liveDevices().filter(device => device.rate) : connected().filter(device => !isPaused(device))).sort((a, b) => b.trend - a.trend);
  if (!rows.length) return quietRow(feed?.devices.length ? "These devices share one port, so their traffic cannot be told apart." : NO_DEVICES);
  return rows.map(device => usageRow(device.glyph, device.name, now[0] && rateOf(device)[0] / now[0],
    '<td data-roll="' + device.mac + '-down">' + rateText(rateOf(device)[0]) + '</td><td data-roll="' + device.mac + '-up">' + rateText(rateOf(device)[1]) + '</td>'
  )).join("");
}
function totalRows(days) {
  const source = feed ? usage : demoUsage();
  if (!source) return quietRow(usageFailed ? 'Could not load the totals from the router. <button type="button" class="undo" data-usage-retry>Try again</button>' : "Loading totals…");
  const at = SPANS.indexOf(days);
  const rows = source.devices.map(entry => {
    const name = liveName(entry);
    return {key: entry.mac, name: name || "Device " + entry.mac.slice(-5), glyph: kindGlyph(name) || "devices", down: entry.down[at], up: entry.up[at]};
  }).filter(row => row.down + row.up > 0).sort((a, b) => b.down - a.down);
  if (!rows.length) return quietRow("Nothing counted yet. Totals start a minute after a device uses the internet.");
  if (rows.length > TOP + 1) {
    const rest = rows.splice(TOP);
    const sum = channel => rest.reduce((total, row) => total + row[channel], 0);
    rows.push({key: "rest", name: plural(rest.length, "more device"), glyph: "devices", down: sum("down"), up: sum("up")});
  }
  const all = rows.reduce((total, row) => total + row.down, 0);
  const cell = (key, kib) => {
    const [value, unit] = amount(kib);
    return '<td><span data-roll="' + key + "-" + days + unit + '">' + value + '</span><small>' + unit + '</small></td>';
  };
  return rows.map(row => usageRow(row.glyph, row.name, all && row.down / all, cell(row.key + "-down", row.down) + cell(row.key + "-up", row.up))).join("");
}
const longDate = day => new Date(day * 86400000).toLocaleDateString("en-US", {month: "long", day: "numeric", timeZone: "UTC"});
function usageNote(days) {
  if (!days) return "Current rate in Mbps.";
  const source = feed ? usage : null;
  return source?.since != null && source.since > source.today - days
    ? "Counted since " + longDate(source.since) + ", when this router started keeping totals."
    : "Downloaded and uploaded over the last " + days + " days.";
}
function showUsage() {
  const days = mode() === "router" ? usageSpan : 0;
  const rows = days ? totalRows(days) : rateRows();
  if (rows !== shownUsage) $("#usage-list").innerHTML = shownUsage = rows;
  $("#usage-note").textContent = usageNote(days);
}
const usageDue = () => feed && usageSpan && mode() === "router" && shownView === "monitor" && Date.now() - usageAt > 60000;
async function loadUsage() {
  usageAt = Date.now();
  try {
    usage = await (await liveFetch("/rd08/usage", 5000)).json();
    usageFailed = false;
  } catch {
    usageFailed = true;
  }
  showUsage();
}
segmented($("#usage-span"), ({span}) => {
  usageSpan = Number(span) || 0;
  if (usageDue()) loadUsage();
  showUsage();
});
$("#usage-list").addEventListener("click", event => {
  if (!event.target.closest("[data-usage-retry]")) return;
  usageFailed = false;
  usageAt = 0;
  showUsage();
  loadUsage();
});

function showGauges() {
  $("#gauge-list").innerHTML = gauges.filter(gauge => gauge.value != null).map(({label, glyph, series, value, unit, max, used, total}) =>
    '<div' + (series ? ' data-series="' + series + '"' : '') + '><span class="device-icon">' + icon(glyph) + '</span><dt>' + label +
    (total ? '<small data-roll="' + label + '-used">' + rateText(feed ? used : value / 100 * total) + ' of ' + rateText(total) + ' MB</small>' : '') + '</dt><dd><span data-roll="' + label + '">' + value + '</span><small>' + unit + '</small></dd>' +
    '<span class="bar' + (value / max > .8 ? ' hot' : '') + '" aria-hidden="true"><i style="width:' + (value / max * 100).toFixed(1) + '%"></i></span></div>'
  ).join("");
}
showGauges();

const GRADES = [[5, "A+"], [30, "A"], [60, "B"], [200, "C"], [400, "D"]];
const middle = values => values.length ? values.toSorted((a, b) => a - b)[values.length >> 1] : null;
function demoLatency() {
  const probe = (i, ip, from = 0) => {
    const values = live.slice(-30).filter(item => item.at >= from).map(item => item.ping?.[i] ?? null);
    const heard = values.filter(value => value != null);
    const swings = values.slice(1).flatMap((value, k) => value == null || values[k] == null ? [] : [Math.abs(value - values[k])]);
    return {ip, latest: values.at(-1), median: middle(heard), jitter: swings.length ? swings.reduce((sum, value) => sum + value, 0) / swings.length : null, loss: values.length ? 100 - 100 * heard.length / values.length : 0, samples: values.length};
  };
  const heard = live.filter(item => item.ping?.[1] != null).toSorted((a, b) => a.rate[0] - b.rate[0]).map(item => item.ping[1]);
  const third = Math.floor(heard.length / 3);
  return {
    gateway: probe(0, mode() === "router" ? "203.0.113.1" : apNet.gateway),
    internet: probe(1, "1.1.1.1"),
    game: game && probe(2, game, gameHeld - 5000),
    bloat: {idle: middle(heard.slice(0, third)), loaded: middle(heard.slice(heard.length - third)), samples: third}
  };
}
const listing = words => words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words.at(-1) : words.join("");
let shownLatency = "";
function showLatency() {
  if (feed?.ping && Date.now() > gameHeld && (feed.ping.game?.ip ?? null) !== game) {
    game = feed.ping.game?.ip ?? null;
    if (game) rememberServer({ip: game});
    showServer();
  }
  const stats = feed ? feed.ping : demoLatency();
  const probes = [stats?.gateway, stats?.internet, game ? stats?.game : undefined];
  const shown = pingLines.flatMap((line, i) => line.off ? [] : [[line, probes[i], i]]);
  const {idle, loaded, samples} = stats?.bloat || {};
  const graded = idle != null && loaded != null && samples >= 10;
  const rise = graded ? Math.max(0, loaded - idle) : 0;
  const grade = GRADES.find(([limit]) => rise < limit)?.[1] || "F";
  const none = text => '<span class="none">' + text + '</span>';
  const ms = (value, key) => value == null ? none("No data") : '<span data-roll="' + key + '">' + rateText(value) + '</span><small>ms</small>';
  const missing = probe => !probe?.samples ? "Starting" : !probe.ip ? "No gateway" : "No reply";
  const metric = (series, label, body) => '<div class="metric"' + (series ? ' data-series="' + series + '"' : '') + '><span class="metric-label">' + (series ? '<i></i>' : '') + label + '</span>' + body + '</div>';
  const metrics = shown.map(([line, probe, i]) => metric(line.series, line.label, probe?.median == null ? '<strong>' + none(missing(probe)) + '</strong>' : '<strong data-roll="latency-' + i + '">' + rateText(probe.median) + '</strong><small>ms</small>')).join("") +
    metric("", "Under load", graded ? '<strong class="grade" data-grade="' + grade[0] + '">' + grade + '</strong><small>+' + rateText(rise) + ' ms</small>' : '<strong>' + none("Not graded yet") + '</strong>');
  const rows = shown.map(([line, probe, i]) => '<tr data-series="' + line.series + '"><th scope="row"><i></i>' + line.label + '</th><td>' + ms(probe?.jitter, "jitter-" + i) + '</td><td>' +
    (probe?.samples ? '<span' + (probe.loss >= 2 ? ' class="lossy"' : '') + ' data-roll="loss-' + i + '">' + rateText(probe.loss) + '</span><small>%</small>' : none("No data")) + '</td></tr>').join("");
  const targets = [probes[0]?.ip && (mode() === "router" ? "your provider's gateway at " : "the main router at ") + probes[0].ip, "Cloudflare at 1.1.1.1", game && "the game server at " + game].filter(Boolean);
  const silent = game && probes[2]?.samples >= 10 && probes[2].median == null;
  const note = "Checked every second: " + listing(targets) + "." + (silent ? " The game server ignores ping, so its latency cannot be measured." : "") +
    (graded ? " Under load shows how much Internet latency rises while the line is busy. A or better suits games and calls." : probes[1]?.median != null ? " Under load gets a grade once the line has been busy for 10 seconds, for example during a large download." : "");
  const view = metrics + rows + note;
  if (view === shownLatency) return;
  shownLatency = view;
  $("#latency-metrics").innerHTML = metrics;
  $("#latency-stats").innerHTML = rows;
  $("#latency-note").textContent = note;
}

const isLocal = ip => {
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 || a === 172 && b >= 16 && b < 32 || a === 192 && b === 168 || a === 100 && b >= 64 && b < 128;
};
function serverStatus(text = "", kind = "neutral") {
  $("#server-status").className = "status " + kind;
  $("#server-status").textContent = text;
}
function showServer() {
  const open = !$("#server-panel").hidden;
  $("#server-summary").textContent = game ? "Pinging " + game + " every second." : "Add the server you play on to follow its latency too.";
  $("#server-edit").textContent = open ? "Cancel" : game ? "Change" : "Add";
  $("#server-remove").hidden = !game;
}
function savedServers() {
  try {
    const list = JSON.parse(localStorage.getItem(SERVERS_KEY));
    return Array.isArray(list) ? list.filter(item => typeof item?.ip === "string") : [];
  } catch {
    return [];
  }
}
function keepServers(list) {
  try {
    localStorage.setItem(SERVERS_KEY, JSON.stringify(list));
  } catch {}
}
function rememberServer({ip, port, device}) {
  const list = savedServers();
  const known = list.find(item => item.ip === ip);
  keepServers([{ip, port: port ?? known?.port, device: device ?? known?.device}, ...list.filter(item => item !== known)].slice(0, 8));
}
function serverRow(ip, facts, extra = "") {
  const safe = escapeHtml(ip);
  return '<li><span class="device-icon">' + icon("gamepad") + '</span><span class="device-name">' + safe + (facts.length ? '<small>' + escapeHtml(facts.join(" · ")) + '</small>' : "") + '</span>' +
    '<span class="actions"><button type="button" class="btn btn-quiet" data-game="' + safe + '" aria-label="Use ' + safe + '">Use</button>' + extra + '</span></li>';
}
function showSaved() {
  const list = savedServers().filter(item => item.ip !== game);
  $("#server-recent").hidden = !list.length;
  $("#server-saved").innerHTML = list.map(item => serverRow(item.ip, [item.port && "Port " + item.port, item.device].filter(Boolean),
    '<button type="button" class="icon-btn" data-forget="' + escapeHtml(item.ip) + '" aria-label="Forget ' + escapeHtml(item.ip) + '">' + icon("close") + '</button>')).join("");
}
const firstServerField = () => $("#server-detect").closest("[hidden]") ? $("#server-ip") : $("#server-detect");
function openServer(open) {
  $("#server-panel").hidden = !open;
  $("#server-edit").setAttribute("aria-expanded", String(open));
  showServer();
  if (!open) return $("#server-edit").focus();
  serverFound = [];
  $("#server-found").hidden = true;
  $("#server-found").innerHTML = "";
  showSaved();
  $("#server-ip").value = game || "";
  setError($("#server-ip"), "");
  serverStatus();
  firstServerField().focus();
}
async function saveServer(ip, button) {
  const saving = feed ? liveFetch("/rd08/game?ip=" + encodeURIComponent(ip), 8000, "POST").then(response => response.json()).then(body => body.target) : Promise.resolve(ip || null);
  try {
    game = await busy(button, ip ? "Saving…" : "Removing…", saving);
  } catch {
    if ($("#server-panel").hidden) openServer(true);
    return serverStatus("Could not save the game server. Try again.", "bad");
  }
  const found = serverFound.find(server => server.ip === game);
  if (game) rememberServer({ip: game, port: found?.port, device: found && deviceName(found.mac)});
  gameHeld = Date.now() + 5000;
  if (!$("#server-panel").hidden) openServer(false);
  showServer();
  showLatency();
  for (const graph of charts) graph.refresh();
}
function demoDetect() {
  const players = connected().slice(0, 2);
  return wait(2000).then(() => online() ? [{ip: "203.0.113.77", port: 27015, mac: players[0]?.mac, rate: 64, size: 142, rtt: 34.2}, {ip: "198.51.100.20", port: 3074, mac: players[1]?.mac, rate: 12, size: 96, rtt: null}] : []);
}
const deviceName = mac => (feed ? liveDevices() : devices).find(device => device.mac === mac)?.name;
$("#server-edit").addEventListener("click", () => openServer($("#server-panel").hidden));
$("#server-remove").addEventListener("click", event => saveServer("", event.currentTarget));
$("#server-detect").addEventListener("click", async event => {
  serverStatus();
  $("#server-found").hidden = true;
  const detecting = feed ? liveFetch("/rd08/game", 8000).then(response => response.json()).then(body => body.found) : demoDetect();
  const found = await busy(event.currentTarget, "Detecting…", detecting).catch(() => null);
  if (!found) return serverStatus("Could not reach the router. Try again.", "bad");
  if (!found.length) return serverStatus("No game traffic right now. Start a match, then press Detect again.");
  serverFound = found;
  $("#server-found").innerHTML = found.map(server => serverRow(server.ip, ["Port " + server.port, deviceName(server.mac), server.rate + " packets a second", server.rtt == null ? "ignores ping" : rateText(server.rtt) + " ms"].filter(Boolean))).join("");
  $("#server-found").hidden = false;
  serverStatus(found.length === 1 ? "Found 1 server." : "Found " + found.length + " servers, busiest first.");
});
$("#server-panel").addEventListener("click", event => {
  const use = event.target.closest("[data-game]");
  if (use) return saveServer(use.dataset.game, use);
  const forget = event.target.closest("[data-forget]");
  if (!forget) return;
  const row = forget.closest("li");
  const neighbour = (row.nextElementSibling ?? row.previousElementSibling)?.querySelector("[data-forget]")?.dataset.forget;
  keepServers(savedServers().filter(item => item.ip !== forget.dataset.forget));
  showSaved();
  (neighbour ? $('[data-forget="' + neighbour + '"]') : firstServerField()).focus();
});
bindFields($("#server"));
$("#server-form").addEventListener("submit", event => {
  event.preventDefault();
  const input = $("#server-ip");
  if (!validForm($("#server-form"))) return;
  if (isLocal(input.value)) {
    setError(input, "This address is inside a local network. Enter the server's public address.");
    return input.focus();
  }
  saveServer(input.value, $("#server-save"));
});
showServer();
showLatency();

function portRate(cable) {
  if (feed) return feed.ports[cable.port].rate || [0, 0];
  if (cable.modem || cable.uplink) return online() ? now : [0, 0];
  const device = devices.find(item => item.mac === cable.mac);
  return connected().includes(device) ? device.rate : [0, 0];
}
function portTiles(set = roles, rates = false) {
  const routed = mode() === "router";
  return cables.map((cable, i) => {
    const key = routed && Object.keys(roleNames).find(name => set[name] === i + 1);
    const role = key ? '<span class="role' + (key.startsWith("wan") ? " wan" : "") + '">' + roleNames[key] + '</span>'
      : cable?.uplink ? '<span class="role wan">Uplink</span>'
      : '<span class="role">' + (routed && set.lag && i >= 2 ? "Combined" : "LAN") + '</span>';
    return '<li class="' + (cable ? 'linked' : '') + '"><div class="port-heading"><span>Port ' + (i + 1) + '</span>' + role + '</div>' +
      '<div class="port-state"><i></i>' + (cable ? 'Linked' : 'Idle') + '</div><strong>' + (cable ? cable.speed : 'No link') + '</strong>' +
      (cable && peerOf(cable) ? '<span class="port-peer">' + escapeHtml(peerOf(cable)) + '</span>' : '') +
      (cable && rates ? '<span class="port-rate"><span aria-hidden="true">↓</span><span class="sr-only">Download</span> <span data-roll="port-' + i + '-0">' + portRate(cable)[0] + '</span> <span aria-hidden="true">↑</span><span class="sr-only">upload</span> <span data-roll="port-' + i + '-1">' + portRate(cable)[1] + '</span> Mbps</span>' : '') + '</li>';
  }).join("");
}
function showPorts() {
  $("#port-list").innerHTML = portTiles(roles, true);
  $("#port-summary").textContent = cables.filter(Boolean).length + " of " + cables.length + " linked";
  $("#online").lastChild.textContent = online() ? "Online" : "No internet";
  $("#online").classList.toggle("down", !online());
  showMetrics();
  showDevices();
  showUsage();
  showUplink();
}

function uplinkFacts() {
  if (mode() === "router") return wanFacts.slice(0, 4);
  const up = linkUp();
  const or = (value, none = "None") => up ? value : none;
  const local = [["IP address", or(apNet.ip)], ["Gateway", or(apNet.gateway)]];
  if (mode() === "ap") return [["Cable", or("Port 1, 1 Gbps", "Unplugged")], ...local];
  return [
    ["Network", uplink.network],
    ["Signal", or(dbm(uplink.signal) + ", " + quality(uplink.signal), "Not found")],
    ["Channel", or(uplink.channel + ", " + uplink.band)],
    ["Link rate", or(uplink.rate + " Mbps")],
    ...local
  ];
}
function uplinkProblem(linked = true) {
  const net = "“" + escapeHtml(uplink.network) + "”";
  const pick = text => linked ? '<a href="#settings/internet">' + text + '</a>' : text;
  if (mode() === "router") {
    if (linkUp()) return "";
    const cable = cables[roles.wan - 1];
    return (cable ? "Port " + roles.wan + " leads to " + escapeHtml(peerOf(cable)) + ", not to the provider's modem." : "No cable in port " + roles.wan + ".") +
      ' Plug in the cable from your provider, or pick its port in <a href="#settings/ports">Ethernet ports</a>.';
  }
  if (!linkUp()) return mode() === "ap" ? "The cable from the main router is unplugged. Plug it into any port on this router."
    : "Cannot find " + net + ". Check that the main router is on and within range. If its name or password changed, " + pick("choose the network again") + ".";
  if (!online()) return (mode() === "ap" ? "The cable to the main router works" : "Connected to " + net) + ", but the main router has no internet. Check its connection, or restart it.";
  if (weak()) return "The signal from " + net + " is weak, so speeds drop. Move this router closer to the main router, or " + pick("pick a stronger network") + ".";
  return "";
}
const uplinkState = () => !linkUp() ? "Not connected" : !online() ? "No internet" : weak() ? "Weak signal" : "Connected";
function showUplinkState(note) {
  const label = uplinkState();
  note.className = "note " + (label === "Connected" ? "live" : "warn");
  note.innerHTML = (label === "Connected" ? "<i></i>" : icon("alert")) + label;
}
const hop = (glyph, name, detail, off) =>
  '<li class="hop"' + (off ? " data-off" : "") + '><span class="device-icon">' + icon(glyph) + '</span><span class="device-name">' + escapeHtml(name) + '<small>' + detail + '</small></span></li>';
const elapsed = ms => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const [d, h, m] = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60)];
  return d ? plural(d, "day") + ", " + h + " h" : h ? h + " h " + m + " min" : m ? m + " min " + s % 60 + " s" : s + " s";
};
const since = at => '<span data-since="' + at + '">' + elapsed(Date.now() - at) + '</span>';
const showSince = () => { for (const span of $$("[data-since]")) span.textContent = elapsed(Date.now() - span.dataset.since); };
let wasOnline = online();
let onlineSince = Date.now() - (3 * 3600 + 12 * 60) * 1000;
function onlineFrom() {
  if (online() !== wasOnline) {
    wasOnline = online();
    onlineSince = Date.now();
  }
  return onlineSince;
}
const wire = (state, label) => '<li class="wire" data-state="' + state + '"><span>' + label + '</span></li>';
const FLOW_FLOORS = [0.001, 1, 25];
let uplinkPace = [0, 0];
function showFlow() {
  const path = $("#uplink-path");
  const rates = feed ? uplinkPace : now;
  ["down", "up"].forEach((name, channel) => path.dataset[name] = FLOW_FLOORS.filter(floor => online() && rates[channel] >= floor).length);
  for (const run of path.getAnimations({subtree: true})) if (run.animationName === "flow") run.startTime = 0;
}
let shownProblem;
function showUplink() {
  const kind = mode();
  const up = linkUp();
  const cable = cables[roles.wan - 1];
  const first = kind === "router" ? escapeHtml(up ? "Port " + roles.wan + " · " + cable.speed : cable ? "No modem on port " + roles.wan : "No cable")
    : kind === "ap" ? (up ? "Port 1 · 1 Gbps" : "Unplugged")
    : up ? escapeHtml(uplink.band) + ' · <span data-roll="signal">' + dbm(uplink.signal) + '</span>' : "No signal";
  const upstream = kind === "router" ? ["Provider modem", escapeHtml(wanFacts[0]?.[1] || "")] : kind === "ap" ? ["Main router", apNet.gateway] : [uplink.network, "Main router"];
  $("#uplink-path").innerHTML =
    hop("tower", "This router", modeNames[kind]) +
    wire(!up ? "down" : weak() ? "weak" : "ok", first) +
    hop("router", ...upstream, !up) +
    wire(!up ? "idle" : online() ? "ok" : "down", !up ? "Not checked" : online() ? "Online" : "No internet") +
    hop("globe", "Internet", online() ? "Reachable" + (onlineFrom() ? " for " + since(onlineFrom()) : "") : (onlineFrom(), "Not reachable"), !online());
  showFlow();
  showUplinkState($("#uplink-state"));
  const problem = uplinkProblem();
  $("#uplink-problem").hidden = !problem;
  if (problem !== shownProblem) $("#uplink-problem p").innerHTML = shownProblem = problem;
  $("#uplink-facts").innerHTML = factRows(uplinkFacts());
}
$("#scenario").innerHTML = Object.entries(scenarios).map(([key, {name}]) => '<option value="' + key + '">' + name + '</option>').join("");
$("#scenario").value = scenario;
showPorts();

const COUNT = 60;
const tops = [80, 160, 320, 480, 640, 960, 1280, 1920, 2560];
const niceTop = value => tops.find(top => top >= value) || Math.ceil(value / 1280) * 1280;
const liveTimes = ["−2:00", "−1:30", "−1:00", "−0:30", "Now"];

const drawPath = (path, d) => {
  path.setAttribute("d", d);
  path.style.d = d ? 'path("' + d + '")' : "none";
};
const glide = (group, step) => calm.matches ? null : group.animate([{transform: "translateX(0)"}, {transform: "translateX(" + -step + "px)"}], {duration: TICK, easing: "linear"});
function placeTip(scrub, tip, index) {
  const width = scrub.clientWidth;
  const x = index / COUNT * width;
  const left = x + 12 + tip.offsetWidth <= width ? x + 12 : x - 12 - tip.offsetWidth;
  tip.style.left = Math.max(0, Math.min(left, width - tip.offsetWidth)) + "px";
}
function wireScrub(scrub, point, current) {
  const follow = event => {
    const box = scrub.getBoundingClientRect();
    point(Math.round((event.clientX - box.left) / box.width * COUNT));
  };
  scrub.addEventListener("pointermove", follow);
  scrub.addEventListener("pointerdown", follow);
  scrub.addEventListener("pointerleave", () => {
    if (document.activeElement !== scrub) scrub.removeAttribute("data-active");
  });
  scrub.addEventListener("focus", () => point(current()));
  scrub.addEventListener("blur", () => scrub.removeAttribute("data-active"));
  scrub.addEventListener("keydown", event => {
    const steps = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -COUNT, End: COUNT};
    if (!(event.key in steps)) return;
    event.preventDefault();
    point(current() + steps[event.key]);
  });
}

function chart(view, initialRange) {
  const root = $('[data-chart="' + view + '"]');
  root.innerHTML =
    '<div class="plot-field"><div class="plot-labels" aria-hidden="true"><span></span><span></span><span>0</span></div>' +
    '<div class="plot-area"><svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img">' +
    '<defs><linearGradient id="fill-' + view + '" x1="0" x2="0" y1="0" y2="1"><stop stop-opacity=".24"/><stop offset="1" stop-opacity=".02"/></linearGradient>' +
    '<clipPath id="clip-' + view + '"><rect x="0" y="-8" width="600" height="116"/></clipPath></defs>' +
    '<path class="rules" d="M0 0H600M0 50H600M0 100H600"/><g clip-path="url(#clip-' + view + ')"><g class="series"><path class="area" fill="url(#fill-' + view + ')"/><path class="line-down"/><path class="line-up"/></g></g></svg>' +
    '<div class="scrub" role="slider" tabindex="0" aria-label="Traffic at a point in time" aria-valuemin="0" aria-valuemax="' + COUNT + '">' +
    '<span class="cursor"></span><span class="dot dot-down"></span><span class="dot dot-up"></span><span class="tip"></span></div></div>' +
    '<div class="times" aria-hidden="true"></div></div>';
  const svg = $("svg", root);
  const series = $(".series", root);
  const [area, down, up] = ["area", "line-down", "line-up"].map(name => $("." + name, root));
  const [high, middle] = $$(".plot-labels span", root);
  high.dataset.roll = "high";
  middle.dataset.roll = "middle";
  const scrub = $(".scrub", root);
  const [cursor, dotDown, dotUp, tip] = scrub.children;
  const step = 600 / COUNT;
  let range = initialRange;
  let top = 320;
  let samples = [];
  let index = COUNT;
  let slide = null;

  const y = value => (100 - value / top * 100).toFixed(2);
  function collect() {
    if (range === "live") return live.map(({at, rate}) => ({time: new Date(at).toTimeString().slice(0, 8), down: rate?.[0] ?? null, up: rate?.[1] ?? null}));
    const {minutes} = ranges[range];
    return Array.from({length: COUNT + 1}, (_, i) => {
      const minute = 1440 - minutes + Math.round(i * minutes / COUNT);
      const bucket = day.slice(Math.max(0, minute + 1 - minutes / COUNT), minute + 1).filter(Boolean);
      const mean = channel => bucket.length ? Math.round(bucket.reduce((sum, sample) => sum + sample[channel], 0) / bucket.length) : null;
      return {time: clock(minute), down: mean(0), up: mean(1)};
    });
  }

  function point(target) {
    slide?.finish();
    index = Math.max(0, Math.min(COUNT, target));
    const sample = samples[index];
    const known = sample.down !== null;
    cursor.style.left = dotDown.style.left = dotUp.style.left = index / COUNT * 100 + "%";
    dotDown.hidden = dotUp.hidden = !known;
    if (known) {
      dotDown.style.top = y(sample.down) + "%";
      dotUp.style.top = y(sample.up) + "%";
    }
    tip.innerHTML = '<time>' + sample.time + '</time>' + (known ? '<b>' + sample.down + '</b><b>' + sample.up + '</b><small>Mbps</small>' : '<small>No data</small>');
    placeTip(scrub, tip, index);
    scrub.setAttribute("aria-valuenow", index);
    scrub.setAttribute("aria-valuetext", sample.time + (known ? ", download " + sample.down + " Mbps, upload " + sample.up + " Mbps" : ", no data"));
    scrub.dataset.active = "";
  }

  function paint(smooth) {
    const points = collect();
    const moving = range === "live";
    samples = moving ? points.slice(1) : points;
    const known = points.map((sample, i) => ({...sample, x: (i * step).toFixed(2)})).filter(sample => sample.down !== null);
    top = niceTop(Math.max(0, ...known.map(sample => Math.max(sample.down, sample.up))));
    high.textContent = top;
    middle.textContent = top / 2;
    const line = key => known.map((sample, i) => (i ? "L" : "M") + sample.x + " " + y(sample[key])).join("");
    const downLine = line("down");
    root.classList.toggle("ticking", !smooth || moving);
    drawPath(down, downLine);
    drawPath(up, line("up"));
    drawPath(area, known.length ? downLine + "L" + known.at(-1).x + " 100L" + known[0].x + " 100Z" : "");
    void root.offsetWidth;
    root.classList.remove("ticking");
    slide?.cancel();
    slide = null;
    series.style.transform = moving ? "translateX(" + -step + "px)" : "";
    if (moving && !smooth) slide = glide(series, step);
    const latestDown = moving ? now[0] : samples[COUNT].down ?? 0;
    const latestUp = moving ? now[1] : samples[COUNT].up ?? 0;
    svg.setAttribute("aria-label", (moving ? "Live traffic" : "Traffic") + " over the " + ranges[range].label + ". Latest download " + latestDown + " Mbps, upload " + latestUp + " Mbps.");
    $(".times", root).innerHTML = (moving ? liveTimes : [0, 1, 2, 3, 4].map(i => clock(1440 - ranges[range].minutes + i * ranges[range].minutes / 4))).map(time => '<span>' + time + '</span>').join("");
  }

  wireScrub(scrub, point, () => index);
  paint(true);
  return {
    show(next) {
      range = next;
      paint(range !== "live");
      if ("active" in scrub.dataset) point(index);
    },
    refresh() {
      if (!("active" in scrub.dataset)) paint(false);
    }
  };
}

function lineChart(root, {lines, read, axis, label, missing = "No data", describe}) {
  const plot =
    '<div class="plot-area"><svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img">' +
    '<defs><clipPath id="clip-' + root.id + '"><rect x="0" y="-8" width="600" height="116"/></clipPath></defs>' +
    '<path class="rules" d="M0 0H600M0 50H600M0 100H600"/><g clip-path="url(#clip-' + root.id + ')"><g class="series">' +
    lines.map(line => '<path data-series="' + line.series + '"/>').join("") + '</g></g></svg>' +
    '<div class="scrub" role="slider" tabindex="0" aria-label="' + label + ' at a point in time" aria-valuemin="0" aria-valuemax="' + COUNT + '">' +
    '<span class="cursor"></span>' + lines.map(line => '<span class="dot" data-series="' + line.series + '"></span>').join("") + '<span class="tip"></span></div></div>' +
    '<div class="times" aria-hidden="true">' + liveTimes.map(time => '<span>' + time + '</span>').join("") + '</div>';
  root.innerHTML = axis ? '<div class="plot-field"><div class="plot-labels" aria-hidden="true"><span></span><span></span><span>0</span></div>' + plot + '</div>' : plot;
  const svg = $("svg", root);
  const group = $(".series", root);
  const paths = $$(".series path", root);
  const marks = $$(".plot-labels span", root);
  const scrub = $(".scrub", root);
  const cursor = $(".cursor", scrub);
  const dots = $$(".dot", scrub);
  const tip = $(".tip", scrub);
  const step = 600 / COUNT;
  let top = 0;
  const y = (i, value) => (100 - Math.min(100, value / (axis ? top : lines[i].max) * 100)).toFixed(2);
  const shown = (i, value) => value == null ? missing : value + lines[i].unit;
  let index = COUNT;
  let slide = null;

  function point(target) {
    slide?.finish();
    index = Math.max(0, Math.min(COUNT, target));
    const item = live[index + 1];
    const values = read(item);
    const time = new Date(item.at).toTimeString().slice(0, 8);
    cursor.style.left = index / COUNT * 100 + "%";
    dots.forEach((dot, i) => {
      dot.hidden = values?.[i] == null;
      dot.style.left = cursor.style.left;
      if (!dot.hidden) dot.style.top = y(i, values[i]) + "%";
    });
    const active = lines.flatMap((line, i) => line.off || values?.[i] === undefined ? [] : [[line, i]]);
    tip.innerHTML = '<time>' + time + '</time>' + (values ? active.map(([line, i]) => '<b data-series="' + line.series + '">' + shown(i, values[i]) + '</b>').join("") : '<small>No data</small>');
    placeTip(scrub, tip, index);
    scrub.setAttribute("aria-valuenow", index);
    scrub.setAttribute("aria-valuetext", time + ", " + (values ? active.map(([line, i]) => line.label + " " + shown(i, values[i])).join(", ") : "no data"));
    scrub.dataset.active = "";
  }

  function paint() {
    if (axis) {
      top = axis(Math.max(0, ...live.flatMap(item => read(item) || []).filter(value => value != null)));
      marks[0].textContent = top;
      marks[1].textContent = top / 2;
    }
    paths.forEach((path, i) => {
      let pen = false;
      drawPath(path, live.map((item, k) => {
        const value = read(item)?.[i];
        const move = value == null ? "" : (pen ? "L" : "M") + (k * step).toFixed(2) + " " + y(i, value);
        pen = value != null;
        return move;
      }).join(""));
    });
    slide?.cancel();
    group.style.transform = "translateX(" + -step + "px)";
    slide = glide(group, step);
    svg.setAttribute("aria-label", describe());
  }

  wireScrub(scrub, point, () => index);
  paint();
  return {refresh() {
    if (!("active" in scrub.dataset)) paint();
  }};
}

const systemLines = gauges.filter(gauge => gauge.series);
const PING_TOPS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000];
const charts = [
  chart("overview", "1h"),
  chart("monitor", "live"),
  lineChart($("#system-plot"), {
    lines: systemLines,
    read: item => item.system,
    label: "System load",
    describe: () => "CPU load, memory and temperature over the last 2 minutes. Now " + systemLines.map(gauge => gauge.label + " " + gauge.value + gauge.unit).join(", ") + "."
  }),
  lineChart($("#latency-plot"), {
    lines: pingLines,
    read: item => item.ping,
    axis: value => PING_TOPS.find(top => top >= value) || Math.ceil(value / 1000) * 1000,
    label: "Latency",
    missing: "No reply",
    describe: () => "Latency over the last 2 minutes. Now " + pingLines.flatMap((line, i) => line.off ? [] : [line.label + " " + (live.at(-1).ping?.[i] ?? "no reply") + (live.at(-1).ping?.[i] == null ? "" : " ms")]).join(", ") + "."
  })
];
let monitorRange = "live";
function showStats() {
  const {minutes, label} = ranges[monitorRange];
  const span = (monitorRange === "live" ? live.slice(1).map(sample => sample.rate) : day.slice(1440 - minutes)).filter(Boolean);
  $("#range-caption").textContent = "Download and upload over the " + label + ", Mbps";
  $("#range-stats").innerHTML = ["Download", "Upload"].map((name, channel) => {
    const values = span.map(sample => sample[channel]);
    const average = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
    return '<tr' + (channel ? ' class="up"' : '') + '><th scope="row"><i></i>' + name + '</th><td data-roll="' + name + '-peak">' + Math.max(0, ...values) + '</td><td data-roll="' + name + '-average">' + average + '</td></tr>';
  }).join("");
}
segmented($(".monitor-graph .seg"), ({range}) => {
  monitorRange = range;
  charts[1].show(range);
  showStats();
});
showStats();

const onTick = [];
const onPresence = [];
const onMode = [];
function bootedAt(at) {
  for (const label of $$("[data-uptime]")) label.innerHTML = "Up " + since(at);
}
bootedAt(Date.now() - (12 * 86400 + 4 * 3600 + 7 * 60) * 1000);

function notify({icon: glyph, title, text, action}) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = '<span class="title-icon">' + icon(glyph) + '</span><p><strong>' + escapeHtml(title) + '</strong>' + escapeHtml(text) + '</p>' +
    '<a class="btn btn-quiet" href="' + action.href + '" data-jump="' + action.jump + '">' + action.label + '</a>' +
    '<button type="button" class="icon-btn" aria-label="Dismiss">' + icon("close") + '</button>';
  $("#toasts").append(toast);
  let left = 12000;
  const close = () => {
    clearInterval(timer);
    toast.inert = true;
    const leaving = animate(toast, [{opacity: 1, translate: "0 0"}, {opacity: 0, translate: "0 8px"}], {duration: 150, easing: "ease-in"});
    if (leaving) leaving.finished.then(() => toast.remove());
    else toast.remove();
  };
  const timer = setInterval(() => {
    if (toast.matches(":hover, :focus-within")) return;
    left -= 500;
    if (left <= 0) close();
  }, 500);
  toast.addEventListener("click", event => {
    if (event.target.closest("a, button")) close();
  });
}

let simulated = !navigator.webdriver;
const startedAt = Date.now();
const script = [[12, "leave", "00:00:5E:00:53:3C"], [25, "join", "00:00:5E:00:53:9D"], [40, "back", "00:00:5E:00:53:3C"]];
const roamers = ["00:00:5E:00:53:3C", "00:00:5E:00:53:8B"];
let shuffleAt = 0;
function happen(kind, mac) {
  const device = devices.find(item => item.mac === mac);
  if (kind === "leave") device.away = true;
  else {
    device.away = false;
    device.pending = false;
    device.arrived = Date.now();
  }
  if (kind === "join") {
    newcomers.unshift({mac, seen: "today at " + timeNow()});
    const refused = isBlocked(device);
    notify({
      icon: refused ? "lock" : "newcomer",
      title: refused ? "Refused a new device" : "New device on Wi-Fi",
      text: device.name + (refused ? " tried to join " + device.via + " at " + timeNow() + ". Only allowed devices can join." : " joined " + device.via + " at " + timeNow() + "."),
      action: {label: "Review", href: "#settings/security", jump: "#newcomer-list button"}
    });
  }
  shareRates();
  showDevices();
  showUsage();
  for (const listener of onPresence) listener(kind, device);
}
function simulate() {
  const seconds = (Date.now() - startedAt) / 1000;
  while (script.length && script[0][0] <= seconds) {
    const [, kind, mac] = script[0];
    if (kind === "join" && !bandsOn[devices.find(item => item.mac === mac).band]) {
      script[0][0] = seconds + 10;
      break;
    }
    script.shift();
    happen(kind, mac);
  }
  if (!script.length && Date.now() > shuffleAt) {
    if (shuffleAt) {
      const device = devices.find(item => item.mac === roamers[Math.floor(Math.random() * roamers.length)]);
      happen(device.away ? "back" : "leave", device.mac);
    }
    shuffleAt = Date.now() + 30000 + Math.random() * 30000;
  }
  if (mode() === "repeater" && linkUp()) {
    uplink.signal = uplink.base.signal + Math.round((Math.random() - 0.5) * 4);
    uplink.rate = Math.round(uplink.base.rate * (1 + (uplink.signal - uplink.base.signal) * 0.04));
    showUplink();
  }
}

function tick(sample = null) {
  const at = Date.now();
  const steps = Math.min(live.length, Math.max(1, Math.round((at - lastTick) / TICK)));
  for (let k = steps - 1; k >= 0; k--) {
    const rate = !feed ? liveSample(at - k * TICK) : k ? null : sample;
    live.push({at: at - k * TICK, rate, system: feed ? null : demoSystem(rate), ping: feed ? null : demoPing(rate)});
    live.shift();
  }
  lastTick = at;
  now = live.at(-1).rate || (feed ? now : [0, 0]);
  const minute = Math.floor(at / 60000);
  if (minute - latest > 1440) latest = minute - 1441;
  while (latest < minute) {
    latest++;
    day.push(feed ? null : sampleAt(latest));
    day.shift();
  }
  const current = live.filter(item => item.rate && Math.floor(item.at / 60000) === latest);
  if (current.length) day[1440] = [0, 1].map(channel => Math.round(current.reduce((sum, item) => sum + item.rate[channel], 0) / current.length));
  shareRates();
  readGauges();
  showGauges();
  showLatency();
  showStats();
  for (const graph of charts) graph.refresh();
  if (feed) showPorts();
  else {
    showFlow();
    showMetrics();
    showUsage();
    $("#port-list").innerHTML = portTiles(roles, true);
  }
  if (simulated) simulate();
  if (usageDue()) loadUsage();
  showSince();
  for (const listener of onTick) listener();
}

const megabits = (from, to, seconds) => from == null || to == null || to < from || seconds <= 0 ? 0 : (to - from) * 8 / 1e6 / seconds;
const mbps = (from, to, seconds) => Math.round(megabits(from, to, seconds));
const pace = (was, next, seconds) => ["tx", "rx"].map(key => Math.round(megabits(was?.[key], next[key], seconds) * 10) / 10);
const linkSpeed = speed => speed >= 1000 ? speed / 1000 + " Gbps" : speed + " Mbps";
function absorb(reading) {
  const before = feed;
  const {uplink: link} = reading;
  const seconds = before ? reading.uptime - before.uptime : 0;
  const total = before ? reading.cpu[0] - before.cpu[0] : 0;
  reading.load = Math.round(100 * (1 - (total > 0 ? (reading.cpu[1] - before.cpu[1]) / total : reading.cpu[1] / reading.cpu[0])));
  for (const [i, port] of reading.ports.entries()) {
    const was = before?.ports[i];
    const inbound = port.wan || port.uplink;
    port.rate = seconds > 0 ? [mbps(inbound ? was?.rx : was?.tx, inbound ? port.rx : port.tx, seconds), mbps(inbound ? was?.tx : was?.rx, inbound ? port.tx : port.rx, seconds)] : null;
  }
  for (const device of reading.devices) {
    const was = before?.devices.find(item => item.mac === device.mac);
    const port = reading.ports[device.port];
    device.rate = device.link === "wifi" ? pace(was, device, seconds) : port.devices === 1 ? pace(before?.ports[device.port], port, seconds) : null;
    device.trend = device.rate && (was?.trend ?? device.rate[0]) * 0.8 + device.rate[0] * 0.2;
    device.arrived = was ? was.arrived : before ? Date.now() : 0;
  }
  feed = reading;
  scenarios.live = {name: "This router", mode: reading.mode, down: !link.up, cutoff: reading.internet === false};
  scenario = "live";
  const net = {network: link.network || "the main router", band: link.band, channel: link.channel, signal: link.signal ?? -60, rate: link.rate ?? 0};
  uplink = {...net, base: net};
  apNet = {ip: link.ip || "Unknown", gateway: link.gateway || "Unknown"};
  if (reading.mode === "router") {
    roles.wan = link.port || 1;
    wanFacts = [["IP address", link.ip || "None"], ["Gateway", link.gateway || "None"]];
  }
  cables = reading.ports.map((port, i) => port.link ? {
    speed: port.speed ? linkSpeed(port.speed) : "Linked",
    peer: port.wan ? "Provider modem" : port.uplink ? "Main router" : port.devices === 1 && reading.devices.find(device => device.port === i)?.name || (port.devices ? plural(port.devices, "device") : ""),
    modem: port.wan,
    uplink: port.uplink,
    port: i
  } : null);
  for (const label of $$("[data-firmware]")) label.textContent = "MiWiFi " + reading.firmware;
  if (seconds <= 0 || before?.uplink.iface !== link.iface) return null;
  uplinkPace = [megabits(before.uplink.rx, link.rx, seconds), megabits(before.uplink.tx, link.tx, seconds)];
  return uplinkPace.map(Math.round);
}
async function readRouter() {
  return (await liveFetch("/rd08/live", TICK - 200)).json();
}
async function loadHistory(all) {
  const response = await liveFetch("/rd08/history", 10000).catch(() => null);
  const rows = response ? (await response.text()).trim().split("\n").map(line => line.split(" ")).filter(row => row.length === 4) : [];
  if (all) day.fill(null);
  for (let i = 1; i < rows.length; i++) {
    const [[from, fromIface, rx0, tx0], [to, toIface, rx1, tx1]] = [rows[i - 1], rows[i]];
    const seconds = to - from;
    const index = Math.floor(from / 60) - latest + 1440;
    if (fromIface !== toIface || seconds <= 0 || seconds > 150 || index < 0 || index >= 1440 || day[index]) continue;
    day[index] = [mbps(+rx0, +rx1, seconds), mbps(+tx0, +tx1, seconds)];
  }
}
let reached = true;
function showReach(ok) {
  reached = ok;
  views.overview.note = views.monitor.note = ok ? "Live from this router" : "Reconnecting to the router";
  $(".sample").dataset.state = ok ? "live" : "lost";
  showView();
}
let polling = false;
async function poll() {
  if (polling) return;
  polling = true;
  let sample = null;
  try {
    sample = absorb(await readRouter());
    if (!reached) showReach(true);
  } catch {
    if (reached) showReach(false);
  }
  polling = false;
  tick(sample);
}
async function goLive(reading) {
  const token = remembered(TOKEN);
  if (!token) return signInAgain();
  simulated = false;
  absorb(reading);
  for (const item of live) item.rate = item.system = item.ping = null;
  await loadHistory(true);
  now = day.slice(1437).findLast(Boolean) || [0, 0];
  onlineSince = null;
  wasOnline = online();
  bootedAt(Date.now() - reading.uptime * 1000);
  $(".pick.scenario").hidden = true;
  $(".mast-btn").href = stockPage(token, "web/logout");
  views.settings.note = "Live from this router";
  showReach(true);
  for (const listener of onMode) listener();
  readGauges();
  showGauges();
  showLatency();
  showPorts();
  showStats();
  for (const graph of charts) graph.refresh();
  run();
  document.documentElement.dataset.live = "";
  document.dispatchEvent(new Event("live"));
}

let ticker = 0;
function run() {
  clearInterval(ticker);
  ticker = document.hidden ? 0 : setInterval(feed ? poll : tick, TICK);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    if (feed) loadHistory(false).then(poll);
    else tick();
  }
  run();
});
run();
if (location.protocol === "http:" && !params.has("demo")) {
  readRouter().then(goLive, () => {}).finally(() => delete document.documentElement.dataset.probing);
}

const views = {
  overview: {title: "Network overview", note: "Live demo data"},
  monitor: {title: "Traffic monitor", note: "Live demo data"},
  settings: {title: "Settings", note: "Demo: nothing is saved"}
};
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
let shownView = "";
function showView() {
  const [hashView, hashSection] = location.hash.slice(1).split("/");
  const view = Object.hasOwn(views, hashView) ? hashView : "overview";
  const sections = $$("#subnav a:not([hidden])").map(link => link.dataset.section);
  const section = sections.includes(hashSection) ? hashSection : sections[0];
  if (view === "settings" && hashSection && hashSection !== section) return location.replace("#settings/" + section);
  shownView = view;
  document.documentElement.dataset.view = view;
  for (const name in views) $("#" + name + "-panel").hidden = name !== view;
  for (const box of $$(".section")) box.hidden = box.dataset.section !== section;
  for (const link of $$("#subnav a")) {
    if (link.dataset.section === section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  $("#page-title").textContent = views[view].title;
  $("#sample-label").textContent = views[view].note;
  document.title = (view === "settings" ? $("#subnav [aria-current]").textContent + " settings" : views[view].title) + " · Xiaomi BE6500 Pro";
  $('meta[name="theme-color"]').content = view === "monitor" || darkScheme.matches ? "#15191b" : "#f5f6f3";
  for (const link of $$("[data-nav]")) {
    if (link.dataset.nav === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", () => {
  const before = shownView;
  showView();
  if (shownView !== before) $("#page-title").focus({preventScroll: true});
  window.scrollTo(0, 0);
  if (shownView === "settings") {
    const nav = $("#subnav");
    const link = $("[aria-current]", nav);
    if (link.offsetLeft < nav.scrollLeft || link.offsetLeft + link.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = link.offsetLeft - 16;
  }
});
darkScheme.addEventListener("change", showView);
showView();
