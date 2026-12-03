import { gunzipSync } from "node:zlib";
import { readMine, writeMine } from "@/lib/mine";
import { json, fail, personOr401, readJson } from "@/lib/api";
import { isOwner } from "@/lib/session";

// Finances (Dec 3, Andrés): the Glued 2026 P&L sheet, its budget tabs and the P&L, in the app. Andrés's alone:
// anyone else signed in gets "not found", as if the page did not exist. The bot API (/api/v1) has no route to it.
// The first copy comes from the FINANCE_SEED setting in Vercel (the sheet, gzip + base64), read once into his private file.
// Pay and client amounts never sit in this public repo or in the page bundle.
const nope = () => json({ error: "Not found" }, 404);
type Mine = Awaited<ReturnType<typeof readMine>>;

function seed(): Record<string, unknown> | null {
  const raw = process.env.FINANCE_SEED; if (!raw) return null;
  try { const j = JSON.parse(gunzipSync(Buffer.from(raw, "base64")).toString("utf8")); return j && typeof j === "object" && Array.isArray(j.secs) ? j : null; } catch { return null; }
}
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return nope();
  const cur: Mine = await readMine(u, "finance");
  if (cur.data && Array.isArray((cur.data as { secs?: unknown }).secs)) return json(cur);
  const s = seed(); if (!s) return json({ v: cur.v, data: null });
  const next = { v: cur.v + 1, data: { ...s, paid: {}, dues: {}, log: [] }, updated_at: new Date().toISOString() };
  await writeMine(u, next, "finance");
  return json(next);
}
// { base: <version you loaded>, data: { secs: [...], adj, cfo, paid, dues, ... } }
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return nope();
  const b = await readJson(req); if (!b) return fail("Send JSON");
  const d = b.data as Record<string, unknown> | undefined;
  if (!d || typeof d !== "object" || Array.isArray(d) || !Array.isArray(d.secs)) return fail("data.secs must be a list");
  const keep = ["v", "y", "src", "secs", "adj", "cfo", "paid", "dues", "log"];
  const data = Object.fromEntries(keep.filter((k) => k in d).map((k) => [k, d[k]]));
  if (JSON.stringify(data).length > 1_500_000) return fail("Too big to save");
  const cur = await readMine(u, "finance"), base = typeof b.base === "number" ? b.base : 0;
  if (cur.v !== base) return json({ error: "Finances changed in another window", current: cur }, 409);
  const next = { v: cur.v + 1, data, updated_at: new Date().toISOString() };
  await writeMine(u, next, "finance");
  return json({ ok: true, v: next.v });
}
