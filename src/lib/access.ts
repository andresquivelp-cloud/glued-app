import { get, put } from "@vercel/blob";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { type AppUser, isOwner } from "@/lib/session";

// Who sees which Sales tab (Dec 1, Andrés). Andrés sees everything and is the only one who can change it.
// Everyone signed in can read it, so their own menu hides what they can't open; the Budget API checks it too.
export const SALES_TABS = ["overview", "acquisition", "capacity", "pipeline", "plan", "budget"] as const;
export type AccessDoc = { v: number; sales: Record<string, string[]>; updated_at: string | null };
const KEY = "glide/access.json";
const LOCAL = path.join(process.cwd(), ".data", "access.json");
const blobOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const ALL = [...SALES_TABS];
export const defaultAccess = (): AccessDoc => ({ v: 0, sales: { david: ALL.slice(), dan: ALL.filter((t) => t !== "budget") }, updated_at: null });

export async function readAccess(): Promise<AccessDoc> {
  try {
    if (!blobOn()) return { ...defaultAccess(), ...JSON.parse(await readFile(LOCAL, "utf8")) };
    const r = await get(KEY, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return defaultAccess();
    return { ...defaultAccess(), ...JSON.parse(await new Response(r.stream).text()) };
  } catch {
    return defaultAccess();
  }
}
export async function writeAccess(sales: Record<string, unknown>): Promise<AccessDoc> {
  const cur = await readAccess(), next: AccessDoc = { v: cur.v + 1, sales: {}, updated_at: new Date().toISOString() };
  for (const [pid, tabs] of Object.entries(sales).slice(0, 20)) {
    if (!/^[a-z]{2,20}$/.test(pid) || pid === "andres" || !Array.isArray(tabs)) continue;
    next.sales[pid] = ALL.filter((t) => tabs.includes(t));
  }
  const body = JSON.stringify(next);
  if (!blobOn()) { await mkdir(path.dirname(LOCAL), { recursive: true }); await writeFile(LOCAL, body); }
  else await put(KEY, body, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json", cacheControlMaxAge: 60 });
  return next;
}
export async function canSee(u: AppUser, tab: string): Promise<boolean> {
  if (isOwner(u)) return true;
  const d = await readAccess();
  return !!u.pid && (d.sales[u.pid] ?? []).includes(tab);
}
