// Game room: one Durable Object per room code.
// It is the single source of truth for a game: players, phases, timers, answers, votes and scores.
// Phases advance automatically on timers (DO alarms) or as soon as everyone is done.
//
// Round flow: intro -> writing (each player answers ~3 prompts) -> for every match: voting -> reveal
// -> results (leaderboard). A match is one prompt answered by 2 (sometimes 3) players; only players who
// did NOT write an answer for that prompt may vote on it.
import { DurableObject } from "cloudflare:workers";
import type { GameContent } from "./content";
import { MODES, ROUND_TYPES, rid, shuffle, type Match } from "./modes";
import type { Settings } from "./seed";
import type { Env } from "./worker";
import { AVATARS, AVATAR_IDS } from "./avatars";

const CROWN: Record<string, Crown> = Object.fromEntries(AVATARS.map((a) => [a.id, a.crown as Crown]));
import { BUILD } from "./build";

type Phase = "lobby" | "intro" | "writing" | "voting" | "reveal" | "results" | "decree" | "final";
type Crown = "king" | "queen";

interface Player {
  id: string;
  name: string;
  token: string;
  score: number;
  connected: boolean;
  joinedAt: number;
  color: number;
  avatar: string;
}

interface Entry {
  eid: string;
  authorId: string;
  text: string;
  wildcard?: string;
}

interface ResultRow extends Entry {
  votes: number;
  checks: number;
  fulfilled: boolean;
  winner: boolean;
  points: { votes: number; win: number; wildcard: number; total: number };
}

interface MatchState extends Match {
  answers: Record<string, string>; // authorId -> text
  entries: Entry[];
  votes: Record<string, string>; // voterId -> eid
  checks: Record<string, string[]>;
  results?: ResultRow[];
  skipped?: boolean;
}

interface RoundState {
  index: number;
  type: string;
  title: string;
  participants: string[];
  wildcards: Record<string, string>;
  matches: MatchState[];
  current: number; // index into votable matches during voting/reveal
  order: number[]; // indexes of matches that get voted on, in play order
  gained: Record<string, number>;
  rule?: { text: string; by: string; crown: Crown } | null; // house rule set by the King/Queen for this round
  losers?: string[]; // lowest scorers of the round: they drink a shot
}

interface RoomState {
  build?: string;
  code: string;
  createdAt: number;
  lastActivity: number;
  phase: Phase;
  phaseEndsAt: number | null;
  hostId: string | null;
  players: Record<string, Player>;
  parked?: Record<string, Player>; // left the lobby before the first game; kept so a reload gets the same seat back
  modeId: string;
  roundIndex: number;
  round: RoundState | null;
  settings: Settings | null;
  content: GameContent | null;
  usedPromptIds: number[];
  usedWildcardIds: number[];
  categoryIds: number[];
  gameNo: number;
  ruler?: { id: string; crown: Crown } | null; // current leader after a finished round
  decree?: { text: string | null } | null;
}

const IDLE_TTL_MS = 3 * 60 * 60 * 1000; // rooms vanish 3 hours after the last activity
const PLAYER_COLORS = 8;

