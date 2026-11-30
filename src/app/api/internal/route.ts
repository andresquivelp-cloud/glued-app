import { readMine, writeMine, MINE_FIELDS } from "@/lib/mine";
import { json, fail, personOr401, readJson } from "@/lib/api";
import type { AppUser } from "@/lib/session";

// Internal projects (Nov 30, Andrés): one project per department plus Company-wide. His alone, like Goals: anyone else signed in gets "not found".
// The bot API (/api/v1) has no route to it.
const isAndres = (u: AppUser) => u.pid === "andres" || u.email.toLowerCase() === "andres@getglued.co";
const nope = () => json({ error: "Not found" }, 404);

export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isAndres(u)) return nope();
  return json(await readMine(u, "internal"));
}

// { base: <version you loaded>, data: { tasks, ... } }
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isAndres(u)) return nope();
  const b = await readJson(req); if (!b) return fail("Send JSON");
  if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) return fail("data must be an object");
  const data = Object.fromEntries(MINE_FIELDS.filter((k) => k in (b.data as object)).map((k) => [k, (b.data as Record<string, unknown>)[k]]));
  if (!Array.isArray(data.tasks)) return fail("data.tasks must be a list");
  if (JSON.stringify(data).length > 2_000_000) return fail("Internal projects are too big to save");
  const cur = await readMine(u, "internal"), base = typeof b.base === "number" ? b.base : 0;
  if (cur.v !== base) return json({ error: "Internal projects changed in another window", current: cur }, 409);
  const next = { v: cur.v + 1, data, updated_at: new Date().toISOString() };
  await writeMine(u, next, "internal");
  return json({ ok: true, v: next.v });
}
