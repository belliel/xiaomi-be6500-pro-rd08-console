"use strict";

{
  const lanForm = $("#lan-form");
  const leaseGroup = $('[data-key="lease"]', lanForm);
  const portsForm = $("#ports-form");
  const gameForm = $("#game-form");
  const MASK24 = "255.255.255.0";
  const LEASES = {720: "12h", 1440: "1d"};
  const BARS = ["weak", "fair", "strong"];
  const NETWORK_RESTART = "The network restarts. Devices reconnect in a few seconds.";
  let lanMask = MASK24;
  let dhcpNow = {};
  let lagMode = 2;
  let lagPair = ["3", "4"];
  let portsNow, gameNow;
  let reservable = [];

  const hostOf = ip => Number(String(ip).split(".")[3]);
  const upper = mac => String(mac).toUpperCase();
  const leaseMinutes = lease => Object.keys(LEASES).find(minutes => LEASES[minutes] === lease) || parseInt(lease, 10);
  const leaseLabel = minutes => minutes % 1440 === 0 ? plural(minutes / 1440, "day") : minutes % 60 === 0 ? plural(minutes / 60, "hour") : plural(minutes, "minute");

  async function restarted(form, message) {
    const status = statusOf(cardOf(form));
    say(status, message, "neutral");
    await wait(5000);
    await settle(status, message, false);
  }

  function offerLease(minutes) {
    $("[data-offered]", leaseGroup)?.remove();
    const value = LEASES[minutes] || minutes + "m";
    if (!$('[data-value="' + value + '"]', leaseGroup)) {
      const button = Object.assign(document.createElement("button"), {type: "button", textContent: leaseLabel(minutes)});
      Object.assign(button.dataset, {value, offered: ""});
      leaseGroup.append(button);
    }
    return value;
  }
  function pickLease(event) {
    const button = event.target.closest("button");
    const offered = $("[data-offered]", leaseGroup);
    if (!button || !offered) return;
    for (const other of $$("button", leaseGroup)) if (button === offered || other === offered) other.setAttribute("aria-pressed", String(other === button));
    if (button === offered) recheck(lanForm);
  }
  async function loadLan() {
    const [{info}, dhcp] = await Promise.all([routerCall("xqnetwork/lan_info"), mode() === "router" ? routerCall("xqnetwork/lan_dhcp") : null]);
    lanIp = info.ipv4[0].ip;
    lanMask = info.ipv4[0].mask;
    const values = {ip: lanIp};
    if (dhcp) {
      dhcpNow = dhcp.info;
      const minutes = Number(dhcpNow.leasetimeNum) * ({h: 60, d: 1440}[dhcpNow.leasetimeUnit] || 1);
      Object.assign(values, {dhcp: dhcpNow.ignore != 1, start: String(dhcpNow.start), end: String(Number(dhcpNow.start) + Number(dhcpNow.limit) - 1), lease: offerLease(minutes)});
    }
    if (lanMask !== MASK24) unwired($(".pair", lanForm));
    rebase(lanForm, values, true);
    showAddresses();
    return values;
  }
  const reachable = ip => fetch(location.protocol + "//" + ip + "/cgi-bin/luci/web", {mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(2500)}).then(() => true, () => false);
  async function moveRouter(ip) {
    const answer = await routerCall("xqnetwork/set_lan_ip", {ip, mask: lanMask}, true);
    const next = answer.ip || ip;
    say(statusOf(cardOf(lanForm)), "The router is restarting at " + next + ". This page opens it there once it answers, in about 2 minutes. Sign in again there.", "neutral");
    const started = Date.now();
    while (Date.now() - started < 120000 && await answers()) await wait(3000);
    while (Date.now() - started < 300000) {
      if (await reachable(next)) {
        location.href = location.protocol + "//" + next + location.pathname + location.hash;
        return new Promise(() => {});
      }
      await wait(3000);
    }
    throw new Error("The router has not answered at " + next + " for 5 minutes. If this device has a fixed address, move it to the new network, then open " + next + ".");
  }
  async function saveLan(state, before) {
    const changed = changes(state, before);
    if (["dhcp", "start", "end", "lease"].some(changed)) {
      const range = lanMask === MASK24 ? {start: state.start, end: state.end} : {startip: dhcpNow.startip, endip: dhcpNow.endip};
      await routerCall("xqnetwork/set_lan_dhcp", state.dhcp ? {ignore: 0, ...range, leasetime: leaseMinutes(state.lease) + "m"} : {ignore: 1}, true);
      if (!changed("ip")) await restarted(lanForm, NETWORK_RESTART);
    }
    if (changed("ip")) return moveRouter(state.ip);
    return loadLan();
  }

  async function loadReservations() {
    const {list, devicelist} = await routerCall("xqnetwork/macbind_info");
    reservations.splice(0, reservations.length, ...list.map(item => ({mac: upper(item.mac), host: hostOf(item.ip), name: item.name})));
    reservable = devicelist.filter(device => device.tag != 2).map(device => ({mac: upper(device.mac), name: device.name || upper(device.mac), host: hostOf(device.ip), glyph: "devices"}));
    reserveList.render();
  }
  async function reserve({mac, host, name}) {
    await routerCall("xqnetwork/mac_bind", {data: JSON.stringify([{ip: address(host), mac, name}])}, true);
    await loadReservations();
  }
  async function unreserve({mac}) {
    await routerCall("xqnetwork/mac_unbind", {mac}, true);
    await loadReservations();
  }

  async function loadPorts() {
    const [wan, lag, game] = await Promise.all(["wan", "lag", "game"].map(service => routerCall("misystem/get_ps_service", {service}).then(answer => answer[service])));
    lagMode = lag.mode;
    if (lag.ports) lagPair = lag.ports.split(" ");
    $("#lag-label").textContent = "Combine ports " + lagPair.join(" and ");
    roles.lag = lag.enable == 1;
    roles.game = game.enable == 1 ? Number(game.ports) : 0;
    if (wan.wan_port > 0) roles.wan = Number(wan.wan_port);
    portsNow = {auto: wan.mode == 2, wan: String(roles.wan), lag: roles.lag};
    gameNow = roles.game ? {on: true, port: String(roles.game)} : {on: false};
    rebase(portsForm, portsNow, true);
    rebase(gameForm, gameNow, true);
    portsChanged();
  }
  async function savePorts(state, before) {
    const changed = changes(state, before);
    if (changed("auto") || changed("wan")) await routerCall("misystem/set_ps_service", state.auto ? {service: "wan", mode: 2} : {service: "wan", mode: 1, wan_port: state.wan}, true);
    if (changed("lag")) await routerCall("misystem/set_ps_service", {service: "lag", enable: bit(state.lag), ports: state.lag ? lagPair.join(" ") : "", mode: lagMode}, true);
    await restarted(portsForm, dropNote);
    await loadPorts();
    return portsNow;
  }
  async function saveGame(state) {
    await routerCall("misystem/set_ps_service", {service: "game", enable: bit(state.on), ports: state.on ? state.port : ""}, true);
    await restarted(gameForm, dropNote);
    await loadPorts();
    return gameNow;
  }

  const branches = leafs => (leafs || []).flatMap(leaf => [...(leaf.ip ? [leaf] : []), ...branches(leaf.leafs)]);
  function meshNode(leaf) {
    const signal = leaf.link_type === "wireless" ? BARS[leaf.signal] : leaf.signal < 0 ? quality(leaf.signal) : "";
    return {
      name: leaf.name || leaf.locale || leaf.ip,
      model: "Xiaomi " + leaf.hardware,
      mac: leaf.mac || "",
      link: leaf.link_type === "wired" ? "Wired backhaul" : signal ? "Wireless backhaul, " + signal + " signal" : "Connected"
    };
  }
  async function loadMesh() {
    const {graph} = await routerCall("misystem/topo_graph");
    meshNodes.splice(0, meshNodes.length, ...branches(graph.leafs).map(meshNode));
    showMesh();
    for (const button of $$("[data-drop]", $("#mesh-list"))) unwired(button);
    rescan();
    recheck($("#radio-form"));
  }
  async function scanMesh() {
    const {list} = await routerCall("xqnetwork/scan_mesh_node");
    return list.map(item => ({name: item.ssid || item.mac, model: item.ssid || "Mesh node", mac: item.mac, signal: quality(item.rssi) + " signal"}));
  }
  async function addMesh(node, reach) {
    await routerCall("xqnetwork/add_mesh_node", {mac: node.mac, locate: ""}, true);
    const started = Date.now();
    while (Date.now() - started < 300000) {
      await wait(5000);
      const answer = await routerCall("xqnetwork/get_addnode_status", {mac: node.mac}).catch(() => null);
      if (answer?.status == 0) return loadMesh();
      if (answer?.status == 4) throw new Error("The node did not join. Reset it, keep it within 3 metres of this router, then search again.");
      if (answer) reach(Math.min(Math.max(answer.status - 1, 0), 2));
    }
    throw new Error("The node has not joined after 5 minutes. Check that it is on, then search again.");
  }

  wiring.push(() => {
    Object.assign(lanForm, {save: saveLan});
    Object.assign(portsForm, {save: savePorts});
    Object.assign(gameForm, {save: saveGame});
    Object.assign(real, {reservable: () => reservable, reserve, unreserve, scanMesh, addMesh});
    unwired($('[data-value="7d"]', leaseGroup));
    leaseGroup.addEventListener("click", pickLease);
    connect([lanForm], loadLan);
    connect([$("#reserve-list")], loadReservations);
    connect([portsForm, gameForm], loadPorts);
    connect([$("#mesh-list"), $("#mesh-step")], loadMesh);
    unavailable(cardOf($("#backhaul-form")));
  });
}
