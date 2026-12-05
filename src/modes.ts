// Game modes and round types.
// A round is a set of "matches": one prompt answered by two players (three when the head count needs it).
// Every player answers several prompts per round (default 3). Voting then runs match by match, and the
// authors of a match can't vote on it. Round types decide which prompts are used, whether a secret
// wildcard or a roast target is attached, and which bonus a match win earns. The room engine runs any
// mode unchanged, so a new mode is a new entry in MODES (and, if needed, a new round type).
import type { GameContent } from "./content";
import type { Settings } from "./seed";

export interface Match {
  mid: string;
  prompt: string;
  authors: string[];
  targetId?: string;
}

export interface SetupContext {
  playerIds: string[];
  names: Record<string, string>;
  content: GameContent;
  usedPromptIds: Set<number>;
  usedWildcardIds: Set<number>;
  promptsPerPlayer: number;
}

export interface RoundSetup {
  matches: Match[];
  wildcards: Record<string, string>; // secret instruction per player for this round
}

export interface RoundType {
  id: string;
  label: string;
  rules: string; // player-facing, English
  writingTimer: keyof Settings["timers"];
  winBonus: keyof Settings["scoring"];
  wildcardCheck?: boolean; // voters also judge whether each answer nailed its wildcard
  setup(ctx: SetupContext): RoundSetup;
}

export function rid(len = 8): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => abc[b % abc.length]).join("");
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickUnused<T extends { id: number }>(pool: T[], used: Set<number>): T | undefined {
  let fresh = pool.filter((p) => !used.has(p.id));
  if (!fresh.length) { for (const p of pool) used.delete(p.id); fresh = pool; }
  const choice = shuffle(fresh)[0];
  if (choice) used.add(choice.id);
  return choice;
}

/**
 * Splits players into author groups: every player appears `per` times, groups are pairs, never the
 * same player twice in a group, and the same pair repeats as rarely as possible. When the slot count is
 * odd, one group gets three authors (or, with `noTrio`, one player gets one prompt less).
 */
export function makeGroups(players: string[], per: number, noTrio = false): string[][] {
  let best: string[][] = [];
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 300; attempt++) {
    const slots = shuffle(players.flatMap((p) => Array(per).fill(p)));
    let trio = false;
    if (slots.length % 2 === 1) {
      if (noTrio || players.length < 3) slots.pop();
      else trio = true;
    }
    const groups: string[][] = [];
    const pool = [...slots];
    let ok = true;
    const pairCount = new Map<string, number>();
    const key = (a: string, b: string) => (a < b ? a + "|" + b : b + "|" + a);
    while (pool.length) {
      const size = trio && pool.length === 3 ? 3 : 2;
      const g = [pool.shift()!];
      while (g.length < size) {
        // Prefer a partner not in the group yet and paired with these players the fewest times.
        let bi = -1, bs = Infinity;
        for (let i = 0; i < pool.length; i++) {
          if (g.includes(pool[i])) continue;
          const s = g.reduce((n, x) => n + (pairCount.get(key(x, pool[i])) ?? 0), 0);
          if (s < bs) { bs = s; bi = i; }
        }
        if (bi < 0) { ok = false; break; }
        g.push(pool.splice(bi, 1)[0]);
      }
      if (!ok) break;
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) pairCount.set(key(g[i], g[j]), (pairCount.get(key(g[i], g[j])) ?? 0) + 1);
      groups.push(g);
    }
    if (!ok) continue;
    const score = [...pairCount.values()].reduce((n, c) => n + (c - 1) * (c - 1), 0);
    if (score < bestScore) { best = groups; bestScore = score; if (score === 0) break; }
  }
  return shuffle(best);
}

const FALLBACK_PROMPT = "The worst thing to say at 6 AM on the dancefloor";

function classicMatches(ctx: SetupContext): Match[] {
  return makeGroups(ctx.playerIds, ctx.promptsPerPlayer, ctx.playerIds.length < 5).map((authors) => ({
    mid: rid(),
    prompt: pickUnused(ctx.content.classic, ctx.usedPromptIds)?.text ?? FALLBACK_PROMPT,
    authors,
  }));
}

const classic: RoundType = {
  id: "classic",
  label: "Classic",
  rules: "You get 3 prompts. Each one is a duel: someone else answers the same prompt. Then everyone else votes. You can't vote on your own duels.",
  writingTimer: "writingSeconds",
  winBonus: "roundWinBonus",
  setup(ctx) {
    return { matches: classicMatches(ctx), wildcards: {} };
  },
};

const wildcard: RoundType = {
  id: "wildcard",
  label: "Wildcard",
  rules: "3 prompts again, plus a secret wildcard only you can see. Follow it in every answer. Voters tick who nailed their wildcard for bonus points.",
  writingTimer: "writingSeconds",
  winBonus: "roundWinBonus",
  wildcardCheck: true,
  setup(ctx) {
    const wildcards: Record<string, string> = {};
    for (const id of ctx.playerIds) wildcards[id] = pickUnused(ctx.content.wildcards, ctx.usedWildcardIds)?.text ?? "Be unnecessarily dramatic.";
    return { matches: classicMatches(ctx), wildcards };
  },
};

const roast: RoundType = {
  id: "roast",
  label: "Roast Battle",
  rules: "3 roast duels. Each one names a player to roast. Roast them with love: vibes, habits and party moves. Nothing about looks, identity, health or background.",
  writingTimer: "roastWritingSeconds",
  winBonus: "roastWinBonus",
  setup(ctx) {
    const groups = makeGroups(ctx.playerIds, ctx.promptsPerPlayer, ctx.playerIds.length < 5);
    const targeted = new Map<string, number>(ctx.playerIds.map((p) => [p, 0]));
    const matches: Match[] = [];
    for (const authors of groups) {
      // Target: someone who isn't writing this roast, preferring whoever has been roasted the least.
      const options = shuffle(ctx.playerIds.filter((p) => !authors.includes(p)));
      if (!options.length) continue;
      options.sort((a, b) => targeted.get(a)! - targeted.get(b)!);
      const target = options[0];
      targeted.set(target, targeted.get(target)! + 1);
      const template = pickUnused(ctx.content.roast, ctx.usedPromptIds)?.text ?? "The warning label {target} should come with";
      matches.push({ mid: rid(), prompt: template.replaceAll("{target}", ctx.names[target] ?? "them"), authors, targetId: target });
    }
    return { matches, wildcards: {} };
  },
};

export const ROUND_TYPES: Record<string, RoundType> = { classic, wildcard, roast };

export interface RoundDef { type: string; title: string }
export interface Mode { id: string; name: string; rounds: RoundDef[] }

export const MODES: Record<string, Mode> = {
  standard: {
    id: "standard",
    name: "SINLASH",
    rounds: [
      { type: "classic", title: "Round 01 · Classic" },
      { type: "classic", title: "Round 02 · Classic" },
      { type: "wildcard", title: "Round 03 · Wildcard" },
      { type: "roast", title: "Round 04 · Roast Battle" },
    ],
  },
};
