import { gunzipSync } from "node:zlib";
import { openSealed } from "./bundle";
import { readMine, writeMine, type Mine } from "./mine";
import type { AppUser } from "./session";

// Client Projects (Dec 4, Andrés): every project in the Asana "All Projects" portfolio, in the app's own project pages.
// His alone for now: anyone else signed in gets "not found". The bot API (/api/v1) has no route to it.
// The first copy of each project is the Asana pull of Dec 4, sealed in /bundle/clients like the screens (the repo is public).
// From the first time a project is opened with storage working, its private file is the source: the seed is never read for it again.
export type Idx = { pulled_at: string; projects: Array<Record<string, unknown> & { gid: string; scope: string; has?: number }>; people: Record<string, unknown> };
type Seed = { M: unknown; msd: unknown; key: string; nm: string; part?: number; data: Record<string, unknown> };
let idx: Idx | null = null;
const seeds = new Map<string, Seed>();
const open = async <T>(file: string): Promise<T> => JSON.parse(gunzipSync(await openSealed(file)).toString("utf8")) as T;

export async function clientIndex(): Promise<Idx> { return (idx ??= await open<Idx>("clients/index.json")); }
export async function clientSeed(gid: string): Promise<Seed | null> {
  if (!/^\d{6,24}$/.test(gid)) return null;
  const p = (await clientIndex()).projects.find((x) => x.gid === gid); if (!p) return null;
  // a project whose tasks were not copied (the finished ones, for now) starts empty: it opens, takes new tasks and saves like the rest
  if (!p.has) return { M: { M1: ["General", "#565d72", "General"] }, msd: {}, key: String(p.key ?? "PRJ"), nm: String(p.nm ?? ""), data: { tasks: [], items: [], deps: [], seq: 1, iseq: 1 } };
  if (!seeds.has(gid)) seeds.set(gid, await open<Seed>(`clients/p/${gid}.json`));
  return seeds.get(gid)!;
}
const ns = (gid: string) => `client-${gid}` as const;

// What the page gets for one project: its saved copy, or the seed when nothing is saved yet. "ro" says the storage could not be reached,
// so the page shows the project but does not try to save.
export async function clientRead(u: AppUser, gid: string) {
  const seed = await clientSeed(gid); if (!seed) return null;
  const cfg = { M: seed.M, msd: seed.msd, key: seed.key, nm: seed.nm, part: seed.part ?? 0 };
  let cur: Mine;
  try { cur = await readMine(u, ns(gid)); } catch { return { v: 0, data: seed.data, cfg, ro: 1 }; }
  if (cur.data && Array.isArray((cur.data as { tasks?: unknown }).tasks)) return { v: cur.v, data: cur.data, cfg, updated_at: cur.updated_at };
  const next: Mine = { v: cur.v + 1, data: seed.data, updated_at: new Date().toISOString() };
  try { await writeMine(u, next, ns(gid)); } catch { return { v: 0, data: seed.data, cfg, ro: 1 }; }
  return { v: next.v, data: next.data, cfg, updated_at: next.updated_at };
}
export async function clientWrite(u: AppUser, gid: string, base: number, data: Record<string, unknown>) {
  const cur = await readMine(u, ns(gid));
  if (cur.v !== base) return { conflict: cur };
  const next: Mine = { v: cur.v + 1, data, updated_at: new Date().toISOString() };
  await writeMine(u, next, ns(gid));
  return { v: next.v };
}
// The list's numbers (open, late, progress, next milestone) for projects changed in the app: a small file, written when a project saves.
export async function clientSums(u: AppUser): Promise<{ sums: Record<string, unknown>; ro?: number }> {
  try { const m = await readMine(u, "clients"); return { sums: ((m.data as { sums?: Record<string, unknown> } | null)?.sums) ?? {} }; } catch { return { sums: {}, ro: 1 }; }
}
export async function clientSumSave(u: AppUser, gid: string, sum: Record<string, unknown>) {
  try {
    const m = await readMine(u, "clients"), sums = { ...(((m.data as { sums?: Record<string, unknown> } | null)?.sums) ?? {}), [gid]: sum };
    await writeMine(u, { v: m.v + 1, data: { sums }, updated_at: new Date().toISOString() }, "clients");
  } catch { /* the list falls back to the seed's numbers */ }
}
