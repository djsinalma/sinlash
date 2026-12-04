// Game room: one Durable Object per room code.
// It is the single source of truth for a game: players, phases, timers, submissions, votes and scores.
// Phases advance automatically on timers (DO alarms) or as soon as everyone is done.
import { DurableObject } from "cloudflare:workers";
import type { GameContent } from "./content";
import { MODES, ROUND_TYPES, shuffle, type Task } from "./modes";
import type { Settings } from "./seed";
import type { Env } from "./worker";

type Phase = "lobby" | "intro" | "writing" | "voting" | "results" | "final";

interface Player {
  id: string;
  name: string;
  token: string;
  score: number;
  connected: boolean;
  joinedAt: number;
  color: number;
}

interface Entry {
  eid: string;
  authorId: string;
  text: string;
  targetId?: string;
  wildcard?: string;
}

interface ResultRow extends Entry {
  votes: number;
  checks: number;
  fulfilled: boolean;
  winner: boolean;
  points: { votes: number; win: number; wildcard: number; total: number };
}

interface RoundState {
  index: number;
  type: string;
  title: string;
  headline: string;
  participants: string[];
  tasks: Record<string, Task>;
  submissions: Record<string, string>;
  entries: Entry[];
  votes: Record<string, string>;
  checks: Record<string, string[]>;
  results?: ResultRow[];
}

interface RoomState {
  code: string;
  createdAt: number;
  lastActivity: number;
  phase: Phase;
  phaseEndsAt: number | null;
  hostId: string | null;
  players: Record<string, Player>;
  modeId: string;
  roundIndex: number;
  round: RoundState | null;
  settings: Settings | null;
  content: GameContent | null;
  usedPromptIds: number[];
  usedWildcardIds: number[];
  categoryIds: number[];
  gameNo: number;
}

const IDLE_TTL_MS = 3 * 60 * 60 * 1000; // rooms vanish 3 hours after the last activity
const PLAYER_COLORS = 8;

function rid(len = 10): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

