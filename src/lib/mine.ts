import { get, put } from "@vercel/blob";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHmac } from "node:crypto";
import path from "node:path";
import type { AppUser } from "./session";
import { PLAN_FIELDS } from "./plan";

// My Tasks (Nov 28, Andrés): one private file per person. The file is picked from the signed-in session only,
// never from anything the browser sends, so nobody can read or write someone else's tasks. The bot API (/api/v1) has no route to it.
// The file name is a keyed hash of the person, so the storage listing does not even show whose file is whose.
const blobOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;
export type Mine = { v: number; data: Record<string, unknown> | null; updated_at?: string };

function owner(u: AppUser) {
  const who = (u.pid ?? u.email).toLowerCase(), key = process.env.AUTH_SECRET ?? process.env.BUNDLE_KEY ?? "";
  if (key.length < 16) throw new Error("AUTH_SECRET is missing");
  return createHmac("sha256", key).update("mine:" + who).digest("hex").slice(0, 40);
}
const blobKey = (id: string) => `glide/mine/${id}.json`;
const localFile = (id: string) => path.join(process.cwd(), ".data", "mine", id + ".json");

export async function readMine(u: AppUser): Promise<Mine> {
  const id = owner(u);
  try {
    if (!blobOn()) return JSON.parse(await readFile(localFile(id), "utf8"));
    const r = await get(blobKey(id), { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return { v: 0, data: null };
    return JSON.parse(await new Response(r.stream).text());
  } catch (e) {
    if (/NotFound|ENOENT|not found/i.test(String((e as { name?: string })?.name ?? "") + String(e))) return { v: 0, data: null };
    throw e;
  }
}
export async function writeMine(u: AppUser, m: Mine) {
  const id = owner(u), body = JSON.stringify(m);
  if (!blobOn()) { await mkdir(path.dirname(localFile(id)), { recursive: true }); await writeFile(localFile(id), body); return; }
  await put(blobKey(id), body, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json", cacheControlMaxAge: 60 });
  const day = new Date().toISOString().slice(0, 10);
  await put(`glide/mine/backups/${id}-${day}.json`, body, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json" }).catch(() => {});
}
export const MINE_FIELDS = PLAN_FIELDS;
