"use strict";

{
  const QOS_MODES = {auto: 3, game: 4, web: 5, video: 6, priority: 1};
  const PROTOCOLS = ["", "TCP", "UDP", "TCP and UDP"];
  const FIREWALL = "The firewall is restarting. Connections from the internet pause for a few seconds.";
  const qosForm = $("#qos-form");
  const smartForm = $("#smart-form");
  const smartList = $("#smart-devices");
  const upnpForm = $("#upnp-form");
  const dmzForm = $("#dmz-form");
  const pickers = [$("#dmz-device"), $("#rule-device")];
  let routerDevices = [];
  let deviceRead = null;
  let qosNow = null;
  let smartNow = null;
  let upnpMaps = [];

  const nameAt = ip => routerDevices.find(device => device.ip === ip)?.name || ip;
  const toMbps = kbytes => Number(kbytes) > 0 ? String(Math.round(Number(kbytes) / 12.8) / 10) : "no limit";
  const missing = (items, from) => items.filter(item => !from.some(other => other.toUpperCase() === item.toUpperCase()));
  const line = (name, detail, side) =>
    '<li><span class="device-icon">' + icon("devices") + '</span><span class="device-name">' + escapeHtml(name) + '<small>' + escapeHtml(detail) + '</small></span><span class="connection addr">' + escapeHtml(side) + '</span></li>';

  function readDevices() {
    deviceRead ??= routerCall("misystem/devicelist").then(({list = []}) => {
      routerDevices = list.filter(item => item.isap != 8).map(item => ({mac: item.mac.toUpperCase(), name: item.name || item.mac, ip: (Array.isArray(item.ip) ? item.ip[0]?.ip : item.ip) || ""}));
    }).finally(() => { deviceRead = null; });
    return deviceRead;
  }
  function fillPickers() {
    for (const select of pickers) {
      const value = select.value;
      select.innerHTML = routerDevices.filter(device => device.ip).map(device =>
        '<option value="' + device.ip + '" data-name="' + escapeHtml(device.name) + '" data-mac="' + device.mac + '">' + escapeHtml(device.name) + ' (' + device.ip + ')</option>').join("");
      if (!isIpv4(value)) continue;
      offer(select, value, value);
      select.value = value;
    }
    ruleHint();
  }
  function removable(list, items, remove, restore) {
    const status = statusOf(cardOf(list));
    const fail = error => say(status, icon("alert") + escapeHtml(error.message), "bad");
    // Capture runs before listCard's own handler, which would only drop the row on this page.
    list.addEventListener("click", async event => {
      const button = event.target.closest("[data-remove]");
      if (!button) return;
      event.stopPropagation();
      const index = Number(button.dataset.remove);
      const item = items[index];
      const label = escapeHtml(button.getAttribute("aria-label").replace(/^Remove /, ""));
      say(status, "Removing " + label, "neutral");
      list.inert = true;
      try {
        await remove(item);
      } catch (error) {
        return fail(error);
      } finally {
        list.inert = false;
      }
      say(status, "Removed " + label + '. <button type="button" class="undo">Undo</button>', "neutral");
      const undo = $(".undo", status);
      undo.addEventListener("click", async () => {
        undo.disabled = true;
        try {
          await restore(item);
          say(status, icon("check") + "Restored " + label);
        } catch (error) {
          fail(error);
        }
      }, {once: true});
      const next = list.children[index] || list.lastElementChild;
      (next ? $("[data-remove]", next) : undo).focus();
    }, true);
  }

  async function loadQos() {
    qosNow = await routerCall("misystem/qos_info");
    const {status, band} = qosNow;
    const whole = value => Number(value) > 0 ? String(Math.max(1, Math.round(value))) : "";
    qosOn = status.on == 1;
    const values = {on: qosOn, mode: Object.keys(QOS_MODES).find(key => QOS_MODES[key] == status.mode) || "auto", down: whole(band.download), up: whole(band.upload)};
    rebase(qosForm, values, true);
    showConflicts();
    return values;
  }
  async function saveQos(state, before) {
    const changed = changes(state, before);
    if (state.on && (changed("down") || changed("up"))) await routerCall("misystem/set_band", {upload: state.up, download: state.down, manual: 1}, true);
    if (changed("on")) await routerCall("misystem/qos_switch", {on: bit(state.on)}, true);
    if (state.on && QOS_MODES[state.mode] != qosNow.status.mode) await routerCall("misystem/qos_mode", {mode: QOS_MODES[state.mode]}, true);
    return loadQos();
  }
  const limitRows = () => (qosNow?.list || []).filter(item => Number(item.qos?.upmax) > 0 || Number(item.qos?.downmax) > 0).map(item =>
    line(item.name || item.mac, qosOn ? "Active" : "Waiting for QoS", toMbps(item.qos.downmax) + " / " + toMbps(item.qos.upmax) + " Mbps"));

  async function testSpeed() {
    let answer;
    try {
      answer = await routerCall("misystem/bandwidth_test", {new: 1}, true);
    } catch (error) {
      throw error.message === UNREACHABLE ? error : new Error("The speed test did not finish. Check that the router is online, then try again.");
    }
    return {down: Math.round(answer.bandwidth), up: Math.round(answer.bandwidth2)};
  }
  async function loadSpeed() {
    const last = await routerCall("misystem/bandwidth_test", {history: 1});
    if (Number(last.bandwidth) > 0) showSpeed({down: Math.round(last.bandwidth), up: Math.round(last.bandwidth2)});
  }

  async function loadVpn() {
    const [{list = [], current = {}}, state] = await Promise.all([routerCall("xqsystem/vpn"), routerCall("xqsystem/vpn_status")]);
    vpns.splice(0, vpns.length, ...list.map(item => ({id: item.id, name: item.oname, proto: item.proto.toUpperCase(), server: item.server, user: item.username, password: item.password})));
    vpnLive = state.status == 0 ? vpns.find(vpn => vpn.id === current.id) || null : null;
    vpnSince = Date.now() - (Number(state.uptime) || 0) * 1000;
    vpnList.render();
    showConflicts();
  }
  async function switchVpn(vpn, on) {
    await routerCall("xqsystem/vpn_switch", {conn: bit(on), id: vpn.id}, true);
    if (!on) return false;
    for (let tries = 0; tries < 15; tries++) {
      await wait(2000);
      const {status, errcode} = await routerCall("xqsystem/vpn_status");
      if (status == 0) return true;
      if (status == 2 || errcode) break;
    }
    await routerCall("xqsystem/vpn_switch", {conn: 0, id: vpn.id}, true);
    return false;
  }
  async function addVpn(vpn) {
    await routerCall("xqsystem/set_vpn", {oname: vpn.name, proto: vpn.proto.toLowerCase(), server: vpn.server, username: vpn.user, password: vpn.password}, true);
    await loadVpn();
  }
  async function removeVpn(vpn) {
    if (vpn === vpnLive) await routerCall("xqsystem/vpn_switch", {conn: 0, id: vpn.id}, true);
    await routerCall("xqsystem/del_vpn", {id: vpn.id}, true);
    await loadVpn();
  }

  function smartRows(chosen, names) {
    const rows = new Map(routerDevices.map(device => [device.mac, device.name]));
    for (const mac of chosen) if (!rows.has(mac)) rows.set(mac, names[mac] || names[mac.toLowerCase()] || mac);
    smartList.innerHTML = [...rows].map(([mac, name]) =>
      '<li><span class="device-icon">' + icon("devices") + '</span><span class="device-name">' + escapeHtml(name) + '</span><button type="button" class="switch" role="switch" aria-checked="false" aria-label="Use the VPN on ' + escapeHtml(name) + '" data-mac="' + mac + '"></button></li>'
    ).join("") || '<li class="quiet">No device has joined this router yet.</li>';
  }
  async function loadSmart() {
    const [{info}] = await Promise.all([routerCall("misystem/smartvpn_info"), readDevices()]);
    smartNow = info;
    const chosen = (info.mlist || []).map(mac => mac.toUpperCase()).sort();
    smartRows(chosen, info.name || {});
    const values = {route: info.switch != 1 ? "all" : info.mode == 2 ? "devices" : "sites", sites: (info.ulist || []).join("\n"), macs: chosen.join(",")};
    rebase(smartForm, values, true);
    return values;
  }
  function tickSmart(state) {
    const chosen = String(state.macs || "").split(",");
    for (const toggle of $$("[data-mac]", smartList)) toggle.setAttribute("aria-checked", String(chosen.includes(toggle.dataset.mac)));
  }
  function toggleSmart(event) {
    const toggle = event.target.closest("[data-mac]");
    if (!toggle) return;
    toggle.setAttribute("aria-checked", String(!isOn(toggle)));
    $('[data-key="macs"]', smartForm).value = $$("[data-mac]", smartList).filter(isOn).map(other => other.dataset.mac).sort().join(",");
    recheck(smartForm);
  }
  async function saveSmart(state) {
    const live = vpnLive;
    const mode = {sites: 1, devices: 2}[state.route];
    if (live) await routerCall("xqsystem/vpn_switch", {conn: 0, id: live.id}, true);
    if (!mode && smartNow.switch == 1) await routerCall("misystem/smartvpn_switch", {enable: 0, mode: smartNow.mode}, true);
    if (mode && (smartNow.switch != 1 || smartNow.mode != mode)) await routerCall("misystem/smartvpn_switch", {enable: 1, mode}, true);
    if (mode === 1) {
      const sites = [...new Set(lines(state.sites).map(siteOf))];
      const before = smartNow.ulist || [];
      for (const url of missing(sites, before)) await routerCall("misystem/smartvpn_url", {url, opt: 0}, true);
      for (const url of missing(before, sites)) await routerCall("misystem/smartvpn_url", {url, opt: 1}, true);
    }
    if (mode === 2) {
      const macs = state.macs.split(",");
      const before = smartNow.mlist || [];
      for (const [opt, list] of [[0, missing(macs, before)], [1, missing(before, macs)]]) if (list.length) await routerCall("misystem/smartvpn_mac", {macs: list.join(","), opt}, true);
    }
    const values = await loadSmart();
    if (!live) return values;
    const back = await switchVpn(live, true);
    await loadVpn();
    if (!back) throw new Error("Saved, but the VPN did not reconnect. Connect it again in the VPN card above.");
    return values;
  }

  async function loadForwarding() {
    const [ports, ranges] = await Promise.all([routerCall("xqsystem/portforward", {ftype: 1}), routerCall("xqsystem/portforward", {ftype: 2}), readDevices()]);
    const rule = (item, ext, port) => ({name: item.name, proto: PROTOCOLS[item.proto], ext, port, ip: item.destip, who: nameAt(item.destip)});
    rules.splice(0, rules.length,
      ...(ports.list || []).map(item => rule(item, [Number(item.srcport), Number(item.srcport)], Number(item.destport))),
      ...(ranges.list || []).map(item => rule(item, [Number(item.srcport.f), Number(item.srcport.t)], Number(item.srcport.f))));
    fillPickers();
    ruleList.render();
  }
  const restartFirewall = () => settle(statusOf(cardOf($("#forward-list"))), FIREWALL, false);
  async function addRule(rule) {
    const ip = rule.ip || $("#rule-device").value;
    if (!ip) throw new Error("Pick the device that takes the connections.");
    const [first, last] = rule.ext;
    const base = {name: rule.name, proto: PROTOCOLS.indexOf(rule.proto), ip};
    if (first === last) await routerCall("xqsystem/add_redirect", {...base, sport: first, dport: rule.port}, true);
    else await routerCall("xqsystem/add_range_redirect", {...base, fport: first, tport: last}, true);
    await restartFirewall();
    await loadForwarding();
  }
  async function removeRule(rule) {
    await routerCall("xqsystem/delete_redirect", {port: rule.ext[0], proto: PROTOCOLS.indexOf(rule.proto)}, true);
    await restartFirewall();
    await loadForwarding();
  }

  async function loadUpnp() {
    const [answer] = await Promise.all([routerCall("xqsystem/upnp"), readDevices()]);
    upnpOn = answer.status == 1;
    upnpMaps = answer.list || [];
    rebase(upnpForm, {on: upnpOn}, true);
    showMappings();
    return {on: upnpOn};
  }
  async function saveUpnp(state) {
    await routerCall("xqsystem/upnp_switch", {switch: bit(state.on)}, true);
    return loadUpnp();
  }
  const mappingRows = () => upnpMaps.map(item => line(nameAt(item.ip), item.name || "An app", item.protocol + " " + item.rport));

  async function loadDmz() {
    const [answer] = await Promise.all([routerCall("xqsystem/dmz"), readDevices()]);
    fillPickers();
    const on = answer.status == 1;
    if (on) offer($("#dmz-device"), answer.ip, answer.ip);
    const values = {on, device: on ? answer.ip : $("#dmz-device").value};
    rebase(dmzForm, values, true);
    return values;
  }
  async function saveDmz(state) {
    if (state.on) await routerCall("xqsystem/set_dmz", {ip: state.device}, true);
    else {
      await routerCall("xqsystem/dmz_off", {}, true);
      await routerCall("xqsystem/dmz_reload", {}, true);
    }
    await settle(statusOf(cardOf(dmzForm)), FIREWALL, false);
    return loadDmz();
  }

  wiring.push(() => {
    qosForm.save = saveQos;
    smartForm.save = saveSmart;
    upnpForm.save = saveUpnp;
    dmzForm.save = saveDmz;
    $("#vpn-form").add = addVpn;
    $("#forward-form").add = addRule;
    Object.assign(real, {speedTest: testSpeed, vpnSwitch: switchVpn, qosLimits: limitRows, mappings: mappingRows, smartDevices: tickSmart, fillPickers});
    removable($("#vpn-list"), vpns, removeVpn, addVpn);
    removable($("#forward-list"), rules, removeRule, addRule);
    smartList.addEventListener("click", toggleSmart);
    $('#qos-mode option[value="priority"]').disabled = true;
    $("#qos-priority").innerHTML = "";
    unwired($('[data-key="xiaomi"]', smartForm).closest(".toggle"));
    connect([qosForm], loadQos);
    connect([$("#speed-run")], loadSpeed);
    connect([$("#vpn-list")], loadVpn);
    connect([smartForm], loadSmart);
    connect([$("#forward-list")], loadForwarding);
    connect([upnpForm], loadUpnp);
    connect([dmzForm], loadDmz);
    unavailable(cardOf($("#trigger-list")));
  });
}
