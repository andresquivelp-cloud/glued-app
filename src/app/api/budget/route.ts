import { readBudget, changeBudget, BudgetError } from "@/lib/budget";
import { json, fail, personOr401, readJson } from "@/lib/api";
import { isOwner } from "@/lib/session";

// Sales · Budget: the shared lines. GET: every line. POST: one change { op, id, month, item, ... }; the server applies Andrés-only rules.
// Team pay and commissions are not here (see /api/budget/team).
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  const b = await readBudget();
  return json({ v: b.v, items: b.items, updated_at: b.updated_at });
}
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  const b = await readJson(req); if (!b || typeof b.op !== "string") return fail("Send { op, ... }");
  try { const r = await changeBudget(b, u.pid ?? u.email, isOwner(u), u.email); return json({ ok: true, v: r.v, items: r.items }); }
  catch (e) { if (e instanceof BudgetError) return fail(e.message, /Only Andrés/.test(e.message) ? 403 : 400); throw e; }
}
