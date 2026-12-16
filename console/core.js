"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const plural = (count, noun) => count + " " + noun + (count === 1 ? "" : "s");
const pad = number => String(number).padStart(2, "0");
const timeNow = () => new Date().toTimeString().slice(0, 5);
const MASKS = CSS.supports("-webkit-text-security", "disc");
const isOn = toggle => toggle.getAttribute("aria-checked") === "true";
const escapeHtml = text => text.replace(/[&<>"]/g, char => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[char]);
const TOKEN = "rd08-token";
const RETURN = "rd08-return";
const wiring = [];
const BAD_PASSWORD = "That password is not right. Check Caps Lock and try again.";
const UNREACHABLE = "Cannot reach the router. Check that this device is on its Wi-Fi or plugged into one of its ports, then try again.";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const animate = (element, frames, options) => calm.matches ? null : element.animate(frames, {easing: "cubic-bezier(.2, 0, 0, 1)", ...options});
const rolling = new Map();
const rollKey = element => (element.closest("[id]")?.id || "") + "/" + element.dataset.roll;
const rollFrom = (key, value) => rolling.set(key, {value, frame: 0, shown: null});
const announced = element => element.closest('[aria-live], [role="status"], [role="alert"]') && !element.closest('[aria-hidden="true"]');
function roll(element) {
  const text = element.textContent;
  const key = rollKey(element);
  const last = rolling.get(key);
  if (last?.shown === text) return;
  if (last) cancelAnimationFrame(last.frame);
  const match = /-?\d+(?:\.\d+)?/.exec(text);
  if (!match) return rolling.delete(key);
  const to = Number(match[0]);
  const places = (match[0].split(".")[1] || "").length;
  const state = {value: last ? last.value : to, frame: 0, shown: text};
  rolling.set(key, state);
  const from = state.value;
  if (from === to || calm.matches || announced(element)) {
    state.value = to;
    return;
  }
  const show = value => { state.shown = element.textContent = text.slice(0, match.index) + value.toFixed(places) + text.slice(match.index + match[0].length); };
  show(from);
  const started = performance.now();
  const step = time => {
    const done = Math.min(1, (time - started) / 450);
    state.value = done < 1 ? from + (to - from) * (1 - (1 - done) ** 3) : to;
    show(state.value);
    if (done < 1) state.frame = requestAnimationFrame(step);
  };
  state.frame = requestAnimationFrame(step);
}
new MutationObserver(records => {
  const touched = new Set();
  for (const record of records) {
    const own = (record.target.nodeType === 1 ? record.target : record.target.parentElement)?.closest("[data-roll]");
    if (own) touched.add(own);
    for (const node of record.addedNodes) if (node.nodeType === 1) {
      if (node.matches("[data-roll]")) touched.add(node);
      for (const inner of node.querySelectorAll("[data-roll]")) touched.add(inner);
    }
  }
  for (const element of touched) if (element.isConnected) roll(element);
}).observe(document.documentElement, {subtree: true, childList: true, characterData: true});
const ROLLING_FACTS = ["Signal", "Link rate", "Download", "Upload", "Latency"];
const factRows = rows => rows.map(([label, value]) => '<div><dt>' + label + '</dt><dd' + (ROLLING_FACTS.includes(label) ? ' data-roll="' + label + '"' : '') + '>' + escapeHtml(String(value)) + '</dd></div>').join("");
const stockPage = (token, path) => "/cgi-bin/luci/;stok=" + encodeURIComponent(token) + "/" + path;
function remembered(key) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function signInAgain() {
  try {
    sessionStorage.setItem(RETURN, location.hash);
  } catch {}
  location.replace("/cgi-bin/luci/web");
  return new Promise(() => {});
}
async function liveFetch(path, timeout, method = "GET") {
  const response = await fetch(path, {method, cache: "no-store", headers: {"X-Rd08-Token": remembered(TOKEN) || ""}, signal: AbortSignal.timeout(timeout)});
  if (response.status === 401) return signInAgain();
  if (!response.ok) throw new Error("The router answered " + response.status);
  return response;
}
const PASS_KEY = "a2ffa5c9be07488bbb04a3a47d3c5f6a";
const PASS_IV = "64175472480004614961023454661220";
let cipher = null;
const loadScript = src => new Promise((resolve, reject) => {
  const tag = document.createElement("script");
  tag.src = src;
  tag.onload = resolve;
  tag.onerror = () => reject(new Error(UNREACHABLE));
  document.head.append(tag);
});
function loadCipher() {
  cipher ||= ["sha1", "aes", "sha256"].reduce((chain, name) => chain.then(() => loadScript("/js/crypto-js/rollups/" + name + ".js")), Promise.resolve()).catch(error => {
    cipher = null;
    throw error;
  });
  return cipher;
}
const hashed = (algorithm, text) => CryptoJS[algorithm](text).toString();
const passwordProof = (algorithm, nonce, password) => hashed(algorithm, nonce + hashed(algorithm, password + PASS_KEY));
const sealed = (algorithm, old, next) => CryptoJS.AES.encrypt(hashed(algorithm, next + PASS_KEY), CryptoJS.enc.Hex.parse(hashed(algorithm, old + PASS_KEY).slice(0, 32)), {iv: CryptoJS.enc.Hex.parse(PASS_IV), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7}).toString();
async function routerCall(path, params = {}, post = false, prefix = "") {
  const token = remembered(TOKEN);
  if (!token) return signInAgain();
  const url = prefix + stockPage(token, "api/" + path);
  const body = params instanceof FormData ? params : new URLSearchParams(params);
  let response;
  try {
    response = await fetch(post || !body.size ? url : url + "?" + body, {method: post ? "POST" : "GET", body: post ? body : undefined, cache: "no-store", signal: AbortSignal.timeout(120000)});
  } catch {
    throw new Error(UNREACHABLE);
  }
  if (response.status === 413 && path === "misystem/c_upload") {
    throw new Error("The backup exceeds the router’s upload limit. No settings were restored.");
  }
  let answer;
  try {
    answer = JSON.parse(await response.text());
  } catch {
    throw new Error("The router sent an answer this page cannot read (HTTP " + response.status + ").");
  }
  if (response.status === 403 || answer.code == 401 || answer.code == 403) return signInAgain();
  const said = /[\u3400-\u9fff]/.test(answer.msg) ? "" : answer.msg;
  if (answer.code != 0) throw Object.assign(new Error(said ? "The router said: " + said : "The router refused (code " + answer.code + ")."), {code: Number(answer.code)});
  return answer;
}

const shapes = {
  wifi: '<path d="M2 9a16 16 0 0 1 20 0M5.5 12.5a11 11 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/>',
  laptop: '<rect x="4" y="4" width="16" height="12" rx="1.5"/><path d="m2 19 2-3h16l2 3z"/>',
  phone: '<rect x="6.5" y="2" width="11" height="20" rx="2"/><path d="M11 18.5h2"/>',
  display: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4M8 21h8"/>',
  speaker: '<rect x="6" y="2" width="12" height="20" rx="2"/><circle cx="12" cy="14" r="3"/><path d="M11 6h2"/>',
  port: '<path d="M2.5 4.5h19v12h-4v3h-11v-3h-4zM7 5v4m3-4v4m4-4v4m3-4v4"/>',
  tower: '<path d="M9 3.5h6.5A1.5 1.5 0 0 1 17 5v16H9z"/><path d="m9 3.5-2.5 1.5v14.5L9 21M12.5 17.5h1"/>',
  cable: '<path d="M8 3v4M16 3v4M6 7h12v4a6 6 0 0 1-12 0zM12 17v4"/>',
  tablet: '<rect x="4.5" y="2.5" width="15" height="19" rx="2"/><path d="M11 18.5h2"/>',
  chevron: '<path d="m10 7 5 5-5 5"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0zM12 9.5v4M12 17h.01"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2"/>',
  // Lucide 0.468.0, ISC license, see LICENSE-lucide
  mesh: '<circle cx="12" cy="4.5" r="2.5"/><path d="m10.2 6.3-3.9 3.9"/><circle cx="4.5" cy="12" r="2.5"/><path d="M7 12h10"/><circle cx="19.5" cy="12" r="2.5"/><path d="m13.8 17.7 3.9-3.9"/><circle cx="12" cy="19.5" r="2.5"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  network: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>',
  devices: '<path d="M18 8V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h8"/><path d="M10 19v-3.96 3.15"/><path d="M7 19h5"/><rect width="6" height="10" x="16" y="12" rx="2"/>',
  priority: '<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M11 4h10"/><path d="M11 8h7"/><path d="M11 12h4"/>',
  forward: '<polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  guest: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',
  signal: '<path d="M2 20h.01"/><path d="M7 20v-4"/><path d="M12 20v-8"/><path d="M17 20V8"/><path d="M22 4v16"/>',
  sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  hash: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  merge: '<path d="m8 6 4-4 4 4"/><path d="M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22"/><path d="m20 22-5-5"/>',
  smartplug: '<path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z"/><path d="m2 22 3-3"/><path d="M7.5 13.5 10 11"/><path d="M10.5 16.5 13 14"/><path d="m18 3-4 4h6l-4 4"/>',
  watch: '<circle cx="12" cy="12" r="6"/><polyline points="12 10 12 12 13 13"/><path d="m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05"/><path d="m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05"/>',
  camera: '<path d="M16.75 12h3.632a1 1 0 0 1 .894 1.447l-2.034 4.069a1 1 0 0 1-1.708.134l-2.124-2.97"/><path d="M17.106 9.053a1 1 0 0 1 .447 1.341l-3.106 6.211a1 1 0 0 1-1.342.447L3.61 12.3a2.92 2.92 0 0 1-1.3-3.91L3.69 5.6a2.92 2.92 0 0 1 3.92-1.3z"/><path d="M2 19h3.76a2 2 0 0 0 1.8-1.1L9 15"/><path d="M2 21v-4"/><path d="M7 9h.01"/>',
  printer: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><path d="M6 6h.01M6 18h.01"/>',
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  fan: '<path d="M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z"/><path d="M12 12v.01"/>',
  kitchen: '<path d="M2 12h20"/><path d="M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/><path d="m4 8 16-4"/><path d="m8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8"/>',
  laundry: '<path d="M3 6h3"/><path d="M17 6h.01"/><rect width="18" height="20" x="3" y="2" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M12 18a2.5 2.5 0 0 0 0-5 2.5 2.5 0 0 1 0-5"/>',
  vacuum: '<circle cx="12" cy="12" r="10"/><path d="M3.3 7h17.4"/><circle cx="12" cy="13.5" r="2.5"/>',
  tv: '<rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/>',
  router: '<rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6.01 18H6"/><path d="M10.01 18H10"/><path d="M15 10v4"/><path d="M17.84 7.17a4 4 0 0 0-5.66 0"/><path d="M20.66 4.34a8 8 0 0 0-11.31 0"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  gamepad: '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  puzzle: '<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>',
  unlock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
  allow: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  stethoscope: '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
  archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  timer: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M7 11.207a.5.5 0 0 1 .146-.353l2-2a.5.5 0 0 1 .708 0l3.292 3.292a.5.5 0 0 0 .708 0l4.292-4.292a.5.5 0 0 1 .854.353V16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z"/>',
  rank: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M7 16h8"/><path d="M7 11h12"/><path d="M7 6h3"/>',
  cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  memory: '<path d="M6 19v-3"/><path d="M10 19v-3"/><path d="M14 19v-3"/><path d="M18 19v-3"/><path d="M8 11V9"/><path d="M16 11V9"/><path d="M12 11V9"/><path d="M2 15h20"/><path d="M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1.1a2 2 0 0 0 0 3.837V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5.1a2 2 0 0 0 0-3.837Z"/>',
  thermometer: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  storage: '<path d="M22 12H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><path d="M6 16h.01"/><path d="M10 16h.01"/>',
  dashboard: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  pulse: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  add: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>',
  rules: '<circle cx="18" cy="15" r="3"/><circle cx="9" cy="7" r="4"/><path d="M10 15H6a4 4 0 0 0-4 4v2"/><path d="m21.7 16.4-.9-.3"/><path d="m15.2 13.9-.9-.3"/><path d="m16.6 18.7.3-.9"/><path d="m19.1 12.2.3-.9"/><path d="m19.6 18.7-.4-1"/><path d="m16.8 12.3-.4-1"/><path d="m14.3 16.6 1-.4"/><path d="m20.7 13.8 1-.4"/>',
  signpost: '<path d="M12 13v8"/><path d="M12 3v3"/><path d="M18 6a2 2 0 0 1 1.387.56l2.307 2.22a1 1 0 0 1 0 1.44l-2.307 2.22A2 2 0 0 1 18 13H6a2 2 0 0 1-1.387-.56l-2.306-2.22a1 1 0 0 1 0-1.44l2.306-2.22A2 2 0 0 1 6 6z"/>',
  review: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  sync: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  plug: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
  wall: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 9v6"/><path d="M16 15v6"/><path d="M16 3v6"/><path d="M3 15h18"/><path d="M3 9h18"/><path d="M8 15v6"/><path d="M8 3v6"/>',
  newcomer: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
  radar: '<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/>'
};
const icon = name => '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">' + shapes[name] + '</svg>';
for (const slot of $$("[data-icon]")) slot.innerHTML = icon(slot.dataset.icon);

function segmented(group, onSelect) {
  const buttons = $$("button", group);
  for (const button of buttons) {
    button.addEventListener("click", () => {
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
      onSelect(button.dataset);
    });
  }
}
const pressed = group => $('[aria-pressed="true"]', group).dataset.value;
const wanHints = {
  dhcp: "Your provider assigns the address. Most home connections work this way.",
  pppoe: "Use the user name and password from your internet provider.",
  static: "Enter the addresses your provider gave you."
};
const IPV4 = String.raw`((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)`;
const checks = {
  mac: input => !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(input.value) ? "Use six pairs of digits and letters A to F, like 00:00:5E:00:53:01."
    : parseInt(input.value.slice(0, 2), 16) & 1 ? "Make the second character 0, 2, 4, 6, 8, A, C or E. Others mark a group address that no provider accepts." : ""
};
const FIELDS = "input.input, textarea.input";

function setError(input, message, fromCode = false) {
  $(".error", input.closest(".field")).textContent = message;
  input.setAttribute("aria-invalid", String(Boolean(message)));
  input.toggleAttribute("data-code-error", fromCode && Boolean(message));
}
function validate(input) {
  const state = input.validity;
  let message = "";
  if (state.valueMissing) message = input.dataset.required || "Fill in this field.";
  else if (state.tooShort) message = "Use at least " + input.minLength + " characters.";
  else if (state.patternMismatch) message = input.dataset.pattern;
  else if (input.dataset.match && input.value !== $(input.dataset.match).value) message = "The passwords do not match.";
  else if (input.value && checks[input.dataset.check]) message = checks[input.dataset.check](input) || "";
  setError(input, message);
  return !message;
}
function validForm(root) {
  const invalid = $$(FIELDS, root).filter(input => !input.closest("[hidden]") && !validate(input));
  if (invalid.length) {
    invalid[0].closest("details")?.setAttribute("open", "");
    invalid[0].focus();
  }
  return !invalid.length;
}

function bindFields(root = document) {
  for (const field of $$(".field", root)) {
    const input = $(FIELDS, field);
    if (!input) continue;
    if ("ip" in input.dataset) {
      input.pattern = IPV4;
      input.inputMode = "decimal";
      input.dataset.pattern = "Use four numbers from 0 to 255, like " + input.dataset.ip + ".";
    }
    const notes = $$(".hint, .error", field);
    notes.forEach((note, i) => { note.id ||= input.id + "-note-" + i; });
    input.setAttribute("aria-describedby", notes.map(note => note.id).join(" "));
    input.addEventListener("blur", () => { if (input.value && !input.hasAttribute("data-code-error")) validate(input); });
    input.addEventListener("input", () => {
      if (input.getAttribute("aria-invalid") === "true") validate(input);
      for (const twin of $$('[data-match="#' + input.id + '"]')) if (twin.value) validate(twin);
    });
  }
  for (const input of $$("[data-secret]", root)) if (!MASKS) input.type = "password";
  for (const button of $$(".reveal", root)) {
    button.addEventListener("click", () => {
      const input = button.previousElementSibling;
      const show = button.getAttribute("aria-pressed") !== "true";
      input.toggleAttribute("data-shown", show);
      if (!MASKS || !input.hasAttribute("data-secret")) input.type = show ? "text" : "password";
      button.firstElementChild.textContent = show ? "Hide" : "Show";
      button.setAttribute("aria-pressed", String(show));
    });
  }
  for (const toggle of $$('[role="switch"]', root)) {
    toggle.addEventListener("click", () => {
      toggle.setAttribute("aria-checked", String(!isOn(toggle)));
      toggle.dispatchEvent(new Event("change", {bubbles: true}));
    });
  }
}

async function busy(button, label, work) {
  const text = button.textContent;
  const scope = button.closest("form, [data-form]");
  if (scope) scope.inert = true;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.textContent = label;
  try {
    return await (typeof work === "number" ? wait(work) : work);
  } finally {
    if (scope) scope.inert = false;
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.textContent = text;
    button.focus({preventScroll: true});
  }
}

const fastName = name => name ? name.slice(0, 29) + " 5G" : "";
function splitNames(toggle, main, fast) {
  const show = () => {
    fast.closest(".field").hidden = isOn(toggle);
    $('label[for="' + main.id + '"]').textContent = isOn(toggle) ? "Network name" : "2.4 GHz network name";
  };
  toggle.addEventListener("change", () => {
    show();
    if (isOn(toggle) || fast.value) return;
    fast.value = fastName(main.value);
    fast.dataset.auto = "";
  });
  main.addEventListener("input", () => { if ("auto" in fast.dataset) fast.value = fastName(main.value); });
  fast.addEventListener("input", () => fast.removeAttribute("data-auto"));
  show();
  return show;
}

function confirmDialog({title, body, action, tone = "btn-primary", verify}) {
  const dialog = $("#confirm");
  const yes = $('[value="confirm"]', dialog);
  const secret = $("#confirm-password", dialog);
  $("h2", dialog).textContent = title;
  $("#confirm-body", dialog).textContent = body;
  yes.textContent = action;
  yes.className = "btn " + tone;
  $("#confirm-auth", dialog).hidden = !verify;
  dialog.returnValue = "";
  const check = async event => {
    event.preventDefault();
    if (!validate(secret)) return secret.focus();
    try {
      await busy(yes, "Checking", verify(secret.value));
      dialog.close("confirm");
    } catch (error) {
      setError(secret, error.message, true);
      secret.focus();
      secret.select();
    }
  };
  const enter = event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    yes.click();
  };
  if (verify) {
    yes.addEventListener("click", check);
    secret.addEventListener("keydown", enter);
  }
  dialog.showModal();
  if (verify) secret.focus();
  return new Promise(resolve => dialog.addEventListener("close", () => {
    yes.removeEventListener("click", check);
    secret.removeEventListener("keydown", enter);
    secret.value = "";
    setError(secret, "");
    if ($(".reveal", dialog).getAttribute("aria-pressed") === "true") $(".reveal", dialog).click();
    resolve(dialog.returnValue === "confirm");
  }, {once: true}));
}
