import { readMine, writeMine } from "@/lib/mine";
import { json, fail, personOr401, readJson } from "@/lib/api";
import { isOwner } from "@/lib/session";

// Sales · Budget, Team pay and commissions paid: Andrés's alone. Anyone else gets "not found", as if it did not exist.
// The bot API (/api/v1) has no route to it.
const nope = () => json({ error: "Not found" }, 404);
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return nope();
  return json(await readMine(u, "budget"));
}
// { base: <version you loaded>, data: { team: [...], cp: { ... } } }
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return nope();
  const b = await readJson(req); if (!b) return fail("Send JSON");
  const d = b.data as Record<string, unknown> | undefined;
  if (!d || typeof d !== "object" || !Array.isArray(d.team)) return fail("data.team must be a list");
  const data = { team: d.team.slice(0, 200), cp: d.cp && typeof d.cp === "object" && !Array.isArray(d.cp) ? d.cp : {} };
  if (JSON.stringify(data).length > 500_000) return fail("Too big to save");
  const cur = await readMine(u, "budget"), base = typeof b.base === "number" ? b.base : 0;
  if (cur.v !== base) return json({ error: "Team pay changed in another window", current: cur }, 409);
  const next = { v: cur.v + 1, data, updated_at: new Date().toISOString() };
  await writeMine(u, next, "budget");
  return json({ ok: true, v: next.v });
}
