// Simulates a full 4-round sinlash game against a running server (wrangler dev).
// Usage: node scripts/simulate.mjs [baseUrl] [adminToken]
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const ADMIN = process.argv[3] || "dev-admin";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } else console.log("ok  ", m); };

const admin = (method, path, body) => fetch(`${BASE}/api/admin/${path}`, { method, headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" }, body: body && JSON.stringify(body) }).then((r) => r.json());
const original = (await admin("GET", "content")).settings;
assert(original.scoring, "admin API works with token");
const bad = await fetch(`${BASE}/api/admin/content`, { headers: { authorization: "Bearer nope" } });
assert(bad.status === 401, "admin API rejects wrong token");
await admin("PUT", "settings", { ...original, timers: { introSeconds: 1, writingSeconds: 4, roastWritingSeconds: 4, votingSeconds: 4, resultsSeconds: 1 } });

const { code } = await fetch(`${BASE}/api/rooms`, { method: "POST" }).then((r) => r.json());
assert(/^[A-Z]{4}$/.test(code), `room created ${code}`);

function player(name) {
  const p = { name, state: null, errors: [], ws: new WebSocket(`${BASE.replace("http", "ws")}/api/rooms/${code}/ws`) };
  p.ready = new Promise((res) => {
    p.ws.onopen = () => p.ws.send(JSON.stringify({ t: "join", name }));
    p.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === "welcome") { p.pid = m.pid; res(); }
      if (m.t === "state") p.state = m;
      if (m.t === "error") p.errors.push(m.code);
    };
  });
  p.send = (m) => p.ws.send(JSON.stringify(m));
  return p;
}
const players = ["Kim", "Lou", "Max", "Rae"].map(player);
await Promise.all(players.map((p) => p.ready));
await sleep(300);
const [host] = players;
assert(host.state.hostId === host.pid, "first player is host");
players[1].send({ t: "start" });
await sleep(200);
assert(players[1].errors.includes("not_host"), "non-host cannot start");
host.send({ t: "start" });
const waitPhase = async (phase, round) => {
  for (let i = 0; i < 200; i++) { if (host.state?.phase === phase && (round == null || host.state.round?.index === round)) return; await sleep(50); }
  throw new Error(`timeout waiting for ${phase} r${round} (now ${host.state?.phase} r${host.state?.round?.index})`);
};

let expected = Object.fromEntries(players.map((p) => [p.pid, 0]));
for (let r = 0; r < 4; r++) {
  await waitPhase("intro", r);
  console.log(`--- ${host.state.round.title}`);
  await waitPhase("writing", r);
  const type = host.state.round.type;
  if (type === "wildcard") {
    const wilds = players.map((p) => p.state.task.wildcard);
    assert(wilds.every(Boolean), "every player has a secret wildcard");
    assert(!JSON.stringify(players[0].state).includes(wilds[1]) || wilds[0] === wilds[1], "a player can't see another player's wildcard");
  }
  if (type === "roast") {
    const targets = players.map((p) => p.state.task.target);
    assert(players.every((p) => p.state.task.target !== p.name), "nobody roasts themselves");
    assert(new Set(targets).size === players.length, "every player is targeted exactly once");
  }
  // In round 2, Rae doesn't answer: the writing timer must move on by itself.
  const writers = r === 1 ? players.slice(0, 3) : players;
  writers.forEach((p, i) => p.send({ t: "submit", text: `${p.name} answer r${r + 1}` }));
  await waitPhase("voting", r);
  assert(host.state.entries.length === writers.length, `voting shows ${writers.length} anonymous answers`);
  assert(!JSON.stringify(host.state.entries).includes(players[1].pid), "entries carry no author ids");
  // Everyone votes for Kim's answer except Kim, who votes for Lou. Kim also tries to vote for herself.
  const entryOf = (p, name) => p.state.entries.find((e) => e.text.startsWith(name));
  const kimOwn = entryOf(host, "Kim");
  assert(kimOwn.mine, "own answer is flagged as mine");
  host.send({ t: "vote", eid: kimOwn.eid });
  await sleep(150);
  assert(host.errors.includes("own_vote"), "self-vote is rejected server-side");
  host.send({ t: "vote", eid: entryOf(host, "Lou").eid, checks: [entryOf(host, "Lou").eid] });
  for (const p of players.slice(1)) {
    const kim = entryOf(p, "Kim");
    p.send({ t: "vote", eid: kim.eid, checks: type === "wildcard" ? [kim.eid] : [] });
  }
  await waitPhase("results", r);
  const sc = host.state.scoring;
  const res = host.state.results;
  const kim = res.find((x) => x.author === "Kim"), lou = res.find((x) => x.author === "Lou");
  const win = type === "roast" ? sc.roastWinBonus : sc.roundWinBonus;
  let kimPts = 3 * sc.pointsPerVote + win + (type === "wildcard" ? sc.wildcardBonus : 0);
  let louPts = 1 * sc.pointsPerVote;
  assert(kim.points.total === kimPts, `Kim scores ${kimPts} (votes + win${type === "wildcard" ? " + wildcard" : ""})`);
  assert(lou.points.total === louPts && !lou.fulfilled, `Lou scores ${louPts}, wildcard not confirmed by majority`);
  expected[players[0].pid] += kimPts; expected[players[1].pid] += louPts;
}
await waitPhase("final");
const scores = Object.fromEntries(host.state.players.map((p) => [p.id, p.score]));
assert(Object.keys(expected).every((k) => scores[k] === expected[k]), `final leaderboard matches: ${host.state.players.map((p) => `${p.name} ${p.score}`).join(", ")}`);

// Reconnect: a new socket with the same pid/token takes over the same player.
host.send({ t: "again" });
await waitPhase("lobby");
assert(host.state.players.length === 4, "rematch lobby keeps everyone");
await admin("PUT", "settings", original);
players.forEach((p) => p.ws.close());
console.log("ALL GOOD");
process.exit(0);
