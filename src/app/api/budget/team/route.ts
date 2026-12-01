import { readMine, writeMine } from "@/lib/mine";
import { json, fail, personOr401, readJson } from "@/lib/api";
import { isOwner } from "@/lib/session";

// Sales · Budget, Team pay and commissions paid: Andrés's alone. Anyone else gets "not found", as if it did not exist.
// The bot API (/api/v1) has no route to it.
const nope = () => json({ error: "Not found" }, 404);
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return nope();
  return json(await seedTeam(u, await readMine(u, "budget")));
}
// Dec 1: the first Team lines come from the BUDGET_TEAM_SEED setting in Vercel (JSON list), added once.
// Pay never sits in this public repo or in the page bundle.
type Mine = Awaited<ReturnType<typeof readMine>>;
async function seedTeam(u: Parameters<typeof readMine>[0], cur: Mine): Promise<Mine> {
  const raw = process.env.BUDGET_TEAM_SEED; const d = (cur.data ?? {}) as { team?: Record<string, unknown>[]; cp?: object; seeded?: string };
  if (!raw || d.seeded === raw.length + ":" + raw.slice(0, 8)) return cur;
  let add: Record<string, unknown>[] = []; try { const j = JSON.parse(raw); if (Array.isArray(j)) add = j.filter((x) => x && typeof x === "object" && typeof x.id === "string"); } catch { return cur; }
  const team = Array.isArray(d.team) ? d.team.slice() : [];
  for (const x of add) if (!team.some((t) => t && t.id === x.id)) team.push({ sec: "Team", est: 0, by: "", pct: 50, day: null, rep: 1, until: null, paused: 0, st: "ok", who: "andres", paid: {}, skip: {}, over: {}, note: "", ...x });
  const next = { v: cur.v + 1, data: { ...d, team, cp: d.cp ?? {}, seeded: raw.length + ":" + raw.slice(0, 8) }, updated_at: new Date().toISOString() };
  await writeMine(u, next, "budget");
  return next as Mine;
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
  const seeded = (cur.data as { seeded?: string } | undefined)?.seeded;      // keep the seed mark, so a person deleted here is not added back
  const next = { v: cur.v + 1, data: seeded ? { ...data, seeded } : data, updated_at: new Date().toISOString() };
  await writeMine(u, next, "budget");
  return json({ ok: true, v: next.v });
}
