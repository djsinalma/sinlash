// sinlash client. Vanilla JS, no build step. All game logic lives on the server;
// this file only renders state and sends player actions.

// Must match src/build.ts. A different server build makes the page reload itself.
const BUILD = "2026-12-19.1";

import qrcode from "/vendor/qrcode.mjs";
import * as Fx from "/fx.js?v=2026-12-19.1";
import * as Stage from "/stage.js?v=2026-12-19.1";

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");
const params = new URLSearchParams(location.search);
// When embedded in the shop, the theme passes the page URL so invite links point to the shop.
const SHARE_BASE = params.get("share") || location.origin + location.pathname;

let ws = null;
let state = null;
let session = null; // { code, pid, token, name }
let clockOffset = 0;
let screenKey = "";
let retry = 0;
let retryTimer = null;
let wantSocket = false;
let ui = { categories: null, infoDeck: null, vote: null, checks: new Set(), drafts: {}, sent: {} };

// ---- helpers ------------------------------------------------------------------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v; // only ever used with static strings
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const pad2 = (n) => String(n).padStart(2, "0");
const me = () => state?.players.find((p) => p.id === state.me);
const isHost = () => state && state.hostId === state.me;
const avatar = (p, size) => p.avatar
  ? h("img", { class: `avatar avatar--img${size ? " avatar--" + size : ""}`, src: avSrc(p.avatar), alt: "", "aria-hidden": "true" })
  : h("span", { class: `avatar c${p.color % 8}`, "aria-hidden": "true" }, (p.name || "?")[0].toUpperCase());

// Avatar art URL, versioned so phones never keep showing an old drawing.
function avSrc(id) { return `/img/avatars/${id}.webp?v=${BUILD}`; }
const CROWN_SVG = '<svg viewBox="0 0 24 18" aria-hidden="true"><path d="M2 16 L1 4 L7 9 L12 1 L17 9 L23 4 L22 16Z" fill="#ffd84a" stroke="#121212" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="11" r="1.8" fill="#fc048c"/></svg>';
function crownIcon(cls = "") { const el = h("span", { class: `crown ${cls}` }); el.innerHTML = CROWN_SVG; return el; }
const crownWord = (c) => (c === "king" ? "King" : "Queen");
const isRuler = (p) => state?.ruler?.id === p.id;

// Character-select roster (art in /img/avatars, film renders, see scripts/avatars.mjs for ids).
const ROSTER = [
  {
    "id": "sin-alma",
    "name": "Sin Alma",
    "tag": "your idol's favorite dj. born to sin!",
    "crown": "king"
  },
  {
    "id": "fur-fifi",
    "name": "SixSeven",
    "tag": "Arrived Friday, leaves Tuesday",
    "crown": "queen"
  },
  {
    "id": "tracksuit-tobi",
    "name": "Parasexx",
    "tag": "Whistle at every drop",
    "crown": "king"
  },
  {
    "id": "kinky-karo",
    "name": "Kinky K",
    "tag": "Knows every darkroom by name, position and taste.",
    "crown": "queen"
  },
  {
    "id": "latex-lana",
    "name": "Latex Lana",
    "tag": "Dress code is a lifestyle",
    "crown": "queen"
  },
  {
    "id": "afterhours-andy",
    "name": "Afterhours Arti",
    "tag": "Still going, somehow",
    "crown": "king"
  },
  {
    "id": "wodka-willy",
    "name": "Wodka Willy",
    "tag": "Just one more round",
    "crown": "king"
  },
  {
    "id": "hinge-heidi",
    "name": "Hinge Heidi",
    "tag": "Swiping between sets",
    "crown": "queen"
  },
  {
    "id": "poly-pascal",
    "name": "Poly Pascal",
    "tag": "Brought his partner, her partner and their partner",
    "crown": "king"
  },
  {
    "id": "horny-hannah",
    "name": "Horny Hannah",
    "tag": "Already flirting with the bouncer",
    "crown": "queen"
  },
  {
    "id": "sidequest-simon",
    "name": "Sidequest Simon",
    "tag": "Went for a lighter, came back with a band",
    "crown": "king"
  },
  {
    "id": "promiscuous-phil",
    "name": "Promiscuous P",
    "tag": "Shirt off by the second drop",
    "crown": "king"
  },
  {
    "id": "acrobatic-anna",
    "name": "Acrobatic Anna",
    "tag": "Best moves, right behind the decks",
    "crown": "queen"
  },
  {
    "id": "rambling-rosalie",
    "name": "Rambling Rosalie",
    "tag": "Long story short... it's not short",
    "crown": "queen"
  },
  {
    "id": "ursa",
    "name": "Kuma",
    "tag": "Free hugs, all night long",
    "crown": "queen"
  },
  {
    "id": "vesper",
    "name": "Vesper",
    "tag": "Only comes out after dark",
    "crown": "queen"
  }
];

// Booster-pack motifs, drawn as bold-outline icons (viewBox 0 0 64 64).
const MOTIFS = {
  discoball: `<line x1="32" y1="2" x2="32" y2="12" stroke="#121212" stroke-width="3"/><circle cx="32" cy="34" r="22" fill="#d9d9e6" stroke="#121212" stroke-width="3"/><g stroke="#121212" stroke-width="1.6" fill="none"><ellipse cx="32" cy="34" rx="22" ry="8"/><ellipse cx="32" cy="34" rx="22" ry="16"/><ellipse cx="32" cy="34" rx="8" ry="22"/><ellipse cx="32" cy="34" rx="16" ry="22"/></g><g fill="#00e0ff"><rect x="20" y="24" width="5" height="5"/><rect x="38" y="38" width="5" height="5"/></g><g fill="#fc048c"><rect x="34" y="20" width="5" height="5"/><rect x="22" y="40" width="5" height="5"/></g><path d="M52 10 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z" fill="#fff"/>`,
  donut: `<circle cx="32" cy="34" r="24" fill="#f2b16b" stroke="#121212" stroke-width="3"/><path d="M12 30 C14 16 26 10 34 10 C48 10 56 22 56 32 C52 30 50 36 46 34 C42 32 40 38 36 36 C30 34 28 40 22 36 C18 34 16 30 12 30Z" fill="#fc048c" stroke="#121212" stroke-width="3"/><circle cx="32" cy="34" r="8" fill="#121212"/><g stroke-width="3" stroke-linecap="round"><line x1="22" y1="20" x2="26" y2="18" stroke="#00e0ff"/><line x1="40" y1="18" x2="43" y2="21" stroke="#fff"/><line x1="46" y1="27" x2="49" y2="25" stroke="#ffd84a"/><line x1="18" y1="27" x2="21" y2="29" stroke="#fff"/></g><path d="M48 46 C52 44 56 46 57 50 C54 54 50 54 48 52 C46 50 46 48 48 46Z" fill="#121212"/>`,
  lips: `<path d="M6 30 C14 18 24 16 32 22 C40 16 50 18 58 30 C50 46 40 52 32 52 C24 52 14 46 6 30Z" fill="#fc048c" stroke="#121212" stroke-width="3"/><path d="M8 30 C20 34 44 34 56 30" fill="none" stroke="#121212" stroke-width="3"/><path d="M18 24 C22 22 26 22 28 24" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.8"/><path d="M22 42 C28 44 34 44 40 42" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.5"/><path d="M50 8 C46 12 46 16 50 18 C54 16 54 12 50 8Z" fill="#00e0ff" stroke="#121212" stroke-width="2"/>`,
  crown: `<path d="M8 46 L6 18 L20 30 L32 10 L44 30 L58 18 L56 46Z" fill="#ffd84a" stroke="#121212" stroke-width="3" stroke-linejoin="round"/><rect x="8" y="46" width="48" height="8" rx="2" fill="#fc048c" stroke="#121212" stroke-width="3"/><circle cx="32" cy="34" r="4" fill="#00e0ff" stroke="#121212" stroke-width="2"/><circle cx="18" cy="38" r="3" fill="#fc048c" stroke="#121212" stroke-width="2"/><circle cx="46" cy="38" r="3" fill="#fc048c" stroke="#121212" stroke-width="2"/><path d="M54 6 l2 -4 l2 4 l4 2 l-4 2 l-2 4 l-2 -4 l-4 -2z" fill="#fff"/>`,
  star: `<path d="M32 4 L40 24 L60 26 L44 40 L50 60 L32 48 L14 60 L20 40 L4 26 L24 24Z" fill="#ffd84a" stroke="#121212" stroke-width="3" stroke-linejoin="round"/>`,
  cherry: `<path d="M22 40 C26 22 34 12 46 8 M42 42 C42 28 44 16 46 8" fill="none" stroke="#2f6b2f" stroke-width="3"/><circle cx="22" cy="44" r="12" fill="#fc048c" stroke="#121212" stroke-width="3"/><circle cx="42" cy="46" r="12" fill="#fc048c" stroke="#121212" stroke-width="3"/><circle cx="18" cy="40" r="3" fill="#fff" opacity="0.8"/><circle cx="38" cy="42" r="3" fill="#fff" opacity="0.8"/>`,
  fire: `<path d="M32 4 C36 18 50 24 50 40 C50 52 42 60 32 60 C22 60 14 52 14 40 C14 30 20 24 24 18 C26 26 28 28 32 30 C30 20 30 12 32 4Z" fill="#ff7a3d" stroke="#121212" stroke-width="3"/><path d="M32 30 C36 38 42 40 42 48 C42 54 38 58 32 58 C26 58 22 54 22 48 C22 42 28 40 32 30Z" fill="#ffd84a"/>`,
  skull: `<path d="M12 30 C12 16 22 6 32 6 C42 6 52 16 52 30 C52 38 48 42 46 44 L46 54 L18 54 L18 44 C16 42 12 38 12 30Z" fill="#f2f2f2" stroke="#121212" stroke-width="3"/><circle cx="24" cy="30" r="6" fill="#fc048c"/><circle cx="40" cy="30" r="6" fill="#fc048c"/><path d="M30 40 L32 36 L34 40Z" fill="#121212"/><path d="M26 54 L26 48 M32 54 L32 48 M38 54 L38 48" stroke="#121212" stroke-width="2.5"/>`,
};

