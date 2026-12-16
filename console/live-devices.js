"use strict";

{
  const WRONG_PASSWORD = 1552;
  const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const LINKS = {0: ["wired", "Ethernet"], 1: ["wifi", "2.4 GHz", "band24"], 2: ["wifi", "5 GHz", "band5"], 3: ["guest", "Guest Wi-Fi"], 5: ["wifi", "5 GHz", "band5"]};
  const GLYPHS = {wired: "cable", wifi: "wifi", guest: "guest", other: "devices"};
  const KB_PER_MBPS = 125;
  const NO_RULES = {mode: "none", filter: false, rule: null, sites: [], steer: true};
  const MODES = ["block", "allow"];
  const JOIN_LISTS = [["#block-list", "blocked", "Block"], ["#allow-list", "allowed", "Allow"]];

  const firewallForm = $("#firewall-form");
  const accessForm = $("#access-form");
  const tell = (path, params) => routerCall(path, params, true);
  const upper = mac => String(mac || "").toUpperCase();
  const words = text => (text || "").split(" ").filter(Boolean);
  const siteList = text => [...new Set(lines(text || "").map(line => siteOf(line).toLowerCase()))];
  const fieldError = (field, message) => Object.assign(new Error(message), {field});

  let selfMac = "";
  let qosBand = false;
  let ready = false;
  let joinLists = [[], []];
  let joinRows = [];
  let joinBlocked = new Set();
  const loaded = new Map();

  async function challenge(password) {
    const [info, list] = await Promise.all([routerCall("xqsystem/init_info"), routerCall("misystem/devicelist"), loadCipher()]);
    const algorithm = info.newEncryptMode == 1 ? "SHA256" : "SHA1";
    const nonce = [0, list.mac, Math.floor(Date.now() / 1000), Math.floor(Math.random() * 10000)].join("_");
    return {nonce, proof: passwordProof(algorithm, nonce, password)};
  }
  async function changePassword(current, next) {
    if (current === next) throw fieldError("#admin-new", "Pick a password that differs from the current one.");
    const {nonce, proof} = await challenge(current);
    try {
      await tell("xqsystem/set_name_password", {nonce, oldPwd: proof, newPwd: sealed("SHA1", current, next), newPwd256: sealed("SHA256", current, next)});
    } catch (error) {
      throw error.code === WRONG_PASSWORD ? fieldError("#admin-current", BAD_PASSWORD) : error;
    }
  }
  async function verifyAdmin(password) {
    const {nonce, proof} = await challenge(password);
    const answer = await fetch("/cgi-bin/luci/api/xqsystem/login", {method: "POST", body: new URLSearchParams({username: "admin", password: proof, logtype: "2", nonce}), cache: "no-store", signal: AbortSignal.timeout(10000)})
      .then(response => response.json()).catch(() => ({unreachable: true}));
    if (answer.unreachable) throw new Error(UNREACHABLE);
    if (answer.code != 0) throw new Error(BAD_PASSWORD);
  }

  const clients = answer => (answer.list || []).filter(item => ![1, 8].includes(Number(item.isap)));
  function deviceOf(item, self) {
    const mac = upper(item.mac);
    const [link, via, band] = LINKS[item.type] || ["other", "Connected"];
    const ip = (Array.isArray(item.ip) ? item.ip : []).map(entry => entry.ip).find(isIpv4) || "";
    const name = item.name || item.oname || mac;
    return {mac, name, glyph: kindGlyph(name) || GLYPHS[link], link, via, band, ip, host: Number(ip.split(".")[3]) || 0, self: mac === self, share: [0, 0], rate: [0, 0], live: true};
  }
  async function pooled(items, work) {
    const queue = [...items];
    await Promise.all([1, 2, 3, 4].map(async () => {
      while (queue.length) await work(queue.shift());
    }));
  }
  async function rulesOf({mac, band}) {
    const [access, plans, sites, steer] = await Promise.all([
      routerCall("misystem/netacctl_status", {mac}),
      routerCall("misystem/parctl_info", {mac}),
      routerCall("misystem/parctl_get_url", {mac, mode: "black"}),
      band && routerCall("misystem/get_dev_bsd", {mac})
    ]);
    return {mode: access.status?.mode || "none", filter: access.status?.urlfilter?.mode === "black", rule: plans.info?.[0] || null, sites: sites.list || [], steer: steer ? steer.mode == 0 : true};
  }
  function prefsOf(device, rules, limit = {}) {
    const {rule} = rules;
    const mbps = value => value > 0 ? String(Math.max(1, Math.round(value / KB_PER_MBPS))) : "";
    return {
      name: device.name,
      internet: rules.mode !== "limited",
      steer: rules.steer,
      limit: limit.upmax > 0 || limit.downmax > 0,
      down: mbps(limit.downmax),
      up: mbps(limit.upmax),
      schedule: rule?.enable == 1 && rules.mode !== "none",
      days: rule ? String(rule.frequency).split(",").map(day => WEEK[day - 1]).filter(Boolean).join(" ") : "mon tue wed thu fri",
      from: rule?.timeseg?.to || "08:00",
      to: rule?.timeseg?.from || "21:00",
      filter: rules.filter,
      sites: rules.sites.join("\n")
    };
  }

  async function loadDevices() {
    const [list, qos] = await Promise.all([routerCall("misystem/devicelist", {mlo: 1}), routerCall("misystem/qos_info")]);
    selfMac = upper(list.mac);
    qosOn = qos.status?.on == 1;
    qosBand = qos.band?.upload > 0 && qos.band?.download > 0;
    const limits = new Map((qos.list || []).map(item => [upper(item.mac), item.qos]));
    const found = clients(list).map(item => deviceOf(item, selfMac));
    const rules = new Map(found.map(device => [device.mac, NO_RULES]));
    if (mode() === "router") await pooled(found, async device => rules.set(device.mac, await rulesOf(device)));
    loaded.clear();
    for (const device of found) {
      loaded.set(device.mac, rules.get(device.mac));
      prefs[device.mac] = prefsOf(device, rules.get(device.mac), limits.get(device.mac));
      device.paused = !prefs[device.mac].internet;
    }
    for (const group of [devices, known]) group.splice(0, group.length, ...group.filter(device => !device.live), ...found);
    ready = true;
    if (!loaded.has(deviceMac)) deviceMac = found[0]?.mac || deviceMac;
    deviceForm.hidden = !found.length;
    $("#device-empty").hidden = found.length > 0;
    peopleChanged();
    showConflicts();
    if (found.length) rebase(deviceForm, prefs[deviceMac], true);
  }
  async function saveSites(mac, before, after) {
    for (const url of before.filter(site => !after.includes(site))) await tell("misystem/parctl_set_url", {mac, mode: "black", opt: 1, url});
    for (const url of after.filter(site => !before.includes(site))) await tell("misystem/parctl_set_url", {mac, mode: "black", opt: 0, url});
  }
  async function saveRule(mac, rule, state) {
    if (!state.schedule && !rule) return;
    const plan = state.schedule
      ? {frequency: words(state.days).map(day => WEEK.indexOf(day) + 1).join(","), timeseg: state.to + "-" + state.from}
      : {frequency: String(rule.frequency), timeseg: rule.timeseg.from + "-" + rule.timeseg.to};
    const values = {mac, enable: bit(state.schedule), ...plan};
    await (rule ? tell("misystem/parctl_update", {id: rule.id, ...values}) : tell("misystem/parctl_add", values));
  }
  async function saveDevice(state, before) {
    const mac = deviceMac;
    const device = byMac(mac);
    const was = loaded.get(mac);
    const changed = changes(state, before);
    const limitChanged = state.limit && ["limit", "down", "up"].some(changed);
    if (limitChanged && !qosBand) throw new Error("Set your line speed in the QoS section first. Speed limits need it.");
    if (changed("name")) await tell("xqsystem/set_device_nickname", {mac, name: state.name});
    const clearLimit = !state.limit && before.limit;
    if (clearLimit && feed.firmware !== "1.1.123") await tell("misystem/qos_offlimit", {mac});
    else if (limitChanged || clearLimit) {
      const maxup = clearLimit ? 0 : state.up * KB_PER_MBPS;
      const maxdown = clearLimit ? 0 : state.down * KB_PER_MBPS;
      await tell("misystem/qos_limits", {data: JSON.stringify([{mac, maxup, maxdown}])});
    }
    if (state.filter) await saveSites(mac, was.sites, siteList(state.sites));
    if (state.filter !== was.filter) await tell("misystem/parctl_set_filter", {mac, mode: state.filter ? "black" : "none"});
    if (["schedule", "days", "from", "to"].some(changed)) await saveRule(mac, was.rule, state);
    const access = !state.internet ? "limited" : state.schedule ? "time" : "none";
    if (access !== was.mode) await tell("misystem/netacctl_set", {mac, mode: access, enable: 1});
    if (changed("steer")) {
      await tell("misystem/set_dev_bsd", {mac, mode: state.steer ? 0 : device.band === "band5" ? 2 : 1});
      await wifiRestarted(deviceForm);
    }
    await loadDevices();
    return prefs[mac];
  }
  const deviceConfirm = (state, before) => "steer" in state && state.steer !== before.steer ? {
    title: "Restart Wi-Fi?",
    body: "Wi-Fi restarts to apply this. Wireless devices drop off for about a minute.",
    action: "Restart Wi-Fi"
  } : null;
  const noDevices = () => ready ? "No devices are connected right now." : "";

  async function loadFirewall() {
    const [spi, flood, ping, guard] = await Promise.all([
      routerCall("xqsystem/get_spi_firewall"),
      routerCall("xqsystem/get_dos_firewall"),
      routerCall("xqsystem/get_wanping_firewall"),
      routerCall("xqnetwork/get_gw_security")
    ]);
    firewallNow = {spi: spi.spi_firewall != 0, flood: flood.dos_firewall == 1, ping: ping.wanping_firewall == 0, arp: guard.enable == 1};
    rebase(firewallForm, firewallNow, true);
  }
  async function saveFirewall(state, before) {
    const changed = changes(state, before);
    if (changed("spi")) await tell("xqsystem/set_spi_firewall", {spi_firewall: bit(state.spi)});
    if (changed("flood")) await tell("xqsystem/set_dos_firewall", {dos_firewall: bit(state.flood)});
    if (changed("ping")) await tell("xqsystem/set_wanping_firewall", {wanping_firewall: bit(!state.ping)});
    if (changed("arp")) await tell("xqnetwork/set_gw_security", {on: bit(state.arp)});
    await loadFirewall();
    return firewallNow;
  }

  const joinRow = (device, verb) =>
    '<li><span class="device-icon">' + icon(device.glyph) + '</span><span class="device-name"><span>' + escapeHtml(device.name) + '</span><small>' +
    device.mac + (device.self ? " · This device" : device.via ? " · " + device.via : " · Offline") + '</small></span>' +
    '<button type="button" class="switch" role="switch" aria-checked="false" aria-label="' + verb + ' ' + escapeHtml(device.name) + '" data-mac="' + device.mac + '"></button></li>';
  async function loadJoin() {
    const [black, white, list] = await Promise.all([
      routerCall("xqnetwork/wifi_macfilter_info", {model: 0}),
      routerCall("xqnetwork/wifi_macfilter_info", {model: 1}),
      routerCall("misystem/devicelist", {mlo: 1})
    ]);
    const self = upper(list.mac);
    const online = clients(list).map(item => deviceOf(item, self));
    const entries = [black, white].map(answer => answer.macfilter || []);
    joinLists = entries.map(group => group.map(entry => upper(entry.mac)).sort());
    const listedOnly = new Map(entries.flat().map(entry => [upper(entry.mac), {mac: upper(entry.mac), name: entry.name || upper(entry.mac), glyph: "devices", self: upper(entry.mac) === self}]));
    for (const device of online) listedOnly.delete(device.mac);
    joinRows = [...online.filter(device => device.link !== "wired" || joinLists.flat().includes(device.mac)), ...listedOnly.values()];
    for (const [list, , verb] of JOIN_LISTS) {
      $(list).innerHTML = joinRows.length ? joinRows.map(device => joinRow(device, verb)).join("") : '<li class="quiet"><span>No Wi-Fi devices are connected right now.</span></li>';
    }
    const kind = black.enable == 1 ? MODES[black.model] || "block" : "anyone";
    joinBlocked = new Set(kind === "block" ? joinLists[0] : kind === "allow" ? online.filter(device => device.link !== "wired" && !joinLists[1].includes(device.mac)).map(device => device.mac) : []);
    accessNow = {mode: kind, blocked: joinLists[0].join(" "), allowed: joinLists[1].join(" ")};
    rebase(accessForm, accessNow, true);
    applyAccess();
  }
  function joinSync(raw) {
    for (const [list, key] of JOIN_LISTS) {
      const chosen = words(raw[key]);
      for (const toggle of $$("[data-mac]", $(list))) toggle.setAttribute("aria-checked", String(chosen.includes(toggle.dataset.mac)));
    }
  }
  function toggleJoin(event) {
    const toggle = event.target.closest("[data-mac]");
    if (!toggle) return;
    const list = toggle.closest("ul");
    toggle.setAttribute("aria-checked", String(!isOn(toggle)));
    $('[data-key="' + JOIN_LISTS.find(([id]) => list.matches(id))[1] + '"]', accessForm).value = $$("[data-mac]", list).filter(isOn).map(item => item.dataset.mac).sort().join(" ");
    accessForm.dispatchEvent(new Event("input"));
  }
  function joinProblem(state) {
    const self = joinRows.find(device => device.self);
    if (state.mode === "block" && self && words(state.blocked).includes(self.mac)) return "You are using " + self.name + ". Blocking it cuts this console off.";
    if (state.mode === "allow" && !words(state.allowed).length) return "Allow at least one device. With an empty list no device can join.";
    if (state.mode === "allow" && self?.via && self.link !== "wired" && !words(state.allowed).includes(self.mac)) return "Keep " + self.name + " allowed. You are using it, and it would lose Wi-Fi.";
    return "";
  }
  async function saveJoin(state, before) {
    if (state.mode !== "anyone") {
      const model = MODES.indexOf(state.mode);
      const chosen = words(state[JOIN_LISTS[model][1]]);
      const added = chosen.filter(mac => !joinLists[model].includes(mac));
      if (added.length) await tell("xqnetwork/edit_device", {mac: added.join(";"), model, option: 0});
      for (const mac of joinLists[model].filter(mac => !chosen.includes(mac))) await tell("xqnetwork/edit_device", {mac, model, option: 1});
    }
    if (state.mode !== before.mode) await tell("xqnetwork/set_wifi_macfilter", state.mode === "anyone" ? {model: MODES.indexOf(before.mode), enable: 0} : {model: MODES.indexOf(state.mode), enable: 1});
    await settle(statusOf(cardOf(accessForm)), "Applying the list. Devices that are not allowed drop off Wi-Fi.", false);
    await loadJoin();
    return accessNow;
  }

  wiring.push(() => {
    for (const device of known) device.pending = true;
    newcomers.length = 0;
    $("#newcomer-list").nextElementSibling.textContent = "This firmware does not record when a device first joins.";
    unavailable(cardOf($("#newcomer-list")));
    $("#block-list").innerHTML = $("#allow-list").innerHTML = "";
    showNewcomers();
    showDeviceRows();
    onTick.push(() => {
      if (!listed().length) showDeviceRows();
    });
    accessForm.addEventListener("click", toggleJoin);
    Object.assign(deviceForm, {save: saveDevice});
    Object.assign(firewallForm, {save: saveFirewall});
    Object.assign(accessForm, {save: saveJoin});
    Object.assign(real, {changePassword, verifyAdmin, noDevices, deviceConfirm, joinSync, joinProblem, blocked: () => joinBlocked});
    connect([$("#device-rows"), deviceForm], loadDevices);
    connect([firewallForm], loadFirewall);
    connect([accessForm], loadJoin);
    connect([$("#admin-form")], async () => {});
  });
}
