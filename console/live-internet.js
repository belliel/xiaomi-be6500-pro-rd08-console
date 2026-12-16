"use strict";

const WAN_TYPES = ["dhcp", "pppoe", "static"];
const WAN_FIELDS = ["type", "user", "pppoe", "ip", "mask", "gateway", "dns", "dns1", "dns2", "mtu"];
const PPPOE_MTU = 1492;
const IPV6_TYPES = {off: "off", native: "auto", dhcpv6: "native", pppoev6: "pppoe", static: "static", passthrough: "pass"};
const IPV6_MODES = Object.fromEntries(Object.entries(IPV6_TYPES).map(([mode, type]) => [type, mode]));
const IPV6_FIELDS = ["type", "nat6", "same", "user", "password", "address", "gateway", "lanPrefix", "prefix", "dns"];
const DDNS = {
  "1.1.26": {
    ids: {noip: 1, oray: 2, pubyun: 3, dyn: 4},
    read: id => routerCall("xqnetwork/get_server", {id}),
    add: "xqnetwork/add_server", toggle: "xqnetwork/server_switch"
  },
  "1.1.123": {
    ids: {oray: 1, noip: 2, pubyun: 3, dyn: 9},
    read: id => routerCall("xqnetwork/ddns_get_server", {id}, true),
    add: "xqnetwork/ddns_add", toggle: "xqnetwork/ddns_switch"
  }
};
const wanForm = $("#wan-form");
const ipv6Form = $("#ipv6-form");
const ddnsForm = $("#ddns-form");
const dualWanForm = $("#dualwan-form");
const iptvForm = $("#iptv-form");
const guestForm = $("#guest-form");
let wanInfo = {};
let wan6Cfg = {};
let lan6Cfg = {};
let ipv6Enabled = 1;
let ddnsList = null;
let multiwan = {};
let iptvInfo = {};
let guestShare = {};
let guestBand = null;

const wanDetails = () => wanInfo.details && !Array.isArray(wanInfo.details) ? wanInfo.details : {};
async function restarting(form, message, seconds) {
  const status = statusOf(cardOf(form));
  say(status, message, "neutral");
  await wait(seconds * 1000);
  await settle(status, message, false);
}

async function loadWan() {
  ({info: wanInfo} = await routerCall("xqnetwork/wan_info"));
  const details = wanDetails();
  const dns = Array.isArray(details.dns) ? details.dns : [];
  const type = WAN_TYPES.includes(details.wanType) ? details.wanType : "dhcp";
  wanNow = {
    type, user: details.username || "", pppoe: details.password || "",
    ip: details.ipaddr || "", mask: details.netmask || "255.255.255.0", gateway: details.gateway || "",
    dns: dns.length ? "custom" : "auto", dns1: dns[0] || "", dns2: dns[1] || "",
    mtu: String(wanInfo.mtu || (type === "pppoe" ? 1480 : 1500)), mac: (wanInfo.mac || "").toUpperCase()
  };
  rebase(wanForm, wanNow, true);
  wanLive.dns = [wanInfo.dnsAddrs, wanInfo.dnsAddrs1].filter(Boolean).join(", ");
  showInternet();
  recheck(ipv6Form);
  return wanNow;
}
async function saveWan(state, before) {
  const changed = changes(state, before);
  if (state.type === "pppoe" && Number(state.mtu) > PPPOE_MTU) throw new Error("PPPoE allows an MTU up to " + PPPOE_MTU + ". Lower it under More options.");
  if (WAN_FIELDS.some(changed)) {
    const custom = state.dns === "custom";
    const details = wanDetails();
    const params = {wanType: state.type, autoset: bit(!custom), mtu: state.mtu, dns1: custom ? state.dns1 : "", dns2: custom ? state.dns2 : ""};
    if (state.type === "pppoe") Object.assign(params, {pppoeName: state.user, pppoePwd: state.pppoe, service: details.service || "", special: details.wanType === "pppoe" ? wanInfo.special ?? 0 : 1});
    if (state.type === "static") Object.assign(params, {staticIp: state.ip, staticMask: state.mask, staticGateway: state.gateway});
    await routerCall("xqnetwork/set_wan", params, true);
  }
  if (changed("mac")) await routerCall("xqnetwork/mac_clone", {mac: state.mac.toUpperCase()});
  await restarting(wanForm, "Reconnecting to the internet. This takes up to a minute.", 8);
  for (const started = Date.now(); !online() && Date.now() - started < 60000;) await wait(2000);
  return loadWan();
}