function pack(c, { selected = false, onclick = null } = {}) {
  const el = h(onclick ? "button" : "div", {
    class: `pack pack--${c.color || "pink"} ${selected ? "is-on" : ""}`, onclick, type: onclick ? "button" : null,
    "aria-pressed": onclick ? String(selected) : null, "aria-label": `${c.name} deck`,
  },
    h("span", { class: "pack__body" },
      h("img", { class: "pack__logo", src: "/img/sinlash-logo.svg", alt: "" }),
      h("span", { class: "pack__art", html: `<svg viewBox="0 0 64 64" aria-hidden="true">${MOTIFS[c.art] || MOTIFS.star}</svg>` }),
      h("span", { class: "pack__name" }, c.name.replace(/\s*·.*$/, "")),
      h("span", { class: "pack__count" }, `${c.prompts ?? "?"} prompts`),
    ),
    h("span", { class: "pack__shine", "aria-hidden": "true" }),
    selected ? h("span", { class: "pack__check", "aria-hidden": "true" }, "✓") : null,
  );
  return el;
}

function toast(msg, ms = 2600) {
  $toast.textContent = msg;
  $toast.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => ($toast.hidden = true), ms);
}

function saveSession() { if (session) localStorage.setItem("sinlash:" + session.code, JSON.stringify(session)); localStorage.setItem("sinlash:name", session?.name || ""); }
function loadSession(code) { try { return JSON.parse(localStorage.getItem("sinlash:" + code) || "null"); } catch { return null; } }

function send(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); else toast("Reconnecting…"); }

// ---- connection ---------------------------------------------------------------
function connect() {
  wantSocket = true;
  clearTimeout(retryTimer);
  if (ws && ws.readyState <= 1) { ws.onclose = null; ws.close(); }
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/api/rooms/${session.code}/ws`);
  ws.onopen = () => {
    retry = 0;
    ws.send(JSON.stringify(session.present ? { t: "present" } : { t: "join", name: session.name, pid: session.pid, token: session.token }));
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.build && msg.build !== BUILD) {
      // Old page open in a tab: reload once to get the current game.
      const key = "sinlash:reloaded:" + msg.build;
      if (!sessionStorage.getItem(key)) { sessionStorage.setItem(key, "1"); location.reload(); return; }
    }
    if (msg.t === "welcome" && msg.screen) { /* Presentation Mode: nothing to remember */ }
    else if (msg.t === "welcome") { session.pid = msg.pid; session.token = msg.token; saveSession(); }
    else if (msg.t === "state") {
      clockOffset = msg.serverNow - Date.now();
      // Keep answers sent but not yet confirmed, so a late update can't jump back to an earlier prompt.
      for (const t of msg.tasks || []) if (!t.answer && ui.sent[t.mid]) t.answer = ui.sent[t.mid];
      const prev = state;
      state = msg;
      if (state.screen) stageOnState(prev, state);
      render();
      fxOnState(prev, state);
    }
    else if (msg.t === "react") stageOnReact(msg);
    else if (msg.t === "error") {
      if (msg.code === "no_room" || msg.code === "full") { leave(); toast(msg.message, 4000); }
      else toast(msg.message);
    } else if (msg.t === "kicked") { leave(); toast("The host removed you from the room."); }
  };
  ws.onclose = (e) => {
    if (!wantSocket || e.code === 4404 || e.code === 4000 || e.code === 4410) return;
    retry++;
    retryTimer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry));
  };
}

function leave() {
  wantSocket = false;
  ws?.close();
  if (session && !session.present) localStorage.removeItem("sinlash:" + session.code);
  session = null; state = null; screenKey = "";
  Fx.radio(false); Fx.duck(false); Fx.setRole("phone");
  document.body.classList.remove("is-present", "is-present-lobby");
  history.replaceState(null, "", location.pathname + (params.get("share") ? "?share=" + encodeURIComponent(params.get("share")) : ""));
  renderHome();
}

async function joinRoom(code, name) {
  code = code.toUpperCase().replace(/[^A-Z]/g, "");
  if (code.length !== 4) return toast("Room codes have 4 letters.");
  const res = await fetch(`/api/rooms/${code}`).then((r) => r.json()).catch(() => null);
  if (!res?.exists) return toast("Room not found. Check the code.");
  const prev = loadSession(code);
  session = prev && prev.pid ? { ...prev, name: name || prev.name } : { code, name };
  saveSession();
  const u = new URL(location.href); u.searchParams.set("room", code); history.replaceState(null, "", u);
  connect();
}

async function createRoom(name) {
  const res = await fetch("/api/rooms", { method: "POST" }).then((r) => r.json()).catch(() => null);
  if (!res?.code) return toast("Couldn't open a room. Try again.");
  await joinRoom(res.code, name);
}

// ---- timer loop -----------------------------------------------------------------
function tick() {
  requestAnimationFrame(tick);
  if (!state?.phaseEndsAt) return;
  const left = Math.max(0, state.phaseEndsAt - (Date.now() + clockOffset));
  const total = tick.total || 1;
  document.querySelectorAll("[data-timer-bar]").forEach((b) => {
    b.style.transform = `scaleX(${Math.min(1, left / total)})`;
    b.classList.toggle("low", left < 10000);
  });
  document.querySelectorAll("[data-secs]").forEach((s) => {
    const n = Math.ceil(left / 1000);
    s.textContent = n;
    s.classList.toggle("low", n <= 10);
  });
  fxTick(Math.ceil(left / 1000));
  if (state.screen) Stage.tense(["writing", "voting"].includes(state.phase) && left > 0 && left <= 5500);
}
requestAnimationFrame(tick);

// ---- screens ---------------------------------------------------------------------
function renderHome() {
  $app.replaceChildren();
  document.body.classList.add("is-home");
  document.body.dataset.bg = "home";
  const name = localStorage.getItem("sinlash:name") || "";
  const presetCode = (params.get("room") || "").toUpperCase();
  const nameIn = h("input", { class: "input", id: "name", maxlength: 16, placeholder: "Your name", autocomplete: "nickname", value: name, enterkeyhint: "next" });
  const codeIn = h("input", { class: "input input--code", id: "code", maxlength: 4, placeholder: "CODE", autocapitalize: "characters", autocomplete: "off", value: presetCode, inputmode: "text" });
  const getName = () => {
    const n = nameIn.value.trim();
    if (!n) { toast("Pick a name first."); nameIn.focus(); return null; }
    return n;
  };
  const screen = h("section", { class: "screen" },
    h("div", { class: "logo" },
      h("h1", { class: "logo__mark" }, h("img", { src: "/img/sinlash-logo.svg", alt: "sinlash", width: 640, height: 220 })),
      h("p", { class: "logo__tag" }, "Say it. ", h("b", {}, "Own it."), " Get roasted."),
      h("p", { class: "age" }, h("span", { class: "age__badge" }, "18+"), "Adult humour. Play nice, roast with love."),
    ),
    h("div", { class: "card" },
      h("label", { class: "label", for: "name" }, "Your name"),
      nameIn,
      presetCode
        ? h("button", { class: "btn", onclick: () => { const n = getName(); if (n) joinRoom(codeIn.value, n); } }, `Join room ${presetCode}`)
        : h("button", { class: "btn", onclick: () => { const n = getName(); if (n) createRoom(n); } }, "Start a room"),
      h("div", { class: "divider pixel" }, presetCode ? "or other code" : "or join one"),
      h("div", { class: "row" },
        codeIn,
        h("button", { class: "btn btn--ghost", style: "width:auto;flex:none", onclick: () => { const n = getName(); if (n) joinRoom(codeIn.value, n); } }, "Join"),
      ),
    ),
    h("details", { class: "card" },
      h("summary", { class: "row", style: "justify-content:space-between" }, h("span", { class: "eyebrow" }, "How to play"), h("span", { class: "pixel muted" }, "+")),
      h("ol", { class: "steps" },
        h("li", {}, h("span", { class: "pixel" }, "01"), h("span", {}, "Grab 3 to 10 friends (18+). Everyone plays on their own phone.")),
        h("li", {}, h("span", { class: "pixel" }, "02"), h("span", {}, "Each round you answer 3 prompts. Every prompt is a duel against another player.")),
        h("li", {}, h("span", { class: "pixel" }, "03"), h("span", {}, "Everyone else votes duel by duel. Anonymous until the reveal, and you never vote on your own duel.")),
        h("li", {}, h("span", { class: "pixel" }, "04"), h("span", {}, "Four rounds: Classic, Classic, Wildcard, Roast Battle. Most points wins.")),
      ),
    ),
    h("button", { class: "card present-entry", onclick: () => renderPresentSetup() },
      tvIcon("tv--lg"),
      h("span", {}, h("span", { class: "eyebrow" }, "Presentation Mode"), h("span", { class: "present-entry__txt" }, "Cast the game to a TV or beamer. This screen watches, everyone plays on their phone.")),
      h("span", { class: "pixel muted" }, ">")),
    h("p", { class: "foot" }, h("a", { href: "https://sinalma.berlin", target: "_blank", rel: "noopener" }, "a sin alma game · sin in paradise")),
  );
  $app.append(screen);
}

function hud(withTimer = true) {
  const idx = state.round ? state.round.index : -1;
  const wrap = h("div", { class: "hud-wrap" },
    h("div", { class: "hud" },
      h("div", { class: "pips", "aria-label": `Round ${idx + 1} of ${state.totalRounds}` },
        state.rounds.map((_, i) => h("span", { class: `pip ${i < idx ? "done" : i === idx ? "now" : ""}` }))),
      h("div", { class: "row" },
        isHost() && ["intro", "writing", "voting", "reveal", "results"].includes(state.phase)
          ? h("button", { class: "btn btn--ghost btn--small", onclick: () => send({ t: "skip" }), title: "Host: skip to the next step" }, "skip >") : null,
        withTimer && state.phaseEndsAt ? h("span", { class: "secs", "data-secs": "" }, "") : null,
        h("span", { class: "score-chip" }, `${me()?.score ?? 0} pts`),
      ),
    ),
    withTimer && state.phaseEndsAt ? h("div", { class: "timer" }, h("div", { class: "timer__bar", "data-timer-bar": "" })) : null,
    state.round?.rule && state.phase !== "intro" ? h("div", { class: "lawbar" }, crownIcon(), h("span", {}, h("b", {}, `${crownWord(state.round.rule.crown)}'s rule: `), state.round.rule.text)) : null,
  );
  return wrap;
}

