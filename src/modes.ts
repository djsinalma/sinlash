// Game modes and round types.
// A mode is an ordered list of round types. Round types own their setup (who gets which prompt)
// and declare which scoring bonus applies. The room engine runs any mode without changes,
// so a new mode is just a new entry in MODES (and, if needed, a new round type).
import type { GameContent } from "./content";
import type { Settings } from "./seed";

export interface Task {
  prompt: string;
  wildcard?: string;
  targetId?: string;
}

export interface SetupContext {
  playerIds: string[];
  names: Record<string, string>;
  content: GameContent;
  usedPromptIds: Set<number>;
  usedWildcardIds: Set<number>;
}

export interface RoundSetup {
  headline: string; // shown to everyone during writing
  tasks: Record<string, Task>;
}

export interface RoundType {
  id: string;
  label: string;
  rules: string; // player-facing, English
  writingTimer: keyof Settings["timers"];
  winBonus: keyof Settings["scoring"];
  wildcardCheck?: boolean; // voters also judge whether each answer nailed its wildcard
  revealWildcardsInVoting?: boolean;
  setup(ctx: SetupContext): RoundSetup;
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
  const fresh = pool.filter((p) => !used.has(p.id));
  const choice = shuffle(fresh.length ? fresh : pool)[0];
  if (choice) used.add(choice.id);
  return choice;
}

const FALLBACK_PROMPT = "The worst thing to say at 6 AM on the dancefloor";

const classic: RoundType = {
  id: "classic",
  label: "Classic",
  rules: "Everyone gets the same prompt. Write the funniest answer. Votes are anonymous and you can't vote for yourself.",
  writingTimer: "writingSeconds",
  winBonus: "roundWinBonus",
  setup(ctx) {
    const prompt = pickUnused(ctx.content.classic, ctx.usedPromptIds)?.text ?? FALLBACK_PROMPT;
    const tasks: Record<string, Task> = {};
    for (const id of ctx.playerIds) tasks[id] = { prompt };
    return { headline: prompt, tasks };
  },
};

const wildcard: RoundType = {
  id: "wildcard",
  label: "Wildcard",
  rules: "Same prompt for everyone, plus a secret wildcard only you can see. Answer the prompt AND follow your wildcard. Nail it for bonus points.",
  writingTimer: "writingSeconds",
  winBonus: "roundWinBonus",
  wildcardCheck: true,
  revealWildcardsInVoting: true,
  setup(ctx) {
    const prompt = pickUnused(ctx.content.classic, ctx.usedPromptIds)?.text ?? FALLBACK_PROMPT;
    const tasks: Record<string, Task> = {};
    for (const id of ctx.playerIds) {
      const w = pickUnused(ctx.content.wildcards, ctx.usedWildcardIds)?.text ?? "Be unnecessarily dramatic.";
      tasks[id] = { prompt, wildcard: w };
    }
    return { headline: prompt, tasks };
  },
};

const roast: RoundType = {
  id: "roast",
  label: "Roast Battle",
  rules: "You get a secret target. Roast them with love: their vibe, habits and party moves. Nothing about looks, identity, health or background.",
  writingTimer: "roastWritingSeconds",
  winBonus: "roastWinBonus",
  setup(ctx) {
    const template = pickUnused(ctx.content.roast, ctx.usedPromptIds)?.text ?? "The warning label {target} should come with";
    // Shuffled cycle: everyone roasts exactly one person and is roasted exactly once. No self-roasts.
    const order = shuffle(ctx.playerIds);
    const tasks: Record<string, Task> = {};
    order.forEach((id, i) => {
      const target = order[(i + 1) % order.length];
      tasks[id] = { prompt: template.replaceAll("{target}", ctx.names[target] ?? "them"), targetId: target };
    });
    return { headline: template.replaceAll("{target}", "your target"), tasks };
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
