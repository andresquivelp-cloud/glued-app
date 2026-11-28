import { readMine, writeMine, MINE_FIELDS } from "@/lib/mine";
import { json, fail, personOr401, readJson } from "@/lib/api";

// My Tasks: the signed-in person's own tasks, and nobody else's. There is no way to name another person here.
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  return json(await readMine(u));
}

// { base: <version you loaded>, data: { tasks, items, ... } }
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  const b = await readJson(req); if (!b) return fail("Send JSON");
  if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) return fail("data must be an object");
  const data = Object.fromEntries(MINE_FIELDS.filter((k) => k in (b.data as object)).map((k) => [k, (b.data as Record<string, unknown>)[k]]));
  if (!Array.isArray(data.tasks)) return fail("data.tasks must be a list");
  if (JSON.stringify(data).length > 2_000_000) return fail("Your tasks are too big to save");
  const cur = await readMine(u), base = typeof b.base === "number" ? b.base : 0;
  if (cur.v !== base) return json({ error: "Your tasks changed in another window", current: cur }, 409);
  const next = { v: cur.v + 1, data, updated_at: new Date().toISOString() };
  await writeMine(u, next);
  return json({ ok: true, v: next.v });
}