function waitingList(label) {
  let people = state.players.filter((p) => p.connected);
  if (state.phase === "writing") people = people.filter((p) => p.playing);
  if (state.phase === "voting") people = people.filter((p) => !p.author);
  return h("div", { class: "card", "data-dyn": "waiting" },
    h("span", { class: "label" }, label),
    h("div", { class: "waiting" }, people.map((p) => h("span", { class: `w ${p.done ? "ok" : ""}` }, (p.done ? "✓ " : "… ") + p.name))),
  );
}

// QR code for the invite link: scan it and you land on the join screen with the code filled in.
function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), q = 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + q * 2} ${n + q * 2}" shape-rendering="crispEdges" role="img" aria-label="QR code to join"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#121212"/></svg>`;
}

function qrBlock(url) {
  const box = h("button", { class: "qr", "aria-label": "Show QR code bigger", title: "Tap to enlarge" });
  box.innerHTML = qrSvg(url);
  box.addEventListener("click", () => {
    const big = h("div", { class: "qr-full", role: "dialog", "aria-label": "QR code to join" },
      h("p", { class: "eyebrow" }, "scan to join"),
      h("div", { class: "qr qr--big" }),
      h("p", { class: "code-box__code" }, state.code),
      h("p", { class: "muted" }, "Tap anywhere to close"));
    big.querySelector(".qr--big").innerHTML = qrSvg(url);
    big.addEventListener("click", () => big.remove());
    document.body.append(big);
  });
  return box;
}

// The lobby table: everyone in the room sits at a beer table in the sunset yard.
function tableScene(players) {
  const seated = players.filter((p) => p.connected);
  const seats = Math.max(4, seated.length + (seated.length < 10 ? 1 : 0));
  const back = [], front = [];
  for (let i = 0; i < Math.min(seats, 10); i++) (i % 2 ? front : back).push(seated[i] || null);
  const seat = (p, i, row) => p
    ? h("div", { class: `seat seat--${row} ${p.id === state.me ? "is-me" : ""}`, style: `animation-delay:${-(i * 0.37).toFixed(2)}s` },
        h("img", { class: "seat__av", src: avSrc(p.avatar), alt: "" }),
        h("span", { class: "seat__name" }, p.id === state.hostId ? "★ " : "", p.name))
    : h("div", { class: `seat seat--${row} seat--empty` }, h("span", { class: "seat__ghost" }, "+"), h("span", { class: "seat__name" }, "free seat"));
  const mugs = Array.from({ length: Math.max(2, seated.length) }, (_, i) => `<g transform="translate(${40 + i * (320 / Math.max(2, seated.length))} 6)"><rect width="16" height="22" rx="3" fill="#ffc94a" stroke="#140a16" stroke-width="2"/><rect width="16" height="6" fill="#fff"/><path d="M16 6 h5 a3 3 0 0 1 3 3 v5 a3 3 0 0 1 -3 3 h-5" fill="none" stroke="#140a16" stroke-width="2"/></g>`).join("");
  const table = h("div", { class: "tablescene__table" });
  table.innerHTML = `<svg viewBox="0 0 400 70" preserveAspectRatio="none" aria-hidden="true"><path d="M18 26 L382 26 L398 46 L2 46Z" fill="#b8703e" stroke="#140a16" stroke-width="3" stroke-linejoin="round"/><path d="M18 26 L382 26 L386 31 L14 31Z" fill="#e0a070"/><path d="M2 46 L398 46 L398 54 L2 54Z" fill="#7a4228" stroke="#140a16" stroke-width="3"/><path d="M40 54 L30 70 M360 54 L370 70" stroke="#4a2414" stroke-width="6"/>${mugs}</svg>`;
  return h("div", { class: "tablescene", "aria-label": `${seated.length} players at the table` },
    h("div", { class: "tablescene__row tablescene__row--back" }, back.map((p, i) => seat(p, i * 2, "back"))),
    table,
    h("div", { class: "tablescene__row tablescene__row--front" }, front.map((p, i) => seat(p, i * 2 + 1, "front"))),
  );
}

function renderLobby() {
  const host = isHost();
  const players = state.players;
  const enough = players.filter((p) => p.connected).length >= 3;
  if (!ui.categories) {
    ui.categories = [];
    fetch("/api/categories").then((r) => r.json()).then((c) => { ui.categories = c; screenKey = ""; render(); }).catch(() => {});
  }
  const shareUrl = `${SHARE_BASE}${SHARE_BASE.includes("?") ? "&" : "?"}room=${state.code}`;
  const share = async () => {
    const data = { title: "sinlash", text: `Join my sinlash room ${state.code}. Say it. Own it. Get roasted.`, url: shareUrl };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(shareUrl); toast("Invite link copied."); }
    } catch { /* cancelled */ }
  };
  const mine = me();
  const pick = ROSTER.find((a) => a.id === mine?.avatar) || ROSTER[0];
  const chosen = new Set(state.categoryIds || []);
  const decks = ui.categories || [];
  const shown = decks.find((d) => d.id === ui.infoDeck) || decks.find((d) => chosen.has(d.id)) || decks[0];
  const toggleDeck = (id) => {
    const next = new Set(chosen);
    next.has(id) ? next.delete(id) : next.add(id);
    ui.infoDeck = id;
    send({ t: "decks", ids: [...next] });
  };
  return h("section", { class: "screen" },
    h("div", { class: "row", style: "justify-content:space-between" },
      h("span", { class: "eyebrow" }, state.gameNo ? "back in the lobby" : "lobby"),
      h("button", { class: "link", onclick: () => leave() }, "Leave"),
    ),
    h("div", { class: "code-box" },
      h("span", { class: "label" }, "Room code"),
      h("span", { class: "code-box__code" }, state.code),
      qrBlock(shareUrl),
      h("span", { class: "pixel muted", style: "font-size:8px" }, "scan to join · no typing"),
      h("button", { class: "btn btn--ghost btn--small", onclick: share }, "Invite friends"),
    ),
    presentChip(),
    h("div", { class: "card select" },
      h("span", { class: "eyebrow" }, "Choose your raver"),
      h("div", { class: "select__hero" },
        h("img", { class: "select__big", src: avSrc(pick.id), alt: pick.name }),
        h("div", {}, h("p", { class: "select__name" }, pick.name), h("p", { class: "muted" }, pick.tag), h("p", { class: "pixel select__you" }, `player · ${mine?.name ?? ""}`))),
      h("div", { class: "select__grid" }, ROSTER.map((a) => {
        const others = players.filter((p) => p.avatar === a.id && p.id !== state.me);
        return h("button", { class: `select__opt ${a.id === pick.id ? "is-on" : ""}`, "aria-label": a.name, "aria-pressed": String(a.id === pick.id), onclick: () => send({ t: "avatar", id: a.id }) },
          h("img", { src: avSrc(a.id), alt: "" }),
          others.length ? h("span", { class: "select__taken" }, others.map((o) => o.name[0].toUpperCase()).join("")) : null);
      })),
    ),
    h("div", { class: "card" },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("span", { class: "label" }, `Players ${players.length}/10`),
        h("span", { class: "label" }, enough ? "ready" : "need 3+")),
      tableScene(players),
      h("ul", { class: "players" }, players.map((p) =>
        h("li", { class: `player ${p.connected ? "" : "off"}` }, avatar(p),
          h("span", { class: "player__name" }, p.name),
          p.id === state.hostId ? h("span", { class: "player__tag" }, "host") : p.id === state.me ? h("span", { class: "player__tag" }, "you") : null,
          host && p.id !== state.me ? h("button", { class: "player__x", "aria-label": `Remove ${p.name}`, onclick: () => send({ t: "kick", pid: p.id }) }, "×") : null,
        ))),
    ),
    decks.length ? h("div", { class: "card" },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("span", { class: "eyebrow" }, "Booster decks"),
        h("span", { class: "label" }, chosen.size ? `${chosen.size} picked` : "all decks")),
      h("div", { class: "packs" }, decks.map((d) => pack(d, { selected: chosen.has(d.id), onclick: host ? () => toggleDeck(d.id) : () => { ui.infoDeck = d.id; screenKey = ""; render(); } }))),
      shown ? h("div", { class: "deckinfo" }, h("p", { class: "deckinfo__name" }, shown.name), h("p", { class: "muted" }, shown.description || "")) : null,
      h("p", { class: "muted", style: "font-size:13px" }, host ? "Tap packs to pick the decks for this game. None picked = all decks." : "The host picks the decks."),
    ) : null,
    h("div", { class: "card" },
      h("span", { class: "label" }, "The run"),
      h("ol", { class: "steps" }, state.rounds.map((r, i) => h("li", {}, h("span", { class: "pixel" }, pad2(i + 1)), h("span", {}, r.label)))),
      h("p", { class: "muted", style: "font-size:13px" }, "Roasts are for fun: roast the vibe, never someone's looks, identity, health or background."),
    ),
    h("div", { class: "sticky-cta" },
      host
        ? h("button", { class: "btn", disabled: !enough, onclick: () => send({ t: "start", categoryIds: state.categoryIds || [] }) }, enough ? "Start the game" : "Waiting for players")
        : h("p", { class: "pixel center muted", style: "text-align:center" }, "Waiting for the host to start…"),
    ),
  );
}

function renderIntro() {
  const r = state.round;
  return h("section", { class: "screen" }, hud(false),
    h("div", { class: "intro" },
      h("span", { class: "intro__num" }, `Round ${pad2(r.index + 1)} / ${pad2(state.totalRounds)}`),
      h("h2", { class: "intro__title" }, r.label),
      h("p", { class: "intro__rules" }, r.rules),
      r.rule ? h("div", { class: "card card--law" }, h("div", { class: "row" }, crownIcon("crown--lg"), h("span", { class: "eyebrow" }, `New rule by ${crownWord(r.rule.crown)} ${r.rule.by}`)), h("p", { class: "law__text" }, r.rule.text), h("p", { class: "muted", style: "font-size:13px" }, "Valid all round. Break it, drink.")) : null,
      h("span", { class: "pixel muted" }, "get ready ", h("span", { "data-secs": "" }, "")),
    ),
  );
}

function renderWriting() {
  const r = state.round;
  const tasks = state.tasks || [];
  if (!tasks.length) {
    return h("section", { class: "screen" }, hud(),
      h("div", { class: "card" }, h("span", { class: "eyebrow" }, "You're in next round"), h("p", {}, "This round started before you joined. Hang tight, you can vote in a sec.")),
      waitingList("Writing"));
  }
  const open = tasks.filter((t) => !t.answer);
  const parts = [hud(), h("div", { class: "row", style: "justify-content:space-between" },
    h("span", { class: "eyebrow" }, r.title),
    h("span", { class: "pixel muted" }, `${tasks.length - open.length}/${tasks.length}`))];
  if (state.wildcard) {
    // Scratch it free the first time you see it this round (like the shop's scratch card). Afterwards it stays open.
    const wkey = `${state.gameNo}:${r.index}`;
    const word = h("p", { style: "font-weight:700;font-size:18px;margin:0" }, state.wildcard);
    parts.push(h("div", { class: "card card--secret" }, h("span", { class: "eyebrow" }, "Secret wildcard · only you see this"),
      ui.scratched === wkey ? word : Fx.scratch(h("div", { class: "scratch__inner" }, word), { label: "scratch your wildcard", autoMs: 12000, onReveal: () => (ui.scratched = wkey) }),
      h("p", { class: "muted", style: "font-size:13px" }, "Use it in every answer this round.")));
  }

  if (!open.length) {
    parts.push(
      h("div", { class: "locked" }, h("div", { class: "locked__icon" }, "✓"), h("p", { class: "pixel" }, "All locked in"), h("p", { class: "muted" }, "Waiting for the others…")),
      h("div", { class: "card" }, h("span", { class: "label" }, "Your answers"), h("ol", { class: "steps" }, tasks.map((t, i) => h("li", {}, h("span", { class: "pixel" }, pad2(i + 1)), h("span", {}, h("span", { class: "muted" }, t.prompt + " "), h("b", {}, t.answer)))))),
      waitingList("Who's done"),
    );
    return h("section", { class: "screen" }, parts);
  }
  const task = open[0];
  const num = tasks.indexOf(task) + 1;
  parts.push(h("div", { class: "card card--pink" },
    h("div", { class: "row", style: "justify-content:space-between" }, h("span", { class: "label" }, `Prompt ${num} of ${tasks.length}`), task.target ? h("span", { class: "tag tag--cyan" }, `roast ${task.target}`) : null),
    h("p", { class: "prompt" }, task.prompt)));
  const max = state.maxAnswerLength;
  const ta = h("textarea", { class: "textarea", maxlength: max, placeholder: task.target ? `Roast ${task.target}…` : "Your answer…", enterkeyhint: num < tasks.length ? "next" : "send", "aria-label": "Your answer" });
  ta.value = ui.drafts[task.mid] || "";
  const counter = h("span", { class: "pixel muted counter" }, `${ta.value.length}/${max}`);
  const btn = h("button", { class: "btn", disabled: !ta.value.trim(), "data-fx-tap": "off" }, open.length > 1 ? "Lock it in · next" : "Lock it in");
  const submit = () => {
    const text = ta.value.trim();
    if (!text) return;
    btn.disabled = true;
    Fx.fx("lock");
    send({ t: "submit", mid: task.mid, text });
    // Show the next prompt right away (inside the tap, so phones keep the keyboard open).
    task.answer = text;
    ui.sent[task.mid] = text;
    ui.focusNext = true;
    render();
  };
  ta.addEventListener("input", () => { ui.drafts[task.mid] = ta.value; counter.textContent = `${ta.value.length}/${max}`; counter.classList.toggle("warn", ta.value.length > max - 15); btn.disabled = !ta.value.trim(); });
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } });
  btn.addEventListener("click", submit);
  parts.push(h("div", { class: "card" }, ta, counter), h("div", { class: "sticky-cta" }, btn));
  return h("section", { class: "screen" }, parts);
}

function matchHead(m, suffix) {
  return [h("div", { class: "row", style: "justify-content:space-between" },
      h("span", { class: "eyebrow" }, `${state.round.title} · ${suffix}`),
      h("span", { class: "pixel muted" }, `duel ${m.number}/${m.total}`)),
    h("div", { class: "card card--pink" },
      m.target ? h("span", { class: "tag tag--cyan", style: "justify-self:start;align-self:flex-start" }, `roasting ${m.target}`) : h("span", { class: "label" }, "Prompt"),
      h("p", { class: "prompt" }, m.prompt))];
}

function renderVoting() {
  const r = state.round;
  const m = state.match;
  const parts = [hud(), ...matchHead(m, "vote")];
  if (m.amAuthor) {
    parts.push(h("div", { class: "card" }, h("span", { class: "eyebrow" }, "Your duel"), h("p", {}, "One of these is yours. Hands off the vote, let the others decide.")),
      h("ul", { class: "answers" }, m.entries.map((e) => h("li", {}, h("div", { class: `answer ${e.mine ? "sel" : ""}`, style: "cursor:default" }, e.mine ? h("span", { class: "answer__meta" }, h("span"), h("span", { class: "tag tag--pink" }, "yours")) : null, h("span", {}, e.text), e.wildcard ? h("span", { class: "wild" }, `Wildcard: ${e.wildcard}`) : null)))),
      waitingList("Who voted"));
    return h("section", { class: "screen" }, parts);
  }
  if (m.myVote) {
    parts.push(h("div", { class: "locked" }, h("div", { class: "locked__icon" }, "✓"), h("p", { class: "pixel" }, "Vote locked")), waitingList("Who voted"));
    return h("section", { class: "screen" }, parts);
  }
  parts.push(h("p", { class: "muted" }, r.wildcardCheck ? "Tap the better answer. Tick every answer that nailed its wildcard." : "Tap the better answer. It's anonymous."));
  const btn = h("button", { class: "btn", disabled: !ui.vote, "data-fx-tap": "off", onclick: () => { Fx.fx("lock"); send({ t: "vote", eid: ui.vote, checks: [...ui.checks] }); } }, "Lock my vote");
  const list = h("ul", { class: "answers" }, m.entries.map((e) => {
    const card = h("button", {
      class: `answer ${ui.vote === e.eid ? "sel" : ""}`, "aria-pressed": String(ui.vote === e.eid), "data-fx-tap": "off",
      onclick: () => { Fx.fx("select"); ui.vote = e.eid; list.querySelectorAll(".answer").forEach((a) => { const on = a.dataset.eid === e.eid; a.classList.toggle("sel", on); a.setAttribute("aria-pressed", String(on)); }); btn.disabled = false; },
    }, h("span", {}, e.text), e.wildcard ? h("span", { class: "wild" }, `Wildcard: ${e.wildcard}`) : null);
    card.dataset.eid = e.eid;
    const li = h("li", { style: "display:grid;gap:6px" }, card);
    if (r.wildcardCheck && e.wildcard) {
      const nail = h("button", { class: "nail", "aria-pressed": String(ui.checks.has(e.eid)), onclick: () => {
        ui.checks.has(e.eid) ? ui.checks.delete(e.eid) : ui.checks.add(e.eid);
        nail.setAttribute("aria-pressed", String(ui.checks.has(e.eid)));
        nail.querySelector(".nail__box").textContent = ui.checks.has(e.eid) ? "✓" : "";
      } }, h("span", { class: "nail__box" }, ui.checks.has(e.eid) ? "✓" : ""), "Nailed the wildcard");
      li.append(nail);
    }
    return li;
  }));
  parts.push(list, h("div", { class: "sticky-cta" }, btn));
  return h("section", { class: "screen" }, parts);
}

function renderReveal() {
  const r = state.round;
  const m = state.match;
  const sc = state.scoring || {};
  const parts = [hud(), ...matchHead(m, "reveal")];
  (m.results || []).forEach((e, i) => {
    const author = state.players.find((p) => p.id === e.authorId) || { name: e.author || "?", color: 7 };
    const badges = [];
    if (e.winner) badges.push(h("span", { class: "tag tag--pink" }, r.type === "roast" ? `roast champ +${sc.roastWinBonus}` : `duel won +${sc.roundWinBonus}`));
    if (e.fulfilled) badges.push(h("span", { class: "tag tag--cyan" }, `wildcard nailed +${sc.wildcardBonus}`));
    parts.push(h("div", { class: `result ${e.winner ? "win" : ""}`, style: `animation-delay:${i * 0.15}s` },
      h("p", { class: "result__text" }, e.text),
      e.wildcard ? h("span", { class: "wild" }, `Wildcard: ${e.wildcard}`) : null,
      h("div", { class: "result__by" }, avatar(author), h("span", {}, author.name), h("span", { class: "muted", style: "font-weight:400;font-size:13px" }, `${e.votes} vote${e.votes === 1 ? "" : "s"}`), h("span", { class: "result__pts" }, `+${e.points.total}`)),
      badges.length ? h("div", { class: "chips" }, badges) : null,
    ));
  });
  if (m.voters === 0) parts.push(h("p", { class: "muted" }, "Nobody voted on this one."));
  return h("section", { class: "screen" }, parts);
}

function board(list = state.players, showGain = false) {
  const sorted = [...list].sort((a, b) => b.score - a.score);
  let rank = 0, last = null;
  return h("ol", { class: "board" }, sorted.map((p, i) => {
    if (p.score !== last) { rank = i + 1; last = p.score; }
    return h("li", { class: `${p.id === state.me ? "me" : ""} ${isRuler(p) ? "ruler" : ""}` }, h("span", { class: "rank" }, pad2(rank)), h("span", { class: "av-wrap" }, avatar(p), isRuler(p) ? crownIcon("crown--on") : null), h("span", {}, p.name, isRuler(p) ? h("span", { class: "ruler-tag" }, crownWord(state.ruler.crown)) : null),
      showGain && p.gained ? h("span", { class: "tag tag--pink", style: "margin-left:auto" }, `+${p.gained}`) : null,
      h("span", { class: "pts", style: showGain && p.gained ? "margin-left:10px" : "" }, `${p.score}`));
  }));
}

function renderResults() {
  const r = state.round;
  const next = state.rounds[r.index + 1];
  return h("section", { class: "screen" }, hud(),
    h("span", { class: "eyebrow" }, `${r.title} · done`),
    h("h2", { class: "h2" }, "leaderboard"),
    board(state.players, true),
    r.losers?.length ? h("div", { class: "card card--shot" },
      h("span", { class: "eyebrow" }, "Shot o'clock"),
      h("p", { class: "shot__text" }, r.losers.length === state.players.filter((p) => p.playing).length ? "Everyone tied. Everyone drinks a shot." : `${r.losers.join(" & ")} ${r.losers.length > 1 ? "drink" : "drinks"} a shot.`),
      h("p", { class: "muted", style: "font-size:13px" }, "Lowest score this round. Not drinking? A water shot counts too.")) : null,
    state.ruler && next ? h("p", { class: "muted", style: "text-align:center" }, `${crownWord(state.ruler.crown)} ${state.ruler.name} sets a new rule for the next round.`) : null,
    next ? h("p", { class: "pixel muted", style: "text-align:center" }, `next up: ${next.label}`) : h("p", { class: "pixel muted", style: "text-align:center" }, "final scores incoming"),
  );
}


const RULE_IDEAS = ["Only drink with your left hand", "Nobody says the word \"drink\"", "No first names, only nicknames", "Toast before every sip", "No pointing at people", "Read every answer in a fake accent", "Say \"sin in paradise\" before you vote"];

function renderDecree() {
  const ruler = state.players.find((p) => p.id === state.ruler?.id);
  const title = crownWord(state.ruler?.crown);
  if (!state.decree?.mine) {
    return h("section", { class: "screen" }, hud(),
      h("div", { class: "decree" },
        h("div", { class: "decree__av" }, ruler ? avatar(ruler, "xl") : null, crownIcon("crown--xl")),
        h("span", { class: "eyebrow" }, `all hail the ${title.toLowerCase()}`),
        h("h2", { class: "podium__name" }, ruler?.name || "?"),
        h("p", { class: "muted" }, `${title} ${ruler?.name || ""} is writing a new rule for the next round. Break it, drink.`)),
    );
  }
  const ta = h("textarea", { class: "textarea", maxlength: 100, placeholder: "Your new rule…", "aria-label": "Your new rule" });
  ta.value = ui.decree || "";
  const btn = h("button", { class: "btn", disabled: !ta.value.trim(), "data-fx-tap": "off" }, "Make it law");
  ta.addEventListener("input", () => { ui.decree = ta.value; btn.disabled = !ta.value.trim(); });
  btn.addEventListener("click", () => { const t = ta.value.trim(); if (!t) return; btn.disabled = true; ui.decree = ""; Fx.fx("crown"); send({ t: "decree", text: t }); });
  return h("section", { class: "screen" }, hud(),
    h("div", { class: "decree" },
      h("div", { class: "decree__av" }, ruler ? avatar(ruler, "xl") : null, crownIcon("crown--xl")),
      h("span", { class: "eyebrow" }, `you're the ${title.toLowerCase()}`),
      h("p", {}, "You lead the game, so you make the rules. Pick one for the next round. Whoever breaks it drinks.")),
    h("div", { class: "card card--law" }, ta,
      h("div", { class: "chips" }, RULE_IDEAS.map((idea) => h("button", { class: "chip", onclick: () => { ta.value = idea; ui.decree = idea; btn.disabled = false; } }, idea)))),
    h("div", { class: "sticky-cta" }, btn),
  );
}