function clean(v: unknown, max: number): string {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export class Room extends DurableObject<Env> {
  state: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>("state")) ?? null;
    });
  }

  async save() {
    if (!this.state) return;
    await this.ctx.storage.put("state", this.state);
    await this.schedule();
  }

  async schedule() {
    if (!this.state) return;
    const idleAt = this.state.lastActivity + IDLE_TTL_MS;
    const at = this.state.phaseEndsAt ? Math.min(this.state.phaseEndsAt, idleAt) : idleAt;
    await this.ctx.storage.setAlarm(at);
  }

  // ---- RPC from the worker ---------------------------------------------------
  async create(code: string): Promise<boolean> {
    if (this.state && Date.now() - this.state.lastActivity < IDLE_TTL_MS) return false;
    const now = Date.now();
    this.state = {
      code, createdAt: now, lastActivity: now, phase: "lobby", phaseEndsAt: null, hostId: null, players: {},
      modeId: "standard", roundIndex: -1, round: null, settings: null, content: null,
      usedPromptIds: [], usedWildcardIds: [], categoryIds: [], gameNo: 0,
    };
    await this.save();
    return true;
  }

  async exists(): Promise<boolean> {
    return !!this.state && Date.now() - this.state.lastActivity < IDLE_TTL_MS;
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected websocket", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid: null });
    if (!(await this.exists())) {
      server.send(JSON.stringify({ t: "error", code: "no_room", message: "This room doesn't exist (anymore)." }));
      server.close(4404, "no room");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- WebSocket handlers (hibernation API) ---------------------------------
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.state) return;
    let msg: any;
    try { msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); } catch { return; }
    const att = (ws.deserializeAttachment() ?? {}) as { pid: string | null };
    const s = this.state;
    s.lastActivity = Date.now();

    if (msg.t === "ping") { ws.send(JSON.stringify({ t: "pong", serverNow: Date.now() })); return; }

    if (msg.t === "join") return this.onJoin(ws, msg);

    const pid = att.pid;
    if (!pid || !s.players[pid]) { this.sendError(ws, "not_joined", "Join the room first."); return; }
    const isHost = s.hostId === pid;

    switch (msg.t) {
      case "start":
        if (!isHost) return this.sendError(ws, "not_host", "Only the host can start.");
        return this.startGame(ws, Array.isArray(msg.categoryIds) ? msg.categoryIds.map(Number).filter(Boolean) : []);
      case "submit":
        return this.onSubmit(ws, pid, msg.text);
      case "vote":
        return this.onVote(ws, pid, msg.eid, msg.checks);
      case "skip":
        if (!isHost || s.phase === "lobby" || s.phase === "final") return;
        await this.advance();
        return;
      case "again":
        if (!isHost || s.phase !== "final") return;
        s.phase = "lobby"; s.phaseEndsAt = null; s.round = null; s.roundIndex = -1;
        await this.save(); this.broadcast();
        return;
      case "kick": {
        if (!isHost || msg.pid === pid || !s.players[msg.pid]) return;
        for (const other of this.ctx.getWebSockets()) {
          const a = other.deserializeAttachment() as { pid: string | null };
          if (a?.pid === msg.pid) { other.send(JSON.stringify({ t: "kicked" })); other.close(4000, "kicked"); }
        }
        delete s.players[msg.pid];
        await this.save(); this.broadcast();
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket) { await this.onDisconnect(ws); }
  async webSocketError(ws: WebSocket) { await this.onDisconnect(ws); }

  async onDisconnect(ws: WebSocket) {
    const s = this.state;
    if (!s) return;
    const att = ws.deserializeAttachment() as { pid: string | null } | null;
    const pid = att?.pid;
    if (!pid || !s.players[pid]) return;
    const stillOpen = this.ctx.getWebSockets().some((o) => o !== ws && o.readyState === WebSocket.OPEN && (o.deserializeAttachment() as any)?.pid === pid);
    if (stillOpen) return;
    s.players[pid].connected = false;
    if (s.phase === "lobby" && !s.gameNo) {
      // Nobody has played yet: just drop the player.
      delete s.players[pid];
    }
    if (s.hostId === pid) s.hostId = this.connectedIds()[0] ?? s.hostId;
    await this.save();
    this.broadcast();
    await this.checkAllDone();
  }

  async alarm() {
    const s = this.state;
    if (!s) return;
    const now = Date.now();
    if (now - s.lastActivity >= IDLE_TTL_MS) {
      for (const ws of this.ctx.getWebSockets()) ws.close(4410, "expired");
      await this.ctx.storage.deleteAll();
      this.state = null;
      return;
    }
    if (s.phaseEndsAt && now >= s.phaseEndsAt - 250) await this.advance();
    else await this.schedule();
  }

  // ---- Actions ---------------------------------------------------------------
  async onJoin(ws: WebSocket, msg: any) {
    const s = this.state!;
    let player = msg.pid && s.players[msg.pid];
    if (player && player.token === msg.token) {
      player.connected = true;
    } else {
      const max = s.settings?.game.maxPlayers ?? (await this.contentStub().publicSettings()).game.maxPlayers;
      if (Object.keys(s.players).length >= max) return this.sendError(ws, "full", "This room is full.");
      let name = clean(msg.name, 16) || "Player";
      const taken = new Set(Object.values(s.players).map((p) => p.name.toLowerCase()));
      let n = 2;
      const base = name;
      while (taken.has(name.toLowerCase())) name = `${base.slice(0, 14)}${n++}`;
      const used = new Set(Object.values(s.players).map((p) => p.color));
      let color = 0;
      while (used.has(color) && color < PLAYER_COLORS - 1) color++;
      player = { id: rid(), name, token: rid(24), score: 0, connected: true, joinedAt: Date.now(), color };
      s.players[player.id] = player;
    }
    if (!s.hostId || !s.players[s.hostId] || !s.players[s.hostId].connected) s.hostId = player.id;
    ws.serializeAttachment({ pid: player.id });
    ws.send(JSON.stringify({ t: "welcome", pid: player.id, token: player.token, code: s.code }));
    await this.save();
    this.broadcast();
  }

  async startGame(ws: WebSocket, categoryIds: number[]) {
    const s = this.state!;
    if (s.phase !== "lobby" && s.phase !== "final") return;
    const content = await this.contentStub().getGameContent(categoryIds);
    const connected = this.connectedIds();
    if (connected.length < content.settings.game.minPlayers) {
      return this.sendError(ws, "too_few", `You need at least ${content.settings.game.minPlayers} players.`);
    }
    // Drop players who left before this game started.
    for (const p of Object.values(s.players)) {
      if (!p.connected) delete s.players[p.id];
      else p.score = 0;
    }
    s.content = content;
    s.settings = content.settings;
    s.categoryIds = categoryIds;
    s.usedPromptIds = [];
    s.usedWildcardIds = [];
    s.roundIndex = -1;
    s.gameNo += 1;
    await this.nextRound();
  }

  async onSubmit(ws: WebSocket, pid: string, text: unknown) {
    const s = this.state!;
    const r = s.round;
    if (s.phase !== "writing" || !r || !r.participants.includes(pid)) return;
    const value = clean(text, s.settings!.game.maxAnswerLength);
    if (!value) return this.sendError(ws, "empty", "Write something first.");
    r.submissions[pid] = value;
    await this.save();
    this.broadcast();
    await this.checkAllDone();
  }

  async onVote(ws: WebSocket, pid: string, eid: unknown, checks: unknown) {
    const s = this.state!;
    const r = s.round;
    if (s.phase !== "voting" || !r) return;
    if (r.votes[pid]) return this.sendError(ws, "voted", "You already voted.");
    const entry = r.entries.find((e) => e.eid === eid);
    if (!entry) return this.sendError(ws, "bad_vote", "That answer doesn't exist.");
    if (entry.authorId === pid) return this.sendError(ws, "own_vote", "Nice try. You can't vote for yourself.");
    r.votes[pid] = entry.eid;
    if (ROUND_TYPES[r.type].wildcardCheck && Array.isArray(checks)) {
      const valid = new Set(r.entries.filter((e) => e.authorId !== pid).map((e) => e.eid));
      r.checks[pid] = [...new Set(checks.map(String))].filter((c) => valid.has(c));
    }
    await this.save();
    this.broadcast();
    await this.checkAllDone();
  }

  // ---- Engine ----------------------------------------------------------------
  connectedIds(): string[] {
    const s = this.state!;
    return Object.values(s.players).filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt).map((p) => p.id);
  }

  async checkAllDone() {
    const s = this.state!;
    const r = s.round;
    if (!r) return;
    const online = new Set(this.connectedIds());
    if (s.phase === "writing") {
      const waiting = r.participants.filter((id) => online.has(id) && !r.submissions[id]);
      if (waiting.length === 0) await this.advance();
    } else if (s.phase === "voting") {
      const waiting = [...online].filter((id) => !r.votes[id] && r.entries.some((e) => e.authorId !== id));
      if (waiting.length === 0) await this.advance();
    }
  }

  setPhase(phase: Phase, seconds: number | null) {
    const s = this.state!;
    s.phase = phase;
    s.phaseEndsAt = seconds ? Date.now() + seconds * 1000 : null;
  }

  async nextRound() {
    const s = this.state!;
    const mode = MODES[s.modeId];
    s.roundIndex += 1;
    if (s.roundIndex >= mode.rounds.length) {
      s.round = null;
      this.setPhase("final", null);
      await this.save();
      this.broadcast();
      return;
    }
    const def = mode.rounds[s.roundIndex];
    const rt = ROUND_TYPES[def.type];
    const participants = this.connectedIds();
    const names = Object.fromEntries(Object.values(s.players).map((p) => [p.id, p.name]));
    const usedPromptIds = new Set(s.usedPromptIds);
    const usedWildcardIds = new Set(s.usedWildcardIds);
    const setup = rt.setup({ playerIds: participants, names, content: s.content!, usedPromptIds, usedWildcardIds });
    s.usedPromptIds = [...usedPromptIds];
    s.usedWildcardIds = [...usedWildcardIds];
    s.round = {
      index: s.roundIndex, type: def.type, title: def.title, headline: setup.headline, participants,
      tasks: setup.tasks, submissions: {}, entries: [], votes: {}, checks: {},
    };
    this.setPhase("intro", s.settings!.timers.introSeconds);
    await this.save();
    this.broadcast();
  }

  async advance() {
    const s = this.state!;
    const r = s.round;
    const t = s.settings?.timers;
    switch (s.phase) {
      case "intro":
        this.setPhase("writing", t![ROUND_TYPES[r!.type].writingTimer]);
        break;
      case "writing": {
        const rt = ROUND_TYPES[r!.type];
        r!.entries = shuffle(
          Object.entries(r!.submissions).map(([authorId, text]) => ({
            eid: rid(8), authorId, text,
            targetId: r!.tasks[authorId]?.targetId,
            wildcard: rt.revealWildcardsInVoting ? r!.tasks[authorId]?.wildcard : undefined,
          })),
        );
        if (r!.entries.length < 2) {
          this.score();
          this.setPhase("results", t!.resultsSeconds);
        } else {
          this.setPhase("voting", t!.votingSeconds);
        }
        break;
      }
      case "voting":
        this.score();
        this.setPhase("results", t!.resultsSeconds);
        break;
      case "results":
        await this.nextRound();
        return;
      default:
        return;
    }
    await this.save();
    this.broadcast();
  }

  // Server-side scoring. All values come from the configurable settings.
  score() {
    const s = this.state!;
    const r = s.round!;
    const rt = ROUND_TYPES[r.type];
    const sc = s.settings!.scoring;
    const voteCount: Record<string, number> = {};
    for (const eid of Object.values(r.votes)) voteCount[eid] = (voteCount[eid] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(voteCount));
    const voters = Object.keys(r.votes);
    r.results = r.entries.map((e) => {
      const votes = voteCount[e.eid] ?? 0;
      const winner = max > 0 && votes === max;
      let checks = 0;
      let fulfilled = false;
      if (rt.wildcardCheck) {
        checks = Object.values(r.checks).filter((list) => list.includes(e.eid)).length;
        const judges = voters.filter((v) => v !== e.authorId).length;
        fulfilled = judges > 0 && checks >= Math.max(1, Math.ceil(judges / 2));
      }
      const points = {
        votes: votes * sc.pointsPerVote,
        win: winner ? sc[rt.winBonus] : 0,
        wildcard: fulfilled ? sc.wildcardBonus : 0,
        total: 0,
      };
      points.total = points.votes + points.win + points.wildcard;
      const p = s.players[e.authorId];
      if (p) p.score += points.total;
      return { ...e, votes, checks, fulfilled, winner, points };
    }).sort((a, b) => b.points.total - a.points.total || b.votes - a.votes);
  }

  // ---- Views -----------------------------------------------------------------
  contentStub() {
    return this.env.CONTENT.get(this.env.CONTENT.idFromName("global"));
  }

  sendError(ws: WebSocket, code: string, message: string) {
    ws.send(JSON.stringify({ t: "error", code, message }));
  }

  broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as { pid: string | null } | null;
      if (!att?.pid) continue;
      try { ws.send(JSON.stringify(this.view(att.pid))); } catch { /* socket closing */ }
    }
  }

  view(pid: string) {
    const s = this.state!;
    const r = s.round;
    const mode = MODES[s.modeId];
    const name = (id?: string) => (id ? s.players[id]?.name ?? "someone" : undefined);
    const rt = r ? ROUND_TYPES[r.type] : null;

    const players = Object.values(s.players)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id, name: p.name, score: p.score, connected: p.connected, color: p.color,
        playing: !!r?.participants.includes(p.id),
        done: s.phase === "writing" ? !!r?.submissions[p.id] : s.phase === "voting" ? !!r?.votes[p.id] : false,
      }));

    const out: any = {
      t: "state",
      serverNow: Date.now(),
      code: s.code,
      me: pid,
      hostId: s.hostId,
      phase: s.phase,
      phaseEndsAt: s.phaseEndsAt,
      gameNo: s.gameNo,
      players,
      totalRounds: mode.rounds.length,
      rounds: mode.rounds.map((d) => ({ title: d.title, label: ROUND_TYPES[d.type].label })),
      maxAnswerLength: s.settings?.game.maxAnswerLength ?? 140,
      scoring: s.settings?.scoring ?? null,
    };

    if (r && rt) {
      out.round = { index: r.index, type: r.type, title: r.title, label: rt.label, rules: rt.rules, headline: r.headline, wildcardCheck: !!rt.wildcardCheck };
      const task = r.tasks[pid];
      if (task) out.task = { prompt: task.prompt, wildcard: task.wildcard, target: name(task.targetId) };
      out.mySubmission = r.submissions[pid] ?? null;
      if (s.phase === "voting") {
        out.entries = r.entries.map((e) => ({
          eid: e.eid, text: e.text, mine: e.authorId === pid, target: name(e.targetId), wildcard: e.wildcard,
        }));
        out.myVote = r.votes[pid] ?? null;
      }
      if (s.phase === "results" && r.results) {
        out.results = r.results.map((e) => ({
          eid: e.eid, text: e.text, author: name(e.authorId), authorId: e.authorId, target: name(e.targetId), wildcard: e.wildcard,
          votes: e.votes, checks: e.checks, fulfilled: e.fulfilled, winner: e.winner, points: e.points,
        }));
      }
    }
    return out;
  }
}
