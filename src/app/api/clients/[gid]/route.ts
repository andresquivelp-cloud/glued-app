import { json, fail, personOr401, readJson } from "@/lib/api";
import { isOwner } from "@/lib/session";
import { MINE_FIELDS } from "@/lib/mine";
import { clientRead, clientWrite, clientSumSave, clientSeed } from "@/lib/clients";

// One client project (Dec 4, Andrés): its tasks, milestones and dependencies, saved in his private storage. Anyone else gets "not found".
const nope = () => json({ error: "Not found" }, 404);

export async function GET(_req: Request, ctx: { params: Promise<{ gid: string }> }) {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return nope();
  const { gid } = await ctx.params, cur = await clientRead(u, gid);
  return cur ? json(cur) : nope();
}

// { base: <version you loaded>, data: { tasks, items, deps, ... }, sum: { n, dn, open, late, next } }
export async function POST(req: Request, ctx: { params: Promise<{ gid: string }> }) {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return nope();
  const { gid } = await ctx.params; if (!(await clientSeed(gid))) return nope();
  const b = await readJson(req); if (!b) return fail("Send JSON");
  if (!b.data || typeof b.data !== "object" || Array.isArray(b.data)) return fail("data must be an object");
  const data = Object.fromEntries(MINE_FIELDS.filter((k) => k in (b.data as object)).map((k) => [k, (b.data as Record<string, unknown>)[k]]));
  if (!Array.isArray(data.tasks)) return fail("data.tasks must be a list");
  if (JSON.stringify(data).length > 4_000_000) return fail("This project is too big to save");
  const r = await clientWrite(u, gid, typeof b.base === "number" ? b.base : 0, data);
  if ("conflict" in r) return json({ error: "This project changed in another window", current: r.conflict }, 409);
  if (b.sum && typeof b.sum === "object" && !Array.isArray(b.sum) && JSON.stringify(b.sum).length < 2000) await clientSumSave(u, gid, b.sum as Record<string, unknown>);
  return json({ ok: true, v: r.v });
}