function confetti() {
  const box = h("div", { class: "confetti", "aria-hidden": "true" });
  const colors = ["#fc048c", "#00e0ff", "#ffffff", "#fc048c"];
  for (let i = 0; i < 70; i++) {
    const s = h("i");
    s.style.left = Math.random() * 100 + "vw";
    s.style.background = colors[i % colors.length];
    s.style.animationDuration = 2.2 + Math.random() * 2.5 + "s";
    s.style.animationDelay = Math.random() * 0.8 + "s";
    box.append(s);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 6000);
}

function renderFinal() {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const top = sorted[0]?.score ?? 0;
  const winners = sorted.filter((p) => p.score === top);
  setTimeout(confetti, 200);
  return h("section", { class: "screen" },
    h("div", { class: "podium" },
      h("span", { class: "podium__crown" }, winners.length > 1 ? "shared crown" : "winner"),
      h("div", { class: "podium__avatars" }, winners.map((w) => h("span", { class: "av-wrap" }, avatar(w, "xl"), crownIcon("crown--xl")))),
      h("h2", { class: "podium__name" }, winners.map((w) => w.name).join(" & ")),
      h("p", { class: "pixel muted" }, `${top} points · sin in paradise`),
    ),
    h("span", { class: "label" }, "Final leaderboard"),
    board(),
    h("div", { class: "sticky-cta", style: "display:grid;gap:10px" },
      isHost() ? h("button", { class: "btn", onclick: () => send({ t: "again" }) }, "Play again") : h("p", { class: "pixel muted", style: "text-align:center" }, "The host can start a rematch"),
      h("button", { class: "btn btn--ghost", onclick: () => leave() }, "Leave room"),
    ),
  );
}

