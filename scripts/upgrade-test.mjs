// Checks that a room survives a new release: start a game, bump BUILD (wrangler dev reloads),
// reconnect with the same player tokens, and expect everyone back in the lobby with avatars.
// Usage: node scripts/upgrade-test.mjs   (needs wrangler dev on :8787; edits and restores src/build.ts)
import fs from "node:fs";
const BASE = "http://127.0.0.1:8787";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const buildFile = new URL("../src/build.ts", import.meta.url);
const original = fs.readFileSync(buildFile, "utf8");

function connect(code, join) {
  return new Promise((res) => {
    const p = { state: null, errors: [], closed: null, ws: new WebSocket(`${BASE.replace("http", "ws")}/api/rooms/${code}/ws`) };
    p.ws.onopen = () => p.ws.send(JSON.stringify({ t: "join", ...join }));
    p.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "welcome") { p.pid = m.pid; p.token = m.token; p.build = m.build; res(p); } if (m.t === "state") p.state = m; if (m.t === "error") p.errors.push(m.code); };
    p.ws.onclose = (e) => (p.closed = e.code);
  });
}

const { code } = await fetch(`${BASE}/api/rooms`, { method: "POST" }).then((r) => r.json());
const players = [];
for (const name of ["Kim", "Lou", "Max"]) players.push(await connect(code, { name }));
await sleep(300);
players[0].ws.send(JSON.stringify({ t: "start" }));
await sleep(800);
console.log("before upgrade:", players[0].state.phase, "build", players[0].build);

try {
  fs.writeFileSync(buildFile, original.replace(/BUILD = "([^"]+)"/, 'BUILD = "$1-test"'));
  await sleep(9000); // wrangler dev reloads, old sockets drop
  const back = [];
  for (const p of players) back.push(await connect(code, { pid: p.pid, token: p.token }));
  await sleep(400);
  const s = back[0].state;
  const ok = s.phase === "lobby" && s.players.length === 3 && s.players.every((p) => p.avatar) && back.every((b, i) => b.pid === players[i].pid) && back[0].build.endsWith("-test");
  console.log("after upgrade:", s.phase, s.players.map((p) => `${p.name}:${p.avatar}`).join(", "), "build", back[0].build);
  console.log(ok ? "UPGRADE OK" : "UPGRADE FAILED");
  back.forEach((b) => b.ws.close());
  process.exitCode = ok ? 0 : 1;
} finally {
  fs.writeFileSync(buildFile, original);
}