// The firmware answers code 1 when the IPv6 firewall is on, which routerCall would treat as a refusal.
async function ipv6Firewall() {
  let answer;
  try {
    answer = await (await fetch(stockPage(remembered(TOKEN), "api/xqnetwork/get_ipv6_firewall"), {cache: "no-store", signal: AbortSignal.timeout(10000)})).json();
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (answer.code == 401 || answer.code == 403) return signInAgain();
  return answer.code == 1;
}
async function loadIpv6() {
  const [{wan6_cfg: cfg}, {lan6_cfg: lan}, {wan6_info: info}, toggle, firewall] = await Promise.all([
    routerCall("xqnetwork/get_wan6_v2"), routerCall("xqnetwork/get_lan6_v2"), routerCall("xqnetwork/get_wan6_info_v2"), routerCall("xqnetwork/get_wan6_switch_v2"), ipv6Firewall()
  ]);
  [wan6Cfg, lan6Cfg, ipv6Enabled] = [cfg, lan, toggle.enabled];
  const type = IPV6_TYPES[cfg.ipv6_mode] || cfg.ipv6_mode;
  offer($("#ipv6-type"), type, "Tunnel " + cfg.ipv6_mode);
  ipv6Hints[type] ??= "A tunnel set up earlier. Pick another connection to replace it.";
  const fixed = cfg.ipv6_mode === "static";
  ipv6Now = {
    type, nat6: cfg.nat6_enabled == 1, same: cfg.use_pppoev4 != 0, user: cfg.username || "", password: cfg.password || "",
    address: fixed && cfg.ip6addr || "", gateway: fixed && cfg.ip6gw || "", lanPrefix: fixed && cfg.ip6prefix || "",
    prefix: String(fixed && cfg.ip6prefixlen || lan.ip6assign || 64), dns: fixed && cfg.dns?.[0] || "", firewall
  };
  rebase(ipv6Form, ipv6Now, true);
  Object.assign(wanLive, {address6: info.up && info.ip6addr?.[0] || "", prefix6: info.up && info.lan_ip6prefix?.[0] || ""});
  showInternet();
  return ipv6Now;
}
function ipv6Params(state) {
  const params = {ipv6_mode: IPV6_MODES[state.type] || state.type};
  if (state.type !== "auto") params.automode = 0;
  const dns = wan6Cfg.peerdns == 0 && wan6Cfg.dns ? {dns1: wan6Cfg.dns[0] || "", dns2: wan6Cfg.dns[1] || ""} : {};
  if (state.type === "auto") Object.assign(params, dns);
  if (state.type === "native") Object.assign(params, dns, {nat6_enabled: bit(state.nat6)}, state.nat6 && {ip6prefix: wan6Cfg.nat6_enabled == 1 && wan6Cfg.ip6prefix || "fd00::", ip6prefixlen: wan6Cfg.ip6prefixlen || 64});
  if (state.type === "pppoe") Object.assign(params, dns, {nat6_enabled: 0, use_pppoev4: bit(state.same)}, !state.same && {ipv6DialAccount: state.user, ipv6DialPassword: state.password});
  if (state.type === "static") Object.assign(params, {ip6addr: state.address, ip6gw: state.gateway, ip6prefix: state.lanPrefix, ip6prefixlen: state.prefix, dns1: state.dns, dns2: ""});
  return params;
}
async function saveIpv6(state, before) {
  const changed = changes(state, before);
  const notes = [];
  if (IPV6_FIELDS.some(changed)) {
    if (state.type === "pass" && wanNow.type === "pppoe") throw new Error("Passthrough does not work over a PPPoE connection. Pick another IPv6 connection.");
    if (ipv6Enabled != 1 && state.type !== "off") await routerCall("xqnetwork/set_wan6_switch_v2", {enabled: 1}, true);
    await routerCall("xqnetwork/set_wan6_v2", ipv6Params(state), true);
    notes.push("The IPv6 connection is restarting. The internet may drop for up to a minute.");
    const assign = state.type === "static" ? Number(state.prefix) : 64;
    if (state.type !== "off" && assign !== Number(lan6Cfg.ip6assign)) {
      await routerCall("xqnetwork/set_lan6_v2", {mode: lan6Cfg.mode ?? 0, ip6assign: assign}, true);
      notes.push("Wired devices drop off for a few seconds.");
    }
  }
  if (state.firewall !== undefined && changed("firewall")) await routerCall("xqnetwork/set_ipv6_firewall", {mode: bit(state.firewall)}, true);
  if (notes.length) await restarting(ipv6Form, notes.join(" "), 8);
  return loadIpv6();
}

function updatedAt(stamp) {
  const today = new Date();
  const time = stamp.slice(8, 10) + ":" + stamp.slice(10, 12);
  return stamp.startsWith(today.getFullYear() + pad(today.getMonth() + 1) + pad(today.getDate())) ? time : stamp.slice(0, 4) + "-" + stamp.slice(4, 6) + "-" + stamp.slice(6, 8) + " " + time;
}
async function loadDdns() {
  ddnsForm.inert = true;
  ddnsList = null;
  const api = DDNS[feed.firmware];
  if (!api) throw new Error("Cannot identify the Dynamic DNS providers on this firmware.");
  const {list = []} = await routerCall("xqnetwork/ddns");
  const providerOf = item => Object.keys(api.ids).find(key => api.ids[key] == item.id);
  const active = list.filter(entry => entry.enabled == 1);
  if (active.length > 1 || (active.length && !providerOf(active[0]))) {
    throw new Error("Use Xiaomi’s panel to manage this Dynamic DNS configuration.");
  }
  const item = active[0] || list.find(providerOf);
  const server = item ? await api.read(item.id) : {};
  ddnsList = list;
  ddnsForm.inert = false;
  ddnsNow = {on: item?.enabled == 1, provider: item ? providerOf(item) : "noip", host: server.domain || item?.domain || "", user: server.username || "", password: server.password || ""};
  rebase(ddnsForm, ddnsNow, true);
  ddnsAt = item?.lastupdate ? updatedAt(String(item.lastupdate)) : "";
  wanLive.ddnsIp = [item?.wanip, item?.wan6ip].filter(Boolean).join(", ");
  showInternet();
  return ddnsNow;
}
async function saveDdns(state) {
  const api = DDNS[feed.firmware];
  const id = state.on ? api?.ids[state.provider] : 0;
  if (!api || !ddnsList || (state.on && !id)) throw new Error("Reload Dynamic DNS before saving changes.");
  if (state.on) {
    const known = ddnsList.find(item => item.id == id);
    const old = known ? await api.read(id) : {};
    const params = {id, domain: state.host, username: state.user, password: state.password, checkinterval: old.checkinterval || 10, forceinterval: old.forceinterval || 24};
    if (feed.firmware === "1.1.123") {
      params.iptype = old.iptype ?? known?.iptype ?? 0;
      params.wanindex = old.wanindex || known?.wanindex || "WAN1";
    } else if (known) params.enable = known.enabled;
    if (!known) await routerCall(api.add, {...params, enable: 1}, true);
    else {
      await routerCall("xqnetwork/ddns_edit", params, true);
      if (known.enabled != 1) await routerCall(api.toggle, {id, on: 1});
    }
  }
  for (const item of ddnsList) {
    if (item.enabled == 1 && item.id != id) await routerCall(api.toggle, {id: item.id, on: 0});
  }
  return loadDdns();
}

async function loadDualWan() {
  ({multiwan} = await routerCall("misystem/get_ps_service", {service: "multiwan"}));
  const {policy = {}} = multiwan;
  const second = Number(multiwan.port_map?.find(item => item.name === "WAN2")?.port);
  const bandwidth = [Number(policy.bandwidth_wan1), Number(policy.bandwidth_wan2)];
  const [first, other] = bandwidth.every(value => value > 0) ? bandwidth : [Number(policy.weight1) || 1, Number(policy.weight2) || 1];
  const split = Math.round(100 * first / (first + other));
  offer($("#dualwan-split"), String(split), split + " / " + (100 - split));
  const values = {on: multiwan.enable == 1, mode: policy.mode == 0 ? "balance" : "backup", main: policy.mode == 2 ? "second" : "first", split: String(split), ...(second > 0 && {port: String(second)})};
  rebase(dualWanForm, values, true);
  roles.wan2 = values.on && second > 0 ? second : 0;
  portsChanged();
  return values;
}
async function saveDualWan(state) {
  const {policy = {}} = multiwan;
  const balance = state.mode === "balance";
  const params = {service: "multiwan", enable: bit(state.on)};
  if (state.on) Object.assign(params, {
    "port_map[0][name]": "WAN1", "port_map[0][port]": roles.wan, "port_map[1][name]": "WAN2", "port_map[1][port]": state.port,
    "policy[mode]": balance ? 0 : state.main === "second" ? 2 : 1,
    "policy[bandwidth_wan1]": balance ? state.split : policy.bandwidth_wan1 || 0,
    "policy[bandwidth_wan2]": balance ? 100 - state.split : policy.bandwidth_wan2 || 0
  });
  const answer = await routerCall("misystem/set_ps_service", params, true);
  await restarting(dualWanForm, dropNote, Math.max(Number(answer.wait) || 0, 5));
  return loadDualWan();
}

async function loadIptv() {
  ({iptv: iptvInfo} = await routerCall("misystem/get_ps_service", {service: "iptv"}));
  const port = Number(String(iptvInfo.ports).split(/\D/)[0]);
  const values = {on: iptvInfo.enable == 1, ...(port > 0 && {port: String(port)}), vlan: iptvInfo.vid > 0 ? String(iptvInfo.vid) : "", prio: String(iptvInfo.priority >= 0 ? iptvInfo.priority : 4)};
  rebase(iptvForm, values, true);
  roles.iptv = values.on && port > 0 ? port : 0;
  portsChanged();
  return values;
}
async function saveIptv(state) {
  const params = state.on
    ? {service: "iptv", enable: 1, ports: state.port, profile: 0, vid: state.vlan, priority: state.prio}
    : {service: "iptv", enable: 0, ports: iptvInfo.ports, profile: iptvInfo.profile, vid: iptvInfo.vid, priority: iptvInfo.priority};
  const answer = await routerCall("misystem/set_ps_service", params, true);
  await restarting(iptvForm, dropNote, Math.max(Number(answer.wait) || 0, 5));
  return loadIptv();
}

function holdGuestLimit(held) {
  const select = $("#guest-limit");
  const hint = $(".hint", select.closest(".field"));
  hint.dataset.text ??= hint.textContent;
  select.disabled = held;
  hint.textContent = held ? "Turn on QoS and set your line speed to limit guests." : hint.dataset.text;
}
async function loadGuest() {
  const [{info}, qos] = await Promise.all([routerCall("misns/wifi_share_info"), routerCall("misystem/qos_info")]);
  guestShare = info.data || {};
  const [down, up] = [Number(qos.band?.download), Number(qos.band?.upload)];
  guestBand = qos.status?.on == 1 && down > 0 && up > 0 ? {down, up} : null;
  const percent = Number(qos.guest?.percent) || 0;
  const limit = guestBand && percent > 0 ? String(Math.round(percent * down)) : "0";
  offer($("#guest-limit"), limit, "Up to " + limit + " Mbps");
  holdGuestLimit(!guestBand);
  guestNow = {on: info.guest == 1, ssid: guestShare.ssid || "", password: guestShare.password || "", limit};
  rebase(guestForm, guestNow, true);
  guestName = guestNow.on ? guestNow.ssid : "";
  renderWireless();
  return guestNow;
}
async function saveGuest(state, before) {
  const changed = changes(state, before);
  if (state.limit !== undefined && changed("limit") && guestBand) {
    const mbps = Number(state.limit);
    await routerCall("misystem/qos_guest", {percent: Math.min(mbps / guestBand.down, 1), percent_up: Math.min(mbps / guestBand.up, 1)});
  }
  if (["on", "ssid", "password"].some(changed)) {
    const {ssid, password} = state.on ? state : guestShare;
    const encryption = guestShare.encryption && guestShare.encryption !== "none" ? guestShare.encryption : "psk2";
    await routerCall("misns/wifi_share_switch", {info: JSON.stringify({guest: bit(state.on), data: {ssid, password, encryption}})}, true);
    await restarting(guestForm, (state.on ? "Starting" : "Stopping") + " the guest network. Wi-Fi devices may drop off for a few seconds.", 10);
  }
  return loadGuest();
}

wiring.push(() => {
  wanForm.save = saveWan;
  ipv6Form.save = saveIpv6;
  ddnsForm.save = saveDdns;
  dualWanForm.save = saveDualWan;
  iptvForm.save = saveIptv;
  guestForm.save = saveGuest;
  connect([$("#wan-state"), wanForm], loadWan);
  connect([ipv6Form], loadIpv6);
  connect([ddnsForm], loadDdns);
  connect([dualWanForm], loadDualWan);
  connect([iptvForm], loadIptv);
  connect([guestForm], loadGuest);
  unwired($('[data-key="hwnat"]', wanForm).closest(".toggle"));
  for (const id of ["#iptv-net-vlan", "#iptv-net-prio"]) unwired($(id).closest(".field"));
  let shown = "";
  onTick.push(() => {
    if (!feed || mode() !== "router") return;
    const now = [online(), linkUp(), feed.uplink.ip, feed.uplink.gateway, roles.wan, Boolean(cables[roles.wan2 - 1])].join();
    if (now === shown) return;
    shown = now;
    showInternet();
  });
});