// ---- Presentation Mode ------------------------------------------------------------------
// A big screen (TV, beamer, laptop on HDMI) that watches a room without playing: room code + QR,
// the table, every prompt, the duels, the reveals and the scores. Players keep using their phones.
const TV_SVG = '<svg viewBox="0 0 24 20" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M7 19h10M12 15v4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 6h4M6 9.5h7" stroke="#fc048c" stroke-width="2" stroke-linecap="round"/></svg>';
function tvIcon(cls = "") { const el = h("span", { class: `tv ${cls}` }); el.innerHTML = TV_SVG; return el; }
const presentUrl = (code) => `${location.origin}/?present=${code}${params.get("share") ? "&share=" + encodeURIComponent(params.get("share")) : ""}`;
const joinUrl = () => `${SHARE_BASE}${SHARE_BASE.includes("?") ? "&" : "?"}room=${state.code}`;
const shortUrl = (u) => { try { const x = new URL(u); return (x.host + x.pathname).replace(/\/$/, ""); } catch { return u; } };

// Chip in the phone lobby: open the room on a TV, and see whether a screen is connected.
function presentChip() {
  const on = (state.screens || 0) > 0;
  return h("div", { class: `present-chip ${on ? "is-on" : ""}` },
    tvIcon(),
    h("span", { class: "present-chip__txt" }, h("b", {}, "Presentation Mode"), h("span", { class: "muted" }, on ? " · screen connected" : " · show the game on a TV or beamer")),
    h("a", { class: "btn btn--ghost btn--small", href: presentUrl(state.code), target: "_blank", rel: "noopener" }, on ? "Open again" : "Open"));
}

