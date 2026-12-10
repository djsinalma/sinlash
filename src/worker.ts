// SINLASH worker: routes API calls to game rooms and the content database, serves the static app.
import type { Content } from "./content";
import type { Room } from "./room";

export { Content } from "./content";
export { Room } from "./room";

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  CONTENT: DurableObjectNamespace<Content>;
  ASSETS: Fetcher;
  ADMIN_TOKEN?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I/O to avoid mix-ups
function makeCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(b, (x) => CODE_ABC[x % CODE_ABC.length]).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Sin Alma Radio files. Static assets answer Range requests with the whole file, but Safari only plays audio
// from servers that send byte ranges (206), so the Worker slices them. CORS lets the other two games use them.
async function radioFile(req: Request, env: Env): Promise<Response> {
  const res = await env.ASSETS.fetch(new Request(new URL(req.url).toString(), { method: "GET" }));
  const headers = new Headers(res.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=2592000, immutable");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...Object.fromEntries(headers), "Access-Control-Allow-Headers": "Range" } });
  if (!res.ok) return new Response(res.body, { status: res.status, headers });
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  const m = (req.headers.get("range") ?? "").match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === "" && m[2] === "")) {
    headers.set("Content-Length", String(size));
    return new Response(req.method === "HEAD" ? null : buf, { status: 200, headers });
  }
  let start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  let end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(req.method === "HEAD" ? null : buf.slice(start, end + 1), { status: 206, headers });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const content = () => env.CONTENT.get(env.CONTENT.idFromName("global"));

    if (path === "/api/rooms" && req.method === "POST") {
      for (let i = 0; i < 8; i++) {
        const code = makeCode();
        const ok = await env.ROOMS.get(env.ROOMS.idFromName(code)).create(code);
        if (ok) return json({ code });
      }
      return json({ error: "Could not create a room, try again." }, 503);
    }

    const roomMatch = path.match(/^\/api\/rooms\/([A-Za-z]{4})(\/ws)?$/);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      if (roomMatch[2]) return stub.fetch(req);
      return json({ code, exists: await stub.exists() });
    }

    if (path === "/api/categories") return json(await content().publicCategories());

    if (path.startsWith("/api/admin/")) {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
      if (!env.ADMIN_TOKEN || !token || !timingSafeEqual(token, env.ADMIN_TOKEN)) return json({ error: "Wrong admin password" }, 401);
      return content().fetch(req);
    }

    if (path.startsWith("/api/")) return json({ error: "Not found" }, 404);
    if (path.startsWith("/audio/radio/")) return radioFile(req, env);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
