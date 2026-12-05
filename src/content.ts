// Content database: categories, prompts, wildcards and settings.
// One global Durable Object with SQLite storage. Edited through the admin dashboard.
import { DurableObject } from "cloudflare:workers";
import { DEFAULT_SETTINGS, SEED_CATEGORIES, SEED_ROASTS, SEED_WILDCARDS, type Settings } from "./seed";
import type { Env } from "./worker";
import { V5_GUILTY_PLEASURES } from "./content-v5";
import { V2_ADDITIONS } from "./content-v2";

export interface Category { id: number; slug: string; name: string; active: number; sort: number; description: string; art: string; color: string }

export const DECK_ARTS = ["discoball", "donut", "lips", "crown", "star", "cherry", "fire", "skull"];
export const DECK_COLORS = ["pink", "violet", "sunset", "red", "cyan", "acid"];
export interface Prompt { id: number; category_id: number | null; kind: "classic" | "roast"; text: string; active: number }
export interface Wildcard { id: number; text: string; active: number }

export interface GameContent {
  classic: Prompt[];
  roast: Prompt[];
  wildcards: Wildcard[];
  settings: Settings;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

function cleanText(v: unknown, max = 300): string {
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function deepMerge<T>(base: T, patch: any): T {
  if (typeof base !== "object" || base === null) return (patch ?? base) as T;
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...base };
  for (const k of Object.keys(base as any)) {
    if (patch && k in patch) {
      const bv = (base as any)[k];
      out[k] = typeof bv === "number" ? (Number.isFinite(Number(patch[k])) ? Number(patch[k]) : bv) : deepMerge(bv, patch[k]);
    }
  }
  return out;
}

export class Content extends DurableObject<Env> {
  sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => this.migrate());
  }

  migrate() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS prompts (id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER, kind TEXT NOT NULL DEFAULT 'classic', text TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS wildcards (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    const seeded = this.sql.exec("SELECT value FROM settings WHERE key = 'seeded'").toArray();
    if (!seeded.length) this.seed();
    this.contentUpdates();
  }

  // Versioned content updates. Each runs once on the live database, also after a fresh seed.
  contentUpdates() {
    const row = this.sql.exec("SELECT value FROM settings WHERE key = 'content_v'").toArray()[0];
    const v = row ? Number(row.value) : 1;
    if (v < 2) {
      this.ctx.storage.transactionSync(() => {
        const idOf = (slug: string) => (this.sql.exec("SELECT id FROM categories WHERE slug = ?", slug).toArray()[0]?.id as number | undefined);
        const ensure = (slug: string, name: string) => {
          const id = idOf(slug);
          if (id) { this.sql.exec("UPDATE categories SET name = ? WHERE id = ?", name, id); return id; }
          const sort = this.sql.exec("SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM categories").one().s as number;
          return this.sql.exec("INSERT INTO categories (slug, name, sort) VALUES (?, ?, ?) RETURNING id", slug, name, sort).one().id as number;
        };
        // Berlin After Dark + Party Animals + Urban Culture -> Berlin Afterparty
        const afterparty = ensure("berlin-after-dark", "Berlin Afterparty");
        for (const slug of ["party-animals", "urban-culture"]) {
          const id = idOf(slug);
          if (!id) continue;
          this.sql.exec("UPDATE prompts SET category_id = ? WHERE category_id = ?", afterparty, id);
          this.sql.exec("DELETE FROM categories WHERE id = ?", id);
        }
        const target: Record<string, number> = {
          "berlin-afterparty": afterparty,
          "messy-friends": ensure("messy-friends", "Dating Fever Dreams"),
          "main-character-energy": ensure("main-character-energy", "Main Character Energy"),
          "guilty-pleasures": ensure("guilty-pleasures", "Guilty Pleasures"),
        };
        for (const [key, prompts] of Object.entries(V2_ADDITIONS)) {
          for (const text of prompts) {
            const dup = this.sql.exec("SELECT id FROM prompts WHERE kind = 'classic' AND lower(text) = lower(?)", text).toArray().length;
            if (!dup) this.sql.exec("INSERT INTO prompts (category_id, kind, text) VALUES (?, 'classic', ?)", target[key], text);
          }
        }
        this.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('content_v', '2')");
      });
    }
    if (v < 3) {
      // 3 prompts per player and voting match by match: new timer defaults, unless they were customised.
      const cur = this.getSettings() as any;
      const t = cur.timers;
      if (t.writingSeconds === 75) t.writingSeconds = 60;
      if (t.roastWritingSeconds === 90) t.roastWritingSeconds = 75;
      if (t.votingSeconds === 40) t.votingSeconds = 20;
      if (t.resultsSeconds === 12) t.resultsSeconds = 10;
      this.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('game', ?)", JSON.stringify(cur));
      this.sql.exec("UPDATE categories SET name = 'Main Character Energy · Intro Game' WHERE slug = 'main-character-energy' AND name = 'Main Character Energy'");
      this.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('content_v', '3')");
    }
    if (v < 4) {
      // Booster packs: every deck gets a short description, an art motif and a colour.
      const cols = (this.sql.exec("PRAGMA table_info(categories)").toArray() as any[]).map((c) => c.name);
      if (!cols.includes("description")) this.sql.exec("ALTER TABLE categories ADD COLUMN description TEXT NOT NULL DEFAULT ''");
      if (!cols.includes("art")) this.sql.exec("ALTER TABLE categories ADD COLUMN art TEXT NOT NULL DEFAULT 'star'");
      if (!cols.includes("color")) this.sql.exec("ALTER TABLE categories ADD COLUMN color TEXT NOT NULL DEFAULT 'pink'");
      const decks: [string, string, string, string][] = [
        ["berlin-after-dark", "Bouncers, darkrooms, 72-hour raves and the Späti at 6 AM. The whole Berlin night, sleep not included.", "discoball", "violet"],
        ["guilty-pleasures", "Pop culture, trash TV and everything you'd never admit to loving. Shameless fandom welcome.", "donut", "sunset"],
        ["messy-friends", "Hookups, situationships and texts you should never send. Spicy and very 18+.", "lips", "red"],
        ["main-character-energy", "The warm-up deck: get to know your crew the messy way. Perfect for the first game of the night.", "crown", "cyan"],
      ];
      for (const [slug, d, art, color] of decks) this.sql.exec("UPDATE categories SET description = ?, art = ?, color = ? WHERE slug = ? AND description = ''", d, art, color, slug);
      this.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('content_v', '4')");
    }
    if (v < 5) {
      const gp = this.sql.exec("SELECT id FROM categories WHERE slug = 'guilty-pleasures'").toArray()[0]?.id as number | undefined;
      if (gp) for (const text of V5_GUILTY_PLEASURES) {
        const dup = this.sql.exec("SELECT id FROM prompts WHERE kind = 'classic' AND lower(text) = lower(?)", text).toArray().length;
        if (!dup) this.sql.exec("INSERT INTO prompts (category_id, kind, text) VALUES (?, 'classic', ?)", gp, text);
      }
      this.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('content_v', '5')");
    }
  }

  seed() {
    SEED_CATEGORIES.forEach((c, i) => {
      const id = this.sql.exec("INSERT INTO categories (slug, name, sort) VALUES (?, ?, ?) RETURNING id", c.slug, c.name, i).one().id as number;
      for (const p of c.classic) this.sql.exec("INSERT INTO prompts (category_id, kind, text) VALUES (?, 'classic', ?)", id, p);
    });
    for (const r of SEED_ROASTS) this.sql.exec("INSERT INTO prompts (category_id, kind, text) VALUES (NULL, 'roast', ?)", r);
    for (const w of SEED_WILDCARDS) this.sql.exec("INSERT INTO wildcards (text) VALUES (?)", w);
    this.sql.exec("INSERT INTO settings (key, value) VALUES ('game', ?), ('seeded', '1')", JSON.stringify(DEFAULT_SETTINGS));
  }

  getSettings(): Settings {
    const row = this.sql.exec("SELECT value FROM settings WHERE key = 'game'").toArray()[0];
    return deepMerge(DEFAULT_SETTINGS, row ? JSON.parse(row.value as string) : {});
  }

  // ---- RPC used by game rooms ------------------------------------------------
  async getGameContent(categoryIds: number[] | null): Promise<GameContent> {
    const cats = (this.sql.exec("SELECT id FROM categories WHERE active = 1").toArray() as any[]).map((r) => r.id as number);
    const chosen = categoryIds?.length ? cats.filter((id) => categoryIds.includes(id)) : cats;
    const useIds = chosen.length ? chosen : cats;
    const classic = (this.sql.exec(
      `SELECT * FROM prompts WHERE kind = 'classic' AND active = 1 AND category_id IN (${useIds.map(() => "?").join(",") || "NULL"})`,
      ...useIds,
    ).toArray() as unknown) as Prompt[];
    const roast = (this.sql.exec("SELECT * FROM prompts WHERE kind = 'roast' AND active = 1").toArray() as unknown) as Prompt[];
    const wildcards = (this.sql.exec("SELECT * FROM wildcards WHERE active = 1").toArray() as unknown) as Wildcard[];
    return { classic, roast, wildcards, settings: this.getSettings() };
  }

  async publicCategories() {
    return this.sql.exec(`SELECT c.id, c.name, c.description, c.art, c.color,
      (SELECT COUNT(*) FROM prompts p WHERE p.category_id = c.id AND p.active = 1) AS prompts
      FROM categories c WHERE c.active = 1 ORDER BY c.sort, c.id`).toArray();
  }

  async publicSettings() {
    return this.getSettings();
  }

  // ---- Admin HTTP API (auth is checked in the worker) ------------------------
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api\/admin\/?/, "").split("/").filter(Boolean);
    const [resource, idStr] = parts;
    const id = idStr ? Number(idStr) : null;
    const body: any = ["POST", "PUT", "PATCH"].includes(req.method) ? await req.json().catch(() => ({})) : {};

    try {
      if (resource === "content" && req.method === "GET") {
        return json({
          categories: this.sql.exec("SELECT * FROM categories ORDER BY sort, id").toArray(),
          arts: DECK_ARTS,
          colors: DECK_COLORS,
          prompts: this.sql.exec("SELECT * FROM prompts ORDER BY kind, category_id, id").toArray(),
          wildcards: this.sql.exec("SELECT * FROM wildcards ORDER BY id").toArray(),
          settings: this.getSettings(),
        });
      }

      if (resource === "settings" && req.method === "PUT") {
        const merged = deepMerge(DEFAULT_SETTINGS, body);
        this.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('game', ?)", JSON.stringify(merged));
        return json(merged);
      }

      if (resource === "settings" && req.method === "DELETE") {
        this.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('game', ?)", JSON.stringify(DEFAULT_SETTINGS));
        return json(DEFAULT_SETTINGS);
      }

      if (resource === "categories") {
        if (req.method === "POST") {
          const name = cleanText(body.name, 60);
          if (!name) return json({ error: "Name is required" }, 400);
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36);
          const sort = (this.sql.exec("SELECT COALESCE(MAX(sort), 0) + 1 AS s FROM categories").one().s as number);
          return json(this.sql.exec("INSERT INTO categories (slug, name, sort) VALUES (?, ?, ?) RETURNING *", slug, name, sort).one());
        }
        if (req.method === "PUT" && id) {
          const cur = this.sql.exec("SELECT * FROM categories WHERE id = ?", id).toArray()[0] as any;
          if (!cur) return json({ error: "Not found" }, 404);
          const name = body.name !== undefined ? cleanText(body.name, 60) || cur.name : cur.name;
          const active = body.active !== undefined ? (body.active ? 1 : 0) : cur.active;
          const sort = body.sort !== undefined ? Number(body.sort) || 0 : cur.sort;
          const description = body.description !== undefined ? cleanText(body.description, 200) : cur.description;
          const art = DECK_ARTS.includes(body.art) ? body.art : cur.art;
          const color = DECK_COLORS.includes(body.color) ? body.color : cur.color;
          return json(this.sql.exec("UPDATE categories SET name = ?, active = ?, sort = ?, description = ?, art = ?, color = ? WHERE id = ? RETURNING *", name, active, sort, description, art, color, id).one());
        }
        if (req.method === "DELETE" && id) {
          this.sql.exec("DELETE FROM prompts WHERE category_id = ?", id);
          this.sql.exec("DELETE FROM categories WHERE id = ?", id);
          return json({ ok: true });
        }
      }

      if (resource === "prompts") {
        if (req.method === "POST") {
          const kind = body.kind === "roast" ? "roast" : "classic";
          const text = cleanText(body.text, 200);
          if (!text) return json({ error: "Text is required" }, 400);
          if (kind === "roast" && !text.includes("{target}")) return json({ error: "Roast prompts need {target} in the text" }, 400);
          const cat = kind === "classic" ? Number(body.category_id) || null : null;
          if (kind === "classic" && !cat) return json({ error: "Pick a category" }, 400);
          return json(this.sql.exec("INSERT INTO prompts (category_id, kind, text) VALUES (?, ?, ?) RETURNING *", cat, kind, text).one());
        }
        if (req.method === "PUT" && id) {
          const cur = this.sql.exec("SELECT * FROM prompts WHERE id = ?", id).toArray()[0] as any;
          if (!cur) return json({ error: "Not found" }, 404);
          const text = body.text !== undefined ? cleanText(body.text, 200) || cur.text : cur.text;
          if (cur.kind === "roast" && !text.includes("{target}")) return json({ error: "Roast prompts need {target} in the text" }, 400);
          const active = body.active !== undefined ? (body.active ? 1 : 0) : cur.active;
          const cat = body.category_id !== undefined && cur.kind === "classic" ? Number(body.category_id) || cur.category_id : cur.category_id;
          return json(this.sql.exec("UPDATE prompts SET text = ?, active = ?, category_id = ? WHERE id = ? RETURNING *", text, active, cat, id).one());
        }
        if (req.method === "DELETE" && id) {
          this.sql.exec("DELETE FROM prompts WHERE id = ?", id);
          return json({ ok: true });
        }
      }

      if (resource === "wildcards") {
        if (req.method === "POST") {
          const text = cleanText(body.text, 200);
          if (!text) return json({ error: "Text is required" }, 400);
          return json(this.sql.exec("INSERT INTO wildcards (text) VALUES (?) RETURNING *", text).one());
        }
        if (req.method === "PUT" && id) {
          const cur = this.sql.exec("SELECT * FROM wildcards WHERE id = ?", id).toArray()[0] as any;
          if (!cur) return json({ error: "Not found" }, 404);
          const text = body.text !== undefined ? cleanText(body.text, 200) || cur.text : cur.text;
          const active = body.active !== undefined ? (body.active ? 1 : 0) : cur.active;
          return json(this.sql.exec("UPDATE wildcards SET text = ?, active = ? WHERE id = ? RETURNING *", text, active, id).one());
        }
        if (req.method === "DELETE" && id) {
          this.sql.exec("DELETE FROM wildcards WHERE id = ?", id);
          return json({ ok: true });
        }
      }
      return json({ error: "Not found" }, 404);
    } catch (e: any) {
      return json({ error: String(e?.message || e) }, 500);
    }
  }
}