function renderPresentSetup() {
  $app.replaceChildren();
  document.body.classList.add("is-home");
  document.body.dataset.bg = "home";
  const codeIn = h("input", { class: "input input--code", maxlength: 4, placeholder: "CODE", autocapitalize: "characters", autocomplete: "off", value: (params.get("room") || "").toUpperCase() });
  const go = async (code) => {
    code = String(code || "").toUpperCase().replace(/[^A-Z]/g, "");
    if (code.length !== 4) return toast("Room codes have 4 letters.");
    const res = await fetch(`/api/rooms/${code}`).then((r) => r.json()).catch(() => null);
    if (!res?.exists) return toast("Room not found. Check the code.");
    startPresent(code);
  };
  const create = async () => {
    const res = await fetch("/api/rooms", { method: "POST" }).then((r) => r.json()).catch(() => null);
    if (!res?.code) return toast("Couldn't open a room. Try again.");
    startPresent(res.code);
  };
  $app.append(h("section", { class: "screen" },
    h("div", { class: "row", style: "justify-content:space-between" }, h("span", { class: "eyebrow" }, "presentation mode"), h("button", { class: "link", onclick: () => renderHome() }, "Back")),
    h("div", { class: "logo" }, h("h1", { class: "logo__mark" }, h("img", { src: "/img/sinlash-logo.svg", alt: "sinlash", width: 640, height: 220 }))),
    h("div", { class: "card" },
      h("div", { class: "row" }, tvIcon("tv--lg"), h("p", { style: "margin:0" }, "Put this screen on a TV or beamer. It doesn't play: it shows the room code, the duels, the votes and the scores while everyone plays on their phone.")),
      h("button", { class: "btn", onclick: create }, "Open a new room on this screen"),
      h("div", { class: "divider pixel" }, "or show a room"),
      h("div", { class: "row" }, codeIn, h("button", { class: "btn btn--ghost", style: "width:auto;flex:none", onclick: () => go(codeIn.value) }, "Show")),
      h("p", { class: "muted", style: "font-size:13px;margin:0" }, "Tip: press F for fullscreen. The first player who joins becomes the host and starts the game."),
    ),
  ));
}

function startPresent(code) {
  session = { code, present: true };
  const u = new URL(location.href); u.searchParams.delete("room"); u.searchParams.set("present", code); history.replaceState(null, "", u);
  document.body.classList.add("is-present");
  Fx.setRole("screen");
  keepAwake();
  connect();
}

// Keep the TV from going to sleep while the game runs.
async function keepAwake() {
  try { keepAwake.lock = await navigator.wakeLock?.request("screen"); } catch { /* not supported */ }
}
document.addEventListener("visibilitychange", () => { if (session?.present && document.visibilityState === "visible") keepAwake(); });
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
document.addEventListener("keydown", (e) => { if (session?.present && (e.key === "f" || e.key === "F") && !e.target.closest?.("input,textarea")) toggleFullscreen(); });

function pBar() {
  const idx = state.round ? state.round.index : -1;
  const inGame = state.phase !== "lobby" && state.phase !== "final";
  return h("header", { class: "pres__bar" },
    h("img", { class: "pres__logo", src: "/img/sinlash-logo.svg", alt: "sinlash" }),
    inGame ? h("div", { class: "pips pres__pips" }, state.rounds.map((_, i) => h("span", { class: `pip ${i < idx ? "done" : i === idx ? "now" : ""}` }))) : null,
    inGame && state.round ? h("span", { class: "pres__round" }, `Round ${idx + 1}/${state.totalRounds} · ${state.round.label}`) : h("span"),
    h("span", { class: "grow" }),
    state.phaseEndsAt && inGame ? h("span", { class: "pres__secs secs", "data-secs": "" }, "") : null,
    state.phase !== "lobby" ? h("span", { class: "pres__code" }, h("span", { class: "muted" }, shortUrl(SHARE_BASE) + " · "), h("b", {}, state.code)) : null,
    h("button", { class: "pres__fs", onclick: toggleFullscreen, title: "Fullscreen (F)", "aria-label": "Fullscreen" }, "⛶"),
  );
}

function pFrame(phase, ...stage) {
  return h("section", { class: `pres pres--${phase}` },
    pBar(),
    state.round?.rule && !["intro", "lobby", "final"].includes(phase) ? h("div", { class: "lawbar pres__law" }, crownIcon("crown--lg"), h("span", {}, h("b", {}, `${crownWord(state.round.rule.crown)}'s rule: `), state.round.rule.text)) : null,
    h("main", { class: "pres__stage" }, ...stage),
    state.phaseEndsAt && phase !== "lobby" ? h("div", { class: "timer pres__timer" }, h("div", { class: "timer__bar", "data-timer-bar": "" })) : null,
  );
}

function pPlayer(p, { done = null, sub = null, big = false } = {}) {
  return h("div", { class: `pp ${big ? "pp--big" : ""} ${p.connected ? "" : "off"} ${done === true ? "is-done" : done === false ? "is-wait" : ""}` },
    h("span", { class: "pp__av av-wrap" }, h("img", { src: avSrc(p.avatar), alt: "" }), isRuler(p) ? crownIcon("crown--on") : null, done === true ? h("span", { class: "pp__ok" }, "✓") : null),
    h("span", { class: "pp__name" }, p.id === state.hostId && state.phase === "lobby" ? "★ " : "", p.name),
    sub != null ? h("span", { class: "pp__sub" }, sub) : null);
}

function pLobby() {
  const players = state.players.filter((p) => p.connected);
  const host = state.players.find((p) => p.id === state.hostId);
  const qr = h("div", { class: "pres__qr" }); qr.innerHTML = qrSvg(joinUrl());
  const chosen = new Set(state.categoryIds || []);
  const decks = (ui.categories || []).filter((d) => chosen.has(d.id));
  if (!ui.categories) { ui.categories = []; fetch("/api/categories").then((r) => r.json()).then((c) => { ui.categories = c; screenKey = ""; render(); }).catch(() => {}); }
  return pFrame("lobby",
    h("div", { class: "pres__join" },
      h("span", { class: "eyebrow" }, "scan to join"),
      qr,
      h("span", { class: "pres__or muted" }, "or go to ", h("b", {}, shortUrl(SHARE_BASE)), " and enter"),
      h("span", { class: "pres__bigcode" }, state.code),
    ),
    h("div", { class: "pres__side" },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("span", { class: "pres__h" }, state.gameNo ? "back in the lobby" : "who's in"),
        h("span", { class: "pres__count" }, `${players.length}/10`)),
      players.length
        ? h("div", { class: "pres__roster" }, players.map((p) => pPlayer(p, { big: true })))
        : h("p", { class: "pres__empty muted" }, "Nobody here yet. Grab your phone and scan the code."),
      h("div", { class: "pres__info" },
        h("p", {}, players.length < 3 ? `Need ${3 - players.length} more to start (3 to 10 players, 18+).` : host ? `${host.name} starts the game on their phone.` : "Ready when you are."),
        h("p", { class: "muted" }, "Decks: ", decks.length ? decks.map((d) => d.name.replace(/\s*·.*$/, "")).join(" · ") : "all decks", "  ·  ", state.rounds.map((r) => r.label).join(" > ")),
      ),
    ),
  );
}

function pIntro() {
  const r = state.round;
  return pFrame("intro",
    h("div", { class: "pres__center" },
      h("span", { class: "intro__num" }, `Round ${pad2(r.index + 1)} / ${pad2(state.totalRounds)}`),
      h("h2", { class: "intro__title pres__title" }, r.label),
      h("p", { class: "pres__rules" }, r.rules),
      r.rule ? h("div", { class: "card card--law pres__lawcard" }, h("div", { class: "row" }, crownIcon("crown--lg"), h("span", { class: "eyebrow" }, `New rule by ${crownWord(r.rule.crown)} ${r.rule.by}`)), h("p", { class: "law__text" }, r.rule.text), h("p", { class: "muted" }, "Valid all round. Break it, drink.")) : null,
      h("span", { class: "pixel muted" }, "get ready ", h("span", { "data-secs": "" }, "")),
    ));
}

function pWriting() {
  const playing = state.players.filter((p) => p.playing && p.connected);
  const done = playing.filter((p) => p.done).length;
  return pFrame("writing",
    h("div", { class: "pres__center" },
      h("span", { class: "eyebrow" }, state.round.title),
      h("h2", { class: "pres__headline" }, "Check your phone!"),
      h("p", { class: "pres__rules" }, `Everyone answers ${state.promptsPerPlayer} prompts. Every prompt is a duel against another player.`),
      h("div", { class: "pres__roster pres__roster--status" }, playing.map((p) => pPlayer(p, { done: p.done }))),
      h("p", { class: "pres__count" }, `${done}/${playing.length} locked in`),
    ));
}

function pVoting() {
  const m = state.match;
  const voters = state.players.filter((p) => p.connected && !p.author);
  return pFrame("voting",
    h("div", { class: "pres__duelhead" },
      h("span", { class: "eyebrow" }, `${state.round.title} · duel ${m.number}/${m.total}`),
      m.target ? h("span", { class: "tag tag--cyan pres__tag" }, `roasting ${m.target}`) : null,
      h("p", { class: "pres__prompt" }, m.prompt)),
    h("div", { class: `pres__duel n${m.entries.length}` }, m.entries.map((e, i) =>
      h("div", { class: "pres__answer", style: `animation-delay:${0.2 + i * 0.25}s` },
        h("span", { class: "pres__letter" }, "ABC"[i]),
        h("p", {}, e.text),
        e.wildcard ? h("span", { class: "wild" }, `Wildcard: ${e.wildcard}`) : null))),
    h("div", { class: "pres__voters" }, h("span", { class: "pres__h" }, "vote on your phone"), voters.map((p) => pPlayer(p, { done: p.done }))),
  );
}

