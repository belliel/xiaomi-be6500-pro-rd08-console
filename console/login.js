"use strict";

const form = $("#login-form");
const password = $("#password");
const router = form.dataset.login ? form.dataset : null;
let failures = 0;
bindFields(form);
if (router && remembered(RETURN) && remembered(TOKEN)) $(".lead", form).textContent = "Your session ended. Sign in again to go back where you were.";

const ask = (url, options) => fetch(url, {...options, signal: AbortSignal.timeout(10000)}).then(response => response.json());

async function check(secret) {
  const algorithm = (await ask(router.info)).newEncryptMode == 1 ? "SHA256" : "SHA1";
  const nonce = [0, router.device, Math.floor(Date.now() / 1000), Math.floor(Math.random() * 10000)].join("_");
  return ask(router.login, {method: "POST", body: new URLSearchParams({username: "admin", password: passwordProof(algorithm, nonce, secret), logtype: "2", nonce})});
}

function destination(token) {
  const action = /action=(wan|lannetset)/.exec(location.href);
  const panels = JSON.parse($("#panels").textContent);
  const panel = new URLSearchParams(location.search).get("panel");
  const back = remembered(RETURN) || "";
  if (action) return stockPage(token, "web/setting/" + action[1]);
  if (Object.hasOwn(panels, panel)) return stockPage(token, "web/" + panels[panel]);
  return "/static/rd08-design/index.html" + (/^#[a-z0-9/-]+$/.test(back) ? back : "#overview");
}

function refuse(message) {
  setError(password, message, true);
  password.focus();
  password.select();
}

async function signIn() {
  let reply = null;
  await busy($("#sign-in"), "Signing in", check(password.value).then(answer => {
    reply = answer;
    if (answer.code == 0) {
      const next = destination(answer.token);
      try {
        sessionStorage.setItem(TOKEN, answer.token);
        sessionStorage.removeItem(RETURN);
      } catch {}
      location.href = next;
      return new Promise(() => {});
    }
  }, () => {}));
  if (!reply) return setError(password, UNREACHABLE, true);
  if (reply.code == 403) return location.reload();
  failures += 1;
  refuse(failures >= 4 ? "Too many incorrect passwords. The router will block further attempts for a while." : BAD_PASSWORD);
}

async function pretend() {
  await busy($("#sign-in"), "Signing in", 800);
  if (password.value === "offline") return setError(password, UNREACHABLE, true);
  if (password.value === "wrong") return refuse(BAD_PASSWORD);
  location.href = "index.html" + location.search + "#overview";
}

form.addEventListener("submit", event => {
  event.preventDefault();
  if (validForm(form)) (router ? signIn : pretend)();
});
