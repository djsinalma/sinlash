// Plays full 4-round sinlash games against a running server (wrangler dev) and checks the rules.
// Usage: node scripts/simulate.mjs [baseUrl] [adminToken] [playerCounts, e.g. 3,4,5]
const BASE = process.argv[2] || "http://127.0.0.1:8787";
const ADMIN = process.argv[3] || "dev-admin";
const COUNTS = (process.argv[4] || "3,4,5").split(",").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let restore = null;
const assert = async (c, m) => { if (!c) { console.error("FAIL:", m); if (restore) await restore(); process.exit(1); } else console.log("ok  ", m); };

const admin = (method, path, body) => fetch(`${BASE}/api/admin/${path}`, { method, headers: { authorization: `Bearer ${ADMIN}`, "content-type": "application/json" }, body: body && JSON.stringify(body) }).then((r) => r.json());
const original = (await admin("GET", "content")).settings;
assert(original.scoring && original.game.promptsPerPlayer === 3, "admin API works, 3 prompts per player configured");
assert((await fetch(`${BASE}/api/admin/content`, { headers: { authorization: "Bearer nope" } })).status === 401, "admin API rejects wrong token");
restore = () => admin("PUT", "settings", original);
await admin("PUT", "settings", { ...original, timers: { ...original.timers, introSeconds: 1, writingSeconds: 3, roastWritingSeconds: 3, votingSeconds: 3, revealSeconds: 1, resultsSeconds: 1 } });