function pReveal() {
  const r = state.round;
  const m = state.match;
  const sc = state.scoring || {};
  const res = m.results || [];
  return pFrame("reveal",
    h("div", { class: "pres__duelhead" },
      h("span", { class: "eyebrow" }, `${r.title} · duel ${m.number}/${m.total} · reveal`),
      m.target ? h("span", { class: "tag tag--cyan pres__tag" }, `roasting ${m.target}`) : null,
      h("p", { class: "pres__prompt" }, m.prompt)),
    h("div", { class: `pres__duel n${res.length}` }, res.map((e, i) => {
      const author = state.players.find((p) => p.id === e.authorId) || { name: e.author || "?", avatar: null, connected: true };
      return h("div", { class: `pres__answer is-revealed ${e.winner ? "win" : ""}`, style: `animation-delay:${i * 0.2}s` },
        e.winner ? h("span", { class: "pres__winner" }, r.type === "roast" ? `roast champ +${sc.roastWinBonus}` : `duel won +${sc.roundWinBonus}`) : null,
        h("p", {}, e.text),
        e.wildcard ? h("span", { class: "wild" }, `Wildcard: ${e.wildcard}${e.fulfilled ? ` · nailed +${sc.wildcardBonus}` : ""}`) : null,
        h("div", { class: "pres__by" }, author.avatar ? h("img", { src: avSrc(author.avatar), alt: "" }) : null, h("b", {}, author.name),
          h("span", { class: "muted" }, `${e.votes} vote${e.votes === 1 ? "" : "s"}`), h("span", { class: "pres__pts" }, `+${e.points.total}`)));
    })),
    m.voters === 0 ? h("p", { class: "muted pres__note" }, "Nobody voted on this one.") : null,
  );
}

function pBoard(showGain) {
  const sorted = [...state.players].filter((p) => p.connected || p.score).sort((a, b) => b.score - a.score);
  let rank = 0, last = null;
  return h("ol", { class: `pres__board ${sorted.length > 6 ? "two" : ""}` }, sorted.map((p, i) => {
    if (p.score !== last) { rank = i + 1; last = p.score; }
    return h("li", { class: `${isRuler(p) ? "ruler" : ""} ${rank === 1 ? "first" : ""}`, style: `animation-delay:${i * 0.08}s` },
      h("span", { class: "rank" }, pad2(rank)),
      h("span", { class: "av-wrap" }, h("img", { src: avSrc(p.avatar), alt: "" }), isRuler(p) ? crownIcon("crown--on") : null),
      h("span", { class: "nm" }, p.name, isRuler(p) && state.ruler ? h("span", { class: "ruler-tag" }, crownWord(state.ruler.crown)) : null),
      showGain && p.gained ? h("span", { class: "gain" }, `+${p.gained}`) : null,
      h("span", { class: "pts" }, p.score));
  }));
}

function pResults() {
  const r = state.round;
  const next = state.rounds[r.index + 1];
  return pFrame("results",
    h("div", { class: "pres__cols" },
      h("div", { class: "pres__main" }, h("span", { class: "eyebrow" }, `${r.title} · done`), h("h2", { class: "pres__headline" }, "leaderboard"), pBoard(true)),
      h("div", { class: "pres__aside" },
        r.losers?.length ? h("div", { class: "card card--shot pres__shot" },
          h("span", { class: "eyebrow" }, "Shot o'clock"),
          h("p", { class: "shot__text" }, r.losers.length === state.players.filter((p) => p.playing).length ? "Everyone tied. Everyone drinks a shot." : `${r.losers.join(" & ")} ${r.losers.length > 1 ? "drink" : "drinks"} a shot.`),
          h("p", { class: "muted" }, "Lowest score this round. Water counts too.")) : null,
        state.ruler && next ? h("p", { class: "pres__rules" }, `${crownWord(state.ruler.crown)} ${state.ruler.name} sets a new rule for the next round.`) : null,
        h("p", { class: "pixel muted" }, next ? `next up: ${next.label}` : "final scores incoming"),
      )));
}

function pDecree() {
  const ruler = state.players.find((p) => p.id === state.ruler?.id);
  const title = crownWord(state.ruler?.crown);
  return pFrame("decree",
    h("div", { class: "pres__center" },
      h("div", { class: "decree__av pres__hero" }, ruler ? h("img", { src: avSrc(ruler.avatar), alt: "" }) : null, crownIcon("crown--xl")),
      h("span", { class: "eyebrow" }, `all hail the ${title.toLowerCase()}`),
      h("h2", { class: "podium__name pres__title" }, ruler?.name || "?"),
      h("p", { class: "pres__rules" }, `${title} ${ruler?.name || ""} is writing a new rule for the next round. Break it, drink.`)));
}

function pFinal() {
  const reel = stageReel();
  if (reel) return reel;
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const top = sorted[0]?.score ?? 0;
  const winners = sorted.filter((p) => p.score === top);
  if (ui.confettiGame !== state.gameNo) { ui.confettiGame = state.gameNo; setTimeout(confetti, 200); }
  return pFrame("final",
    h("div", { class: "pres__cols" },
      h("div", { class: "pres__main podium" },
        h("span", { class: "podium__crown" }, winners.length > 1 ? "shared crown" : "winner"),
        h("div", { class: "podium__avatars" }, winners.map((w) => h("span", { class: "av-wrap pres__hero" }, h("img", { src: avSrc(w.avatar), alt: "" }), crownIcon("crown--xl")))),
        h("h2", { class: "podium__name pres__title" }, winners.map((w) => w.name).join(" & ")),
        h("p", { class: "pixel muted" }, `${top} points · sin in paradise`)),
      h("div", { class: "pres__aside" }, h("span", { class: "pres__h" }, "final leaderboard"), pBoard(false),
        h("p", { class: "muted" }, "The host can start a rematch on their phone."))));
}

function presentKey(s) {
  const r = s.round;
  const ppl = JSON.stringify(s.players.map((p) => [p.id, p.connected, p.name, p.avatar, p.done, p.score]));
  return `P:${s.phase}:${r?.index ?? "-"}:${s.gameNo}:${s.match?.number ?? ""}:${ppl}:${s.hostId}:${JSON.stringify(s.categoryIds || [])}:${ui.categories?.length || 0}`;
}

function renderPresent() {
  const key = presentKey(state);
  if (key === screenKey) return;
  const samePhase = screenKey.split(":").slice(0, 5).join(":") === key.split(":").slice(0, 5).join(":");
  screenKey = key;
  document.body.classList.remove("is-home");
  document.body.dataset.bg = state.phase === "lobby" ? "home" : "game";
  document.body.classList.add("is-present");
  document.body.classList.toggle("is-present-lobby", state.phase === "lobby");
  if (!samePhase) tick.total = state.phaseEndsAt ? Math.max(1, state.phaseEndsAt - (Date.now() + clockOffset)) : 1;
  const view = { lobby: pLobby, intro: pIntro, writing: pWriting, voting: pVoting, reveal: pReveal, results: pResults, decree: pDecree, final: pFinal }[state.phase];
  const el = view();
  if (samePhase) el.classList.add("no-anim");
  if (!samePhase) stageCut(el);
  $app.replaceChildren(el);
  el.start?.();
}

// ---- sound + haptics ---------------------------------------------------------------------
// The big screen carries the soundtrack and the public moments (joins, drops, winners, shots).
// Phones stay quiet except for their own moments: taps, your duel won, your shot, your crown.
const fxMem = { dropRound: null, tick: "", hurry: "" };
function fxOnState(prev, s) {
  const screen = !!s.screen;
  const ph = s.phase, was = prev?.phase;
  const roundKey = `${s.gameNo}:${s.round?.index ?? "-"}`;
  const newPhase = ph !== was || (prev && prev.gameNo !== s.gameNo);
  const newDuel = s.match?.number !== prev?.match?.number;
  // Sin Radio runs as long as we're in a room. The first reveal of a round gets the full drop
  // (filter sweep on the radio + riser + impact), later reveals in the same round just the impact.
  Fx.radio(true);
  const dropped = fxMem.dropRound === roundKey;
  if (ph === "reveal" && !dropped) { fxMem.dropRound = roundKey; if (screen) Fx.drop(); }
  if (ph === "final" && newPhase && screen) Fx.drop();
  const meP = s.players.find((p) => p.id === s.me);
  if (screen) {
    const on = (l) => (l || []).filter((p) => p.connected).length;
    if (prev && ph === "lobby" && was === "lobby") {
      if (on(s.players) > on(prev.players)) Fx.sfx("join");
      else if (on(s.players) < on(prev.players)) Fx.sfx("leave");
    }
    if (prev && ph === was && (ph === "writing" || ph === "voting") && s.players.filter((p) => p.done).length > prev.players.filter((p) => p.done).length) Fx.sfx("lock");
    if (newPhase || (ph === "voting" && newDuel)) {
      if (ph === "intro" || ph === "voting") Fx.sfx("whoosh");
      if (ph === "writing") Fx.sfx("select");
      if (ph === "results") { Fx.sfx("reveal"); if (s.round?.losers?.length) Fx.sfx("shot", 1.2); }
      if (ph === "decree") Fx.sfx("crown");
      if (ph === "final") { Fx.sfx("win", 0.9); Fx.sfx("crown", 1.8); }
    }
    if (ph === "reveal" && (newPhase || newDuel)) { if (dropped) Fx.sfx("impact"); if ((s.match?.results || []).some((e) => e.winner)) Fx.sfx("win", 0.9); }
    return;
  }
  if (!meP) return;
  if (newPhase && (ph === "intro" || ph === "voting")) Fx.haptic("select");
  if (ph === "voting" && newDuel && !newPhase) Fx.haptic("select");
  if (ph === "reveal" && (newPhase || newDuel)) {
    const mineE = (s.match?.results || []).find((e) => e.authorId === s.me);
    if (mineE?.winner) setTimeout(() => Fx.fx("win"), 600);
    else if (mineE) setTimeout(() => Fx.fx("wrong"), 600);
    else Fx.haptic("reveal");
  }
  if (ph === "results" && newPhase && s.round?.losers?.includes(meP.name)) setTimeout(() => Fx.fx("shot"), 900);
  if (ph === "decree" && newPhase && s.ruler?.id === s.me) Fx.fx("crown");
  if (ph === "final" && newPhase) {
    const top = Math.max(...s.players.map((p) => p.score));
    setTimeout(() => Fx.fx(meP.score === top ? "win" : "reveal"), 400);
  }
}
// Countdown: the big screen ticks through the last 5 seconds; a phone that still owes an answer buzzes at 10.
function fxTick(n) {
  if (!state || !["writing", "voting", "decree"].includes(state.phase)) return;
  const key = `${state.phase}:${state.gameNo}:${state.round?.index}:${state.match?.number ?? ""}`;
  if (state.screen) {
    if (n >= 1 && n <= 5 && fxMem.tick !== key + n) { fxMem.tick = key + n; Fx.sfx(n === 1 ? "tickLast" : "tick"); }
    return;
  }
  const owes = state.phase === "writing" ? (state.tasks || []).some((t) => !t.answer)
    : state.phase === "voting" ? !state.match?.amAuthor && !state.match?.myVote
    : !!state.decree?.mine;
  if (owes && n === 10 && fxMem.hurry !== key) { fxMem.hurry = key; Fx.haptic("hurry"); }
}

