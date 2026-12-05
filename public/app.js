// sinlash client. Vanilla JS, no build step. All game logic lives on the server;
// this file only renders state and sends player actions.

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
let ui = { categories: null, selectedCats: new Set(), vote: null, checks: new Set(), drafts: {}, sent: {} };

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
const avatar = (p) => h("span", { class: `avatar c${p.color % 8}`, "aria-hidden": "true" }, (p.name || "?")[0].toUpperCase());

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
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/api/rooms/${session.code}/ws`);
  ws.onopen = () => {
    retry = 0;
    ws.send(JSON.stringify({ t: "join", name: session.name, pid: session.pid, token: session.token }));
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.t === "welcome") { session.pid = msg.pid; session.token = msg.token; saveSession(); }
    else if (msg.t === "state") {
      clockOffset = msg.serverNow - Date.now();
      // Keep answers sent but not yet confirmed, so a late update can't jump back to an earlier prompt.
      for (const t of msg.tasks || []) if (!t.answer && ui.sent[t.mid]) t.answer = ui.sent[t.mid];
      state = msg;
      render();
    }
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
  if (session) localStorage.removeItem("sinlash:" + session.code);
  session = null; state = null; screenKey = "";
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
}
requestAnimationFrame(tick);

// ---- screens ---------------------------------------------------------------------
function renderHome() {
  $app.replaceChildren();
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

function renderLobby() {
  const host = isHost();
  const players = state.players;
  const enough = players.filter((p) => p.connected).length >= 3;
  if (host && !ui.categories) {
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
  return h("section", { class: "screen" },
    h("div", { class: "row", style: "justify-content:space-between" },
      h("span", { class: "eyebrow" }, state.gameNo ? "back in the lobby" : "lobby"),
      h("button", { class: "link", onclick: () => leave() }, "Leave"),
    ),
    h("div", { class: "code-box" },
      h("span", { class: "label" }, "Room code"),
      h("span", { class: "code-box__code" }, state.code),
      h("button", { class: "btn btn--ghost btn--small", onclick: share }, "Invite friends"),
    ),
    h("div", { class: "card" },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("span", { class: "label" }, `Players ${players.length}/10`),
        h("span", { class: "label" }, enough ? "ready" : "need 3+")),
      h("ul", { class: "players" }, players.map((p) =>
        h("li", { class: `player ${p.connected ? "" : "off"}` }, avatar(p),
          h("span", { class: "player__name" }, p.name),
          p.id === state.hostId ? h("span", { class: "player__tag" }, "host") : p.id === state.me ? h("span", { class: "player__tag" }, "you") : null,
          host && p.id !== state.me ? h("button", { class: "player__x", "aria-label": `Remove ${p.name}`, onclick: () => send({ t: "kick", pid: p.id }) }, "×") : null,
        ))),
    ),
    host && ui.categories?.length
      ? h("div", { class: "card" },
          h("span", { class: "label" }, "Categories (none picked = all)"),
          h("div", { class: "chips" }, ui.categories.map((c) =>
            h("button", { class: "chip", "aria-pressed": String(ui.selectedCats.has(c.id)), onclick: (e) => {
              ui.selectedCats.has(c.id) ? ui.selectedCats.delete(c.id) : ui.selectedCats.add(c.id);
              e.currentTarget.setAttribute("aria-pressed", String(ui.selectedCats.has(c.id)));
            } }, c.name))))
      : null,
    h("div", { class: "card" },
      h("span", { class: "label" }, "The run"),
      h("ol", { class: "steps" }, state.rounds.map((r, i) => h("li", {}, h("span", { class: "pixel" }, pad2(i + 1)), h("span", {}, r.label)))),
      h("p", { class: "muted", style: "font-size:13px" }, "Roasts are for fun: roast the vibe, never someone's looks, identity, health or background."),
    ),
    h("div", { class: "sticky-cta" },
      host
        ? h("button", { class: "btn", disabled: !enough, onclick: () => send({ t: "start", categoryIds: [...ui.selectedCats] }) }, enough ? "Start the game" : "Waiting for players")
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
  if (state.wildcard) parts.push(h("div", { class: "card card--secret" }, h("span", { class: "eyebrow" }, "Secret wildcard · only you see this"), h("p", { style: "font-weight:700;font-size:18px" }, state.wildcard), h("p", { class: "muted", style: "font-size:13px" }, "Use it in every answer this round.")));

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
  const btn = h("button", { class: "btn", disabled: !ta.value.trim() }, open.length > 1 ? "Lock it in · next" : "Lock it in");
  const submit = () => {
    const text = ta.value.trim();
    if (!text) return;
    btn.disabled = true;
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
  const btn = h("button", { class: "btn", disabled: !ui.vote, onclick: () => send({ t: "vote", eid: ui.vote, checks: [...ui.checks] }) }, "Lock my vote");
  const list = h("ul", { class: "answers" }, m.entries.map((e) => {
    const card = h("button", {
      class: `answer ${ui.vote === e.eid ? "sel" : ""}`, "aria-pressed": String(ui.vote === e.eid),
      onclick: () => { ui.vote = e.eid; list.querySelectorAll(".answer").forEach((a) => { const on = a.dataset.eid === e.eid; a.classList.toggle("sel", on); a.setAttribute("aria-pressed", String(on)); }); btn.disabled = false; },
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
    return h("li", { class: p.id === state.me ? "me" : "" }, h("span", { class: "rank" }, pad2(rank)), avatar(p), h("span", {}, p.name),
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
    next ? h("p", { class: "pixel muted", style: "text-align:center" }, `next up: ${next.label}`) : h("p", { class: "pixel muted", style: "text-align:center" }, "final scores incoming"),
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

// ---- render dispatch -----------------------------------------------------------------
function keyFor(s) {
  const r = s.round;
  const base = `${s.phase}:${r?.index ?? "-"}:${s.gameNo}`;
  if (s.phase === "lobby") return base + ":" + JSON.stringify(s.players.map((p) => [p.id, p.connected, p.name])) + s.hostId + (ui.categories?.length || 0);
  if (s.phase === "writing") return base + `:${(s.tasks || []).filter((t) => t.answer).length}:${(s.tasks || []).length}:${s.hostId}`;
  if (s.phase === "voting") return base + `:${s.match?.number}:${!!s.match?.myVote}:${s.hostId}`;
  if (s.phase === "reveal") return base + `:${s.match?.number}:${s.hostId}`;
  return base + ":" + s.hostId;
}

function render() {
  if (!state) return;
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
    tick.total = state.phaseEndsAt ? Math.max(1, state.phaseEndsAt - (Date.now() + clockOffset)) : 1;
    const view = { lobby: renderLobby, intro: renderIntro, writing: renderWriting, voting: renderVoting, reveal: renderReveal, results: renderResults, final: renderFinal }[state.phase];
    $app.replaceChildren(view());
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
const saved = bootCode && loadSession(bootCode);
if (saved?.pid) { session = saved; connect(); } else renderHome();
setInterval(() => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "ping" })); }, 25000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && session && ws?.readyState !== 1 && wantSocket) connect(); });