async function game(N) {
  console.log(`\n===== ${N} players =====`);
  const { code } = await fetch(`${BASE}/api/rooms`, { method: "POST" }).then((r) => r.json());
  const names = ["Kim", "Lou", "Max", "Rae", "Ida", "Jo", "Ana"].slice(0, N);
  const players = names.map((name) => {
    const p = { name, state: null, errors: [], ws: new WebSocket(`${BASE.replace("http", "ws")}/api/rooms/${code}/ws`) };
    p.ready = new Promise((res) => {
      p.ws.onopen = () => p.ws.send(JSON.stringify({ t: "join", name }));
      p.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "welcome") { p.pid = m.pid; res(); } if (m.t === "state") p.state = m; if (m.t === "error") p.errors.push(m.code); };
    });
    p.send = (m) => p.ws.send(JSON.stringify(m));
    return p;
  });
  await Promise.all(players.map((p) => p.ready));
  // Presentation Mode: a screen watches the room without becoming a player and never sees secrets.
  const tv = { states: [], ws: new WebSocket(`${BASE.replace("http", "ws")}/api/rooms/${code}/ws`) };
  tv.ws.onopen = () => tv.ws.send(JSON.stringify({ t: "present" }));
  tv.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "state") tv.states.push(m); };
  await sleep(300);
  const host = players[0];
  assert(tv.states.at(-1)?.screen && tv.states.at(-1).players.length === N && host.state.screens === 1, "Presentation Mode screen joins as spectator, not as a player");
  host.send({ t: "start" });
  const wait = async (pred, what) => { for (let i = 0; i < 400; i++) { if (pred(host.state)) return; await sleep(25); } throw new Error("timeout " + what + " now " + host.state?.phase); };
  const byPid = Object.fromEntries(players.map((p) => [p.pid, p]));
  const earned = Object.fromEntries(players.map((p) => [p.pid, 0]));

  tv.check = () => assert(tv.states.every((st) => !st.wildcard && !(st.tasks || []).length && !st.match?.amAuthor && !st.decree?.mine), "Presentation Mode never gets a player's secret wildcard or prompts");
  for (let r = 0; r < 4; r++) {
    await wait((s) => s.phase === "writing" && s.round?.index === r, "writing");
    await sleep(80);
    const type = host.state.round.type;
    const counts = players.map((p) => p.state.tasks.length);
    const total = counts.reduce((a, b) => a + b, 0);
    assert(counts.every((c) => c === 3 || (c === 2 && N < 5)) && counts.filter((c) => c === 2).length <= 1, `R${r + 1} ${type}: every player gets 3 prompts (${counts.join(",")})`);
    // Each prompt (mid) is shared by 2-3 authors, never the same player twice.
    const authorsOf = {};
    players.forEach((p) => p.state.tasks.forEach((t) => (authorsOf[t.mid] ??= []).push(p.pid)));
    assert(Object.values(authorsOf).every((a) => a.length >= 2 && a.length <= 3 && new Set(a).size === a.length), `R${r + 1}: every prompt is a duel between different players (${Object.keys(authorsOf).length} duels)`);
    if (type === "roast") assert(players.every((p) => p.state.tasks.every((t) => t.target && t.target !== p.name)), `R${r + 1}: nobody roasts themselves`);
    if (type === "wildcard") assert(players.every((p) => p.state.wildcard) && !JSON.stringify(host.state).includes(players[1].state.wildcard) || players[0].state.wildcard === players[1].state.wildcard, `R${r + 1}: secret wildcards, not visible to others`);
    const bad = players[1];
    bad.send({ t: "submit", mid: players[0].state.tasks.find((t) => !authorsOf[t.mid].includes(bad.pid))?.mid ?? "nope", text: "sneaky" });
    await sleep(100);
    assert(bad.errors.includes("bad_prompt"), `R${r + 1}: can't answer someone else's prompt`);
    // Round 2: the last player skips their last prompt, so the writing timer has to end the phase.
    for (const p of players) {
      const tasks = p.state.tasks;
      const skipLast = r === 1 && p === players[N - 1];
      for (let i = 0; i < tasks.length - (skipLast ? 1 : 0); i++) p.send({ t: "submit", mid: tasks[i].mid, text: `${p.name}#${r + 1}.${i + 1}` });
    }

    let duels = 0;
    while (true) {
      await wait((s) => (s.phase === "voting" || s.phase === "results") && (s.phase === "results" || s.match), "voting/results");
      if (host.state.phase === "results") break;
      const number = host.state.match.number;
      duels++;
      const authors = players.filter((p) => p.state.match.amAuthor);
      const voters = players.filter((p) => !p.state.match.amAuthor);
      assert(authors.length >= 2 && voters.length >= 1, `R${r + 1} duel ${number}: ${authors.map((a) => a.name).join(" vs ")}, ${voters.length} voter(s)`);
      // An author tries to vote on their own duel: rejected.
      const a0 = authors[0];
      a0.send({ t: "vote", eid: a0.state.match.entries.find((e) => !e.mine).eid });
      await sleep(60);
      assert(a0.errors.includes("own_vote"), `R${r + 1} duel ${number}: author can't vote on own duel`);
      a0.errors.length = 0;
      // Every voter votes for the first entry and ticks it as wildcard nailed.
      const pick = voters[0].state.match.entries[0];
      for (const v of voters) v.send({ t: "vote", eid: pick.eid, checks: [pick.eid] });
      await wait((s) => s.phase === "reveal" && s.match.number === number, "reveal");
      const res = host.state.match.results;
      const sc = host.state.scoring;
      const win = res.find((x) => x.eid === pick.eid);
      const bonus = type === "roast" ? sc.roastWinBonus : sc.roundWinBonus;
      const expectWin = voters.length * sc.pointsPerVote + bonus + (type === "wildcard" ? sc.wildcardBonus : 0);
      assert(win.votes === voters.length && win.points.total === expectWin && res.filter((x) => x !== win).every((x) => x.points.total === 0), `R${r + 1} duel ${number}: ${win.author} +${expectWin}, others +0`);
      for (const x of res) earned[x.authorId] += x.points.total;
      await wait((s) => s.phase !== "reveal" || s.match.number !== number, "next");
    }
    const expectedDuels = Object.values(authorsOf).filter((a) => !(r === 1 && a.includes(players[N - 1].pid) && players[N - 1].state.tasks.at(-1)?.mid === Object.keys(authorsOf).find((k) => authorsOf[k] === a) && a.length === 2)).length;
    assert(duels === expectedDuels, `R${r + 1}: ${duels} duels voted (unanswered duel skipped in round 2)`);
    await wait((s) => s.phase === "results" || s.phase === "decree" || s.phase === "final", "results");
    const rs = host.state;
    const gains = rs.players.map((p) => p.gained);
    const low = Math.min(...gains);
    await assert(JSON.stringify([...(rs.round.losers || [])].sort()) === JSON.stringify(rs.players.filter((p) => p.gained === low).map((p) => p.name).sort()), `R${r + 1}: shot for lowest scorer(s): ${(rs.round.losers || []).join(", ")}`);
    if (r < 3) {
      await wait((s) => s.phase === "decree", "decree");
      const ruler = host.state.ruler;
      const top = Math.max(...host.state.players.map((p) => p.score));
      await assert(ruler && host.state.players.find((p) => p.id === ruler.id).score === top, `R${r + 1}: ${ruler.crown} ${ruler.name} leads and makes the rule`);
      const other = players.find((p) => p.pid !== ruler.id);
      other.send({ t: "decree", text: "nope" });
      await sleep(120);
      await assert(host.state.phase === "decree", "only the King/Queen can set the rule");
      byPid[ruler.id].send({ t: "decree", text: `Rule ${r + 1}: drink with your left hand` });
      await wait((s) => s.round?.index === r + 1, "next round");
      await assert(host.state.round.rule?.text === `Rule ${r + 1}: drink with your left hand` && host.state.round.rule.by === ruler.name, `R${r + 2}: house rule shown to everyone`);
    }
  }
  await wait((s) => s.phase === "final", "final");
  const ok = host.state.players.every((p) => p.score === earned[p.id]);
  assert(ok, `final scores match server reveals: ${host.state.players.map((p) => `${p.name} ${p.score}`).join(", ")}`);
  await assert(tv.states.at(-1).phase === "final" && tv.states.some((st) => st.phase === "reveal" && st.match?.results), "Presentation Mode followed the whole game to the final");
  tv.check();
  players.forEach((p) => p.ws.close());
  tv.ws.close();
}

try { for (const n of COUNTS) await game(n); }
finally { await admin("PUT", "settings", original); }
console.log("\nALL GOOD");
process.exit(0);