// ---- render dispatch -----------------------------------------------------------------
function keyFor(s) {
  const r = s.round;
  const base = `${s.phase}:${r?.index ?? "-"}:${s.gameNo}`;
  if (s.phase === "lobby") return base + ":" + JSON.stringify(s.players.map((p) => [p.id, p.connected, p.name, p.avatar])) + s.hostId + (ui.categories?.length || 0) + JSON.stringify(s.categoryIds || []) + ui.infoDeck + ":" + (s.screens || 0);
  if (s.phase === "writing") return base + `:${(s.tasks || []).filter((t) => t.answer).length}:${(s.tasks || []).length}:${s.hostId}`;
  if (s.phase === "voting") return base + `:${s.match?.number}:${!!s.match?.myVote}:${s.hostId}`;
  if (s.phase === "reveal") return base + `:${s.match?.number}:${s.hostId}`;
  return base + ":" + s.hostId;
}

function render() {
  if (!state) return;
  if (state.screen) return renderPresent();
  const key = keyFor(state);
  if (key !== screenKey) {
    const prevPhase = screenKey.split(":").slice(0, 2).join(":");
    const newPhase = key.split(":").slice(0, 2).join(":");
    if (prevPhase !== newPhase) {
      if (state.phase === "writing" && !prevPhase.startsWith("writing")) { ui.drafts = {}; ui.sent = {}; }
    }
    const prevDuel = screenKey.split(":").slice(0, 4).join(":");
    if (state.phase === "voting" && prevDuel !== key.split(":").slice(0, 4).join(":")) { ui.vote = null; ui.checks = new Set(); }
    screenKey = key;
    document.body.classList.remove("is-home");
  document.body.dataset.bg = state.phase === "lobby" ? "home" : "game";
    tick.total = state.phaseEndsAt ? Math.max(1, state.phaseEndsAt - (Date.now() + clockOffset)) : 1;
    const view = { lobby: renderLobby, intro: renderIntro, writing: renderWriting, voting: renderVoting, reveal: renderReveal, results: renderResults, decree: renderDecree, final: renderFinal }[state.phase];
    const el = view();
    // A TV is watching: phones get a reaction strip that throws emojis onto the big screen.
    if (state.screens && state.phase !== "lobby") el.append(Stage.reactBar((e) => send({ t: "react", e })));
    $app.replaceChildren(el);
    if (prevPhase !== newPhase) window.scrollTo({ top: 0 });
    const ta = $app.querySelector("textarea");
    if (ta && (ui.focusNext || matchMedia("(pointer:fine)").matches)) ta.focus();
    ui.focusNext = false;
  } else {
    // Same screen: only refresh live parts so typing and selections are not interrupted.
    const w = $app.querySelector('[data-dyn="waiting"]');
    if (w) w.replaceWith(waitingList(w.querySelector(".label").textContent));
    const chip = $app.querySelector(".score-chip");
    if (chip) chip.textContent = `${me()?.score ?? 0} pts`;
  }
}

// ---- boot -----------------------------------------------------------------------------
const bootCode = (params.get("room") || "").toUpperCase();
const presentCode = (params.get("present") || "").toUpperCase().replace(/[^A-Z]/g, "");
const saved = bootCode && loadSession(bootCode);
Fx.mount();
Stage.mount({ level: Fx.level });
Fx.autoTap();
if (presentCode.length === 4) startPresent(presentCode);
else if (params.has("present")) renderPresentSetup();
else if (saved?.pid) { session = saved; connect(); } else renderHome();
setInterval(() => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "ping" })); }, 25000);
// Back on the tab: reconnect only if the socket is really gone (not while it is still connecting).
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && session && wantSocket && (!ws || ws.readyState >= 2)) { retry = 0; connect(); }
});

// ---- TV stage (camera, lights, live reactions, moments of the night; see stage.js) ------
// stageMove(), stageOnState() and STAGE_GAME are this game's part; the rest is the same in every game.
const stagePlayer = (id) => state.players.find((p) => p.id === id);
const stageWho = (ids, s = state) => ids.map((id) => s.players.find((p) => p.id === id)).filter(Boolean).map((p) => ({ name: p.name, avatar: p.avatar }));
function stageCut(el) {
  const [move, flash, mood] = stageMove();
  Stage.mood(mood);
  if (move && !el.classList.contains("stg-reel")) Stage.cut(el, move, { flash });
}
function stageNight() {
  const key = `${STAGE_GAME}:${state.code}:${state.gameNo}`;
  if (ui.night?.key !== key) ui.night = Stage.night(key);
  return ui.night;
}
function stageOnReact(msg) {
  if (!state?.screen) return;
  Stage.react(stagePlayer(msg.pid), msg.e, avSrc);
  if (state.phase !== "lobby") stageNight().react(msg.e);
  const now = Date.now();
  if (now - (stageOnReact.at || 0) > 220) { stageOnReact.at = now; Fx.sfx("tap"); }
}
// Final on the TV: first the replay of the night's best moments, then the podium.
function stageReel() {
  const key = `${state.code}:${state.gameNo}`;
  if (ui.reelDone === key) return null;
  if (ui.reel?.key === key) return ui.reel;
  const night = stageNight();
  const best = night.reel(3).filter((m) => m.kind !== "pending");
  if (!best.length) { ui.reelDone = key; return null; }
  ui.reel = Stage.reel(best, { avatarSrc: avSrc, brand: STAGE_BRAND, onDone: () => { ui.reelDone = key; ui.reel = null; screenKey = ""; render(); } });
  ui.reel.key = key;
  return ui.reel;
}
const STAGE_GAME = "sinlash";
const STAGE_BRAND = "sinlash · tonight";
function stageMove() {
  const ph = state.phase;
  const move = { intro: "dolly", writing: "whip", voting: "pan", reveal: "crash", results: "crane", decree: "dolly", final: "crane" }[ph];
  const mood = ph === "lobby" ? "off" : ph === "reveal" || ph === "decree" ? "spot" : ph === "final" ? "party" : "sweep";
  return [move, ph === "reveal" ? "pink" : null, mood];
}
// Every duel becomes a moment: the winning line is the headline, a landslide or a dead heat adds drama.
function stageOnState(prev, s) {
  const m = s.match;
  if (!m || !s.round || !["voting", "reveal"].includes(s.phase)) return;
  const id = `${s.round.index}:${m.number}`;
  const night = stageNight();
  const eyebrow = `${s.round.title} · duel ${m.number}`;
  if (s.phase === "voting") { if (prev?.phase !== "voting" || prev?.match?.number !== m.number) night.moment(id, { kind: "pending", eyebrow, title: "", text: m.prompt }); return; }
  if (prev?.phase === "reveal" && prev?.match?.number === m.number) return;
  const res = [...(m.results || [])].sort((a, b) => b.votes - a.votes);
  const win = res[0];
  if (!win) return;
  const sweep = m.voters >= 2 && win.votes === m.voters;
  const tie = res.length > 1 && res[1].votes === win.votes && win.votes > 0;
  const kind = sweep ? "landslide" : tie ? "deadheat" : win.fulfilled ? "wildcard" : "duel";
  night.moment(id, {
    kind,
    eyebrow: sweep ? `${eyebrow} · every vote` : tie ? `${eyebrow} · dead heat` : win.fulfilled ? `${eyebrow} · wildcard nailed` : eyebrow,
    title: `“${win.text}”`,
    text: m.prompt,
    people: stageWho(tie ? res.filter((e) => e.votes === win.votes).map((e) => e.authorId) : [win.authorId], s),
    drama: (sweep ? 3 : tie ? 2 : 0) + (win.fulfilled ? 2 : 0) + (m.target ? 1 : 0),
  });
}
