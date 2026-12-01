import { get, put } from "@vercel/blob";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

// Bugs (Nov 30, Andrés): one shared list for everyone signed in. Each save sends only the bugs that changed, so two people
// reporting at once never erase each other. The server hands out the BUG numbers. Screenshots are separate private files.
const KEY = "glide/bugs.json";
const LOCAL = path.join(process.cwd(), ".data", "bugs.json");
const SHOTS = path.join(process.cwd(), ".data", "bugshots");
const blobOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const notFound = (e: unknown) => /NotFound|ENOENT|not found/i.test(String((e as { name?: string })?.name ?? "") + String(e));

export type Bug = { id: string; k: string; n: string; page: string; p: string; st: string; who: string[]; at: string; d: string; img: string[];
  batch?: number; sent?: string; fixed?: string; by?: string };
export type BugDoc = { v: number; seq: number; batch: number; list: Bug[]; updated_at: string | null; updated_by?: string };
export const emptyBugs = (): BugDoc => ({ v: 0, seq: 1, batch: 0, list: [], updated_at: null });

export async function readBugs(): Promise<BugDoc> {
  try {
    if (!blobOn()) return { ...emptyBugs(), ...JSON.parse(await readFile(LOCAL, "utf8")) };
    const r = await get(KEY, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return emptyBugs();
    return { ...emptyBugs(), ...JSON.parse(await new Response(r.stream).text()) };
  } catch (e) {
    if (notFound(e)) return emptyBugs();
    throw e;
  }
}
async function writeBugs(d: BugDoc) {
  const body = JSON.stringify(d);
  if (!blobOn()) { await mkdir(path.dirname(LOCAL), { recursive: true }); await writeFile(LOCAL, body); return; }
  await put(KEY, body, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json", cacheControlMaxAge: 60 });
  const day = new Date().toISOString().slice(0, 10);
  await put(`glide/backups/bugs-${day}.json`, body, { access: "private", allowOverwrite: false, addRandomSuffix: false, contentType: "application/json" }).catch(() => {});
}

const ST = ["new", "ready", "fixing", "fixed", "wont"], PR = ["highest", "high", "medium", "low"], WHO = ["andres", "david", "dan", "val"];
const SHOT_RX = /^\/api\/bugs\/shot\?id=[a-z0-9]{8,40}$/;
const txt = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : undefined);
function clean(o: Record<string, unknown>): Omit<Bug, "k"> | null {
  const id = txt(o.id, 40); if (!/^[a-z0-9]{8,40}$/.test(id)) return null;
  const who = (Array.isArray(o.who) ? o.who : [o.who]).map(String).filter((w) => WHO.includes(w));
  const b: Omit<Bug, "k"> = { id, n: txt(o.n, 300), page: txt(o.page, 80), p: PR.includes(String(o.p)) ? String(o.p) : "medium", st: ST.includes(String(o.st)) ? String(o.st) : "new",
    who: who.length ? [...new Set(who)] : ["andres"], at: iso(o.at) ?? new Date().toISOString(), d: txt(o.d, 8000),
    img: (Array.isArray(o.img) ? o.img : []).map(String).filter((s) => SHOT_RX.test(s)).slice(0, 20) };
  if (Number.isInteger(o.batch)) b.batch = o.batch as number;
  for (const f of ["sent", "fixed"] as const) { const t = iso(o[f]); if (t) b[f] = t; }
  return b;
}

// put: bugs that are new or changed (matched by id). del: ids to remove. batch: the client's latest batch number.
export async function changeBugs(put: unknown, del: unknown, batch: unknown, by: string): Promise<{ doc: BugDoc; keys: Record<string, string> }> {
  const d = await readBugs(), keys: Record<string, string> = {};
  const dels = new Set((Array.isArray(del) ? del : []).map(String));
  d.list = d.list.filter((b) => !dels.has(b.id));
  for (const raw of Array.isArray(put) ? put.slice(0, 200) : []) {
    if (!raw || typeof raw !== "object") continue; const b = clean(raw as Record<string, unknown>); if (!b || dels.has(b.id)) continue;
    const i = d.list.findIndex((x) => x.id === b.id);
    if (i >= 0) d.list[i] = { ...b, k: d.list[i].k, by: d.list[i].by };
    else { const k = "BUG-" + d.seq++; d.list.unshift({ ...b, k, by }); keys[b.id] = k; }
  }
  if (Number.isInteger(batch) && (batch as number) > d.batch) d.batch = batch as number;
  d.v += 1; d.updated_at = new Date().toISOString(); d.updated_by = by;
  if (JSON.stringify(d).length > 3_000_000) throw new Error("The bug list is too big to save");
  await writeBugs(d);
  return { doc: d, keys };
}

// screenshots: JPEG or PNG, up to 4 MB each
export async function putShot(id: string, buf: Buffer, type: string) {
  if (!blobOn()) { await mkdir(SHOTS, { recursive: true }); await writeFile(path.join(SHOTS, id), buf); await writeFile(path.join(SHOTS, id + ".type"), type); return; }
  await put(`glide/bugshots/${id}`, buf, { access: "private", allowOverwrite: false, addRandomSuffix: false, contentType: type });
}
export async function getShot(id: string): Promise<{ buf: Buffer; type: string } | null> {
  try {
    if (!blobOn()) return { buf: await readFile(path.join(SHOTS, id)), type: await readFile(path.join(SHOTS, id + ".type"), "utf8") };
    const r = await get(`glide/bugshots/${id}`, { access: "private" });
    if (!r || r.statusCode !== 200 || !r.stream) return null;
    return { buf: Buffer.from(await new Response(r.stream).arrayBuffer()), type: r.blob.contentType || "image/jpeg" };
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
}