function clean(v: unknown, max: number): string {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export class Room extends DurableObject<Env> {
  state: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>("state")) ?? null;
      const s = this.state;
      if (s && s.build !== BUILD) {
        // Room from an older version: keep the code and the players, drop any game in progress.
        s.build = BUILD;
        s.phase = "lobby"; s.phaseEndsAt = null; s.round = null; s.roundIndex = -1; s.settings = null; s.content = null;
        const ids = AVATARS.map((a) => a.id);
        for (const p of Object.values(s.players ?? {})) { if (!p.avatar || !AVATAR_IDS.has(p.avatar)) p.avatar = shuffle(ids)[0]; p.score = 0; }
        s.categoryIds = s.categoryIds ?? [];
        await ctx.storage.put("state", s);
      }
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
      build: BUILD, code, createdAt: now, lastActivity: now, phase: "lobby", phaseEndsAt: null, hostId: null, players: {},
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
    // A crash here would reset the whole room and drop every player, so errors are caught and logged.
    try { await this.handleMessage(ws, raw); }
    catch (e: any) { console.error("room message failed", this.state?.code, e?.stack || e); try { this.sendError(ws, "server", "Something glitched. Try again."); } catch {} }
  }

  async handleMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.state) return;
    let msg: any;
    try { msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); } catch { return; }
    const att = (ws.deserializeAttachment() ?? {}) as { pid: string | null };
    const s = this.state;

    if (msg.t === "ping") { ws.send(JSON.stringify({ t: "pong", serverNow: Date.now() })); return; }
    s.lastActivity = Date.now();
    if (msg.t === "join") return this.onJoin(ws, msg);
    if (msg.t === "present") return this.onPresent(ws);

    const pid = att.pid;
    if (!pid || !s.players[pid]) { this.sendError(ws, "not_joined", "Join the room first."); return; }
    const isHost = s.hostId === pid;

    switch (msg.t) {
      case "react":
        return this.onReact(pid, msg.e);
      case "start":
        if (!isHost) return this.sendError(ws, "not_host", "Only the host can start.");
        return this.startGame(ws, Array.isArray(msg.categoryIds) ? msg.categoryIds.map(Number).filter(Boolean) : []);
      case "avatar":
        if (!AVATAR_IDS.has(msg.id)) return;
        s.players[pid].avatar = msg.id;
        await this.save(); this.broadcast();
        return;
      case "decks":
        if (!isHost || (s.phase !== "lobby" && s.phase !== "final")) return;
        s.categoryIds = Array.isArray(msg.ids) ? [...new Set(msg.ids.map(Number).filter(Boolean))].slice(0, 50) as number[] : [];
        await this.save(); this.broadcast();
        return;
      case "submit":
        return this.onSubmit(ws, pid, String(msg.mid ?? ""), msg.text);
      case "vote":
        return this.onVote(ws, pid, msg.eid, msg.checks);
      case "decree": {
        if (s.phase !== "decree" || s.ruler?.id !== pid) return;
        const text = clean(msg.text, 100);
        if (!text) return this.sendError(ws, "empty", "Write a rule first.");
        s.decree = { text };
        await this.nextRound();
        return;
      }
      case "skip":
        if (!isHost || s.phase === "lobby" || s.phase === "final") return;
        await this.advance();
        return;
      case "again":
        if (!isHost || s.phase !== "final") return;
        s.phase = "lobby"; s.phaseEndsAt = null; s.round = null; s.roundIndex = -1; s.ruler = null; s.decree = null;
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
        await this.checkAllDone();
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket) { try { if ((ws.deserializeAttachment() as any)?.screen) { this.broadcast(ws); return; } await this.onDisconnect(ws); } catch (e: any) { console.error("close failed", e?.stack || e); } }
  async webSocketError(ws: WebSocket) { try { await this.onDisconnect(ws); } catch (e: any) { console.error("error handler failed", e?.stack || e); } }

  async onDisconnect(ws: WebSocket) {
    const s = this.state;
    if (!s) return;
    const att = ws.deserializeAttachment() as { pid: string | null } | null;
    const pid = att?.pid;
    if (!pid || !s.players[pid]) return;
    const stillOpen = this.ctx.getWebSockets().some((o) => o !== ws && o.readyState === WebSocket.OPEN && (o.deserializeAttachment() as any)?.pid === pid);
    if (stillOpen) return;
    s.players[pid].connected = false;
    if (s.phase === "lobby" && !s.gameNo) { (s.parked ??= {})[pid] = s.players[pid]; delete s.players[pid]; } // nobody has played yet: just drop them
    if (s.hostId === pid) s.hostId = this.connectedIds()[0] ?? s.hostId;
    await this.save();
    this.broadcast();
    await this.checkAllDone();
  }

  async alarm() {
    try { await this.onAlarm(); }
    catch (e: any) {
      console.error("room alarm failed", this.state?.code, e?.stack || e);
      // Don't get stuck: retry the step in a few seconds.
      if (this.state?.phaseEndsAt) { this.state.phaseEndsAt = Date.now() + 3000; await this.save(); }
    }
  }

  async onAlarm() {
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
    // Back in the lobby after a reload, a wrong tap or an app switch: same name, avatar and seat as before.
    const back = msg.pid ? s.parked?.[msg.pid] : undefined;
    if (back) delete s.parked![msg.pid];
    const clash = (o: Player) => (["avatar", "color", "seat"] as const).some((k) => (back as any)?.[k] !== undefined && (o as any)[k] === (back as any)[k]);
    if (!player && back && back.token === msg.token && s.phase === "lobby" && !Object.values(s.players).some(clash)) player = s.players[back.id] = back;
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
      const takenAv = new Set(Object.values(s.players).map((p) => p.avatar));
      const freeAv = AVATARS.map((a) => a.id).filter((a) => !takenAv.has(a));
      const avatar = shuffle(freeAv.length ? freeAv : AVATARS.map((a) => a.id))[0];
      player = { id: rid(10), name, token: rid(24), score: 0, connected: true, joinedAt: Date.now(), color, avatar };
      s.players[player.id] = player;
    }
    if (!s.hostId || !s.players[s.hostId] || !s.players[s.hostId].connected) s.hostId = player.id;
    ws.serializeAttachment({ pid: player.id });
    ws.send(JSON.stringify({ t: "welcome", pid: player.id, token: player.token, code: s.code, build: BUILD }));
    await this.save();
    this.broadcast();
  }

  // Live reactions: a phone throws an emoji onto the big screen. Not game state: nothing is saved,
  // only Presentation Mode screens get it. One per player every 400 ms.
  private reactAt = new Map<string, number>();
  onReact(pid: string, e: unknown) {
    const i = Number(e);
    if (!Number.isInteger(i) || i < 0 || i > 5) return;
    const now = Date.now();
    if (now - (this.reactAt.get(pid) ?? 0) < 400) return;
    this.reactAt.set(pid, now);
    const out = JSON.stringify({ t: "react", pid, e: i });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN || !(ws.deserializeAttachment() as any)?.screen) continue;
      try { ws.send(out); } catch { /* closing */ }
    }
  }

  // Presentation Mode: a big screen (TV, beamer) that watches the room without playing.
  async onPresent(ws: WebSocket) {
    const s = this.state!;
    ws.serializeAttachment({ pid: null, screen: true });
    ws.send(JSON.stringify({ t: "welcome", screen: true, code: s.code, build: BUILD }));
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
    s.ruler = null;
    s.decree = null;
    s.gameNo += 1;
    await this.nextRound();
  }

  async onSubmit(ws: WebSocket, pid: string, mid: string, text: unknown) {
    const s = this.state!;
    const r = s.round;
    if (s.phase !== "writing" || !r) return;
    const m = r.matches.find((x) => x.mid === mid);
    if (!m || !m.authors.includes(pid)) return this.sendError(ws, "bad_prompt", "That prompt isn't yours.");
    const value = clean(text, s.settings!.game.maxAnswerLength);
    if (!value) return this.sendError(ws, "empty", "Write something first.");
    m.answers[pid] = value;
    await this.save();
    this.broadcast();
    await this.checkAllDone();
  }

  async onVote(ws: WebSocket, pid: string, eid: unknown, checks: unknown) {
    const s = this.state!;
    const r = s.round;
    const m = r && s.phase === "voting" ? r.matches[r.order[r.current]] : null;
    if (!m) return;
    if (m.authors.includes(pid)) return this.sendError(ws, "own_vote", "You wrote an answer for this one, so you can't vote on it.");
    if (m.votes[pid]) return this.sendError(ws, "voted", "You already voted.");
    const entry = m.entries.find((e) => e.eid === eid);
    if (!entry) return this.sendError(ws, "bad_vote", "That answer doesn't exist.");
    m.votes[pid] = entry.eid;
    if (ROUND_TYPES[r!.type].wildcardCheck && Array.isArray(checks)) {
      const valid = new Set(m.entries.map((e) => e.eid));
      m.checks[pid] = [...new Set(checks.map(String))].filter((c) => valid.has(c));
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

  myMatches(pid: string): MatchState[] {
    return this.state!.round?.matches.filter((m) => m.authors.includes(pid)) ?? [];
  }

  eligibleVoters(m: MatchState): string[] {
    return this.connectedIds().filter((id) => !m.authors.includes(id));
  }

  async checkAllDone() {
    const s = this.state!;
    const r = s.round;
    if (!r) return;
    if (s.phase === "decree" && s.ruler && !s.players[s.ruler.id]?.connected) { await this.advance(); return; }
    if (s.phase === "writing") {
      const online = new Set(this.connectedIds());
      const waiting = r.matches.some((m) => m.authors.some((a) => online.has(a) && !m.answers[a]));
      if (!waiting) await this.advance();
    } else if (s.phase === "voting") {
      const m = r.matches[r.order[r.current]];
      if (m && this.eligibleVoters(m).every((id) => m.votes[id])) await this.advance();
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
    const setup = rt.setup({
      playerIds: participants, names, content: s.content!, usedPromptIds, usedWildcardIds,
      promptsPerPlayer: Math.max(1, s.settings!.game.promptsPerPlayer || 3),
    });
    s.usedPromptIds = [...usedPromptIds];
    s.usedWildcardIds = [...usedWildcardIds];
    s.round = {
      index: s.roundIndex, type: def.type, title: def.title, participants, wildcards: setup.wildcards,
      matches: setup.matches.map((m) => ({ ...m, answers: {}, entries: [], votes: {}, checks: {} })),
      current: 0, order: [], gained: {},
      rule: s.ruler && s.decree?.text ? { text: s.decree.text, by: s.ruler.id, crown: s.ruler.crown } : null,
    };
    s.decree = null;
    this.setPhase("intro", s.settings!.timers.introSeconds + (s.round.rule ? 4 : 0));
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
        // Build anonymous entries. A match needs 2+ answers and at least one possible voter.
        r!.order = [];
        r!.matches.forEach((m, i) => {
          m.entries = shuffle(Object.entries(m.answers).map(([authorId, text]) => ({
            eid: rid(), authorId, text, wildcard: r!.wildcards[authorId],
          })));
          if (m.entries.length >= 2 && this.eligibleVoters(m).length > 0) r!.order.push(i);
          else m.skipped = true;
        });
        r!.current = 0;
        if (r!.order.length) this.setPhase("voting", t!.votingSeconds);
        else this.enterResults();
        break;
      }
      case "voting":
        this.scoreMatch(r!.matches[r!.order[r!.current]]);
        this.setPhase("reveal", t!.revealSeconds);
        break;
      case "reveal":
        if (r!.current + 1 < r!.order.length) {
          r!.current += 1;
          this.setPhase("voting", t!.votingSeconds);
        } else {
          this.enterResults();
        }
        break;
      case "results": {
        // Between rounds the leader becomes King/Queen and sets a house rule for the next round.
        const more = s.roundIndex + 1 < MODES[s.modeId].rounds.length;
        if (more && s.ruler && s.players[s.ruler.id]?.connected) {
          s.decree = { text: null };
          this.setPhase("decree", t!.decreeSeconds ?? 40);
          break;
        }
        await this.nextRound();
        return;
      }
      case "decree":
        await this.nextRound();
        return;
      default:
        return;
    }
    await this.save();
    this.broadcast();
  }

  enterResults() {
    const s = this.state!;
    const r = s.round!;
    // Shot for the lowest scorer(s) of this round.
    const ids = r.participants.filter((id) => s.players[id]);
    const low = Math.min(...ids.map((id) => r.gained[id] ?? 0));
    r.losers = ids.length > 1 ? ids.filter((id) => (r.gained[id] ?? 0) === low) : [];
    // King/Queen: overall leader; ties go to whoever gained more this round, then to who joined first.
    const lead = Object.values(s.players).filter((p) => p.connected)
      .sort((a, b) => b.score - a.score || (r.gained[b.id] ?? 0) - (r.gained[a.id] ?? 0) || a.joinedAt - b.joinedAt)[0];
    s.ruler = lead && lead.score > 0 ? { id: lead.id, crown: CROWN[lead.avatar] ?? "queen" } : s.ruler ?? null;
    this.setPhase("results", s.settings!.timers.resultsSeconds);
  }

  // Server-side scoring for one match. All values come from the configurable settings.
  scoreMatch(m: MatchState) {
    const s = this.state!;
    const r = s.round!;
    const rt = ROUND_TYPES[r.type];
    const sc = s.settings!.scoring;
    const voteCount: Record<string, number> = {};
    for (const eid of Object.values(m.votes)) voteCount[eid] = (voteCount[eid] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(voteCount));
    const judges = Object.keys(m.votes).length;
    m.results = m.entries.map((e) => {
      const votes = voteCount[e.eid] ?? 0;
      const winner = max > 0 && votes === max;
      let checks = 0;
      let fulfilled = false;
      if (rt.wildcardCheck && e.wildcard) {
        checks = Object.values(m.checks).filter((list) => list.includes(e.eid)).length;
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
      r.gained[e.authorId] = (r.gained[e.authorId] ?? 0) + points.total;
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

  broadcast(closing?: WebSocket) {
    const sockets = this.ctx.getWebSockets().filter((w) => w !== closing);
    const screens = sockets.filter((w) => w.readyState === WebSocket.OPEN && (w.deserializeAttachment() as any)?.screen).length;
    let screenView: string | null = null;
    for (const ws of sockets) {
      const att = ws.deserializeAttachment() as { pid: string | null; screen?: boolean } | null;
      if (!att?.pid && !att?.screen) continue;
      try {
        if (att.screen) ws.send(screenView ??= JSON.stringify({ ...this.view(null), screen: true, screens }));
        else ws.send(JSON.stringify({ ...this.view(att.pid!), screens }));
      } catch { /* socket closing */ }
    }
  }

  // pid null = the Presentation Mode screen: sees what everyone sees, never anyone's secrets.
  view(pid: string | null) {
    const s = this.state!;
    const r = s.round;
    const mode = MODES[s.modeId];
    const name = (id?: string) => (id ? s.players[id]?.name ?? "someone" : undefined);
    const rt = r ? ROUND_TYPES[r.type] : null;
    const cur = r && (s.phase === "voting" || s.phase === "reveal") ? r.matches[r.order[r.current]] : null;

    const done = (id: string) => {
      if (!r) return false;
      if (s.phase === "writing") return this.myMatches(id).every((m) => m.answers[id]);
      if (s.phase === "voting" && cur) return !!cur.votes[id];
      return false;
    };

    const players = Object.values(s.players)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id, name: p.name, score: p.score, connected: p.connected, color: p.color, avatar: p.avatar,
        playing: !!r?.participants.includes(p.id),
        author: !!cur?.authors.includes(p.id),
        done: done(p.id),
        gained: r?.gained[p.id] ?? 0,
      }));

    const out: any = {
      t: "state",
      build: BUILD,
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
      promptsPerPlayer: s.settings?.game.promptsPerPlayer ?? 3,
      scoring: s.settings?.scoring ?? null,
      categoryIds: s.categoryIds,
      ruler: s.ruler && s.players[s.ruler.id] ? { id: s.ruler.id, name: s.players[s.ruler.id].name, crown: s.ruler.crown } : null,
    };
    if (s.phase === "decree") out.decree = { mine: !!pid && s.ruler?.id === pid };

    if (r && rt) {
      out.round = {
        index: r.index, type: r.type, title: r.title, label: rt.label, rules: rt.rules, wildcardCheck: !!rt.wildcardCheck,
        rule: r.rule ? { text: r.rule.text, by: name(r.rule.by), crown: r.rule.crown } : null,
        losers: (r.losers ?? []).map((id) => name(id)),
      };
      out.wildcard = pid ? r.wildcards[pid] ?? null : null;
      out.tasks = !pid ? [] : this.myMatches(pid).map((m) => ({ mid: m.mid, prompt: m.prompt, target: name(m.targetId), answer: m.answers[pid] ?? null }));
      if (cur) {
        const amAuthor = !!pid && cur.authors.includes(pid);
        out.match = {
          number: r.current + 1,
          total: r.order.length,
          prompt: cur.prompt,
          target: name(cur.targetId),
          amAuthor,
          myVote: pid ? cur.votes[pid] ?? null : null,
        };
        if (s.phase === "voting") {
          out.match.entries = cur.entries.map((e) => ({ eid: e.eid, text: e.text, wildcard: e.wildcard, mine: e.authorId === pid }));
        } else if (cur.results) {
          out.match.results = cur.results.map((e) => ({
            eid: e.eid, text: e.text, author: name(e.authorId), authorId: e.authorId, wildcard: e.wildcard,
            votes: e.votes, checks: e.checks, fulfilled: e.fulfilled, winner: e.winner, points: e.points,
          }));
          out.match.voters = Object.keys(cur.votes).length;
        }
      }
    }
    return out;
  }
}
