import { get, put } from "@vercel/blob";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";

// Sales · Budget tab (Nov 29, Andrés). The shared line items: tools, inboxes, lead data. Never team pay or commissions:
// those are Andrés's alone and live in his private store (/api/budget/team, src/lib/mine.ts, namespace "budget").
// Anyone signed in can add a line. A line from anyone but Andrés waits for him ("pending") and does not count until he approves it.
// These rules are the same as sbApply in the app (sales_budget.js); the server's answer is the one that stands.
const KEY = "glide/budget.json";
const LOCAL = path.join(process.cwd(), ".data", "budget.json");
const blobOn = () => !!process.env.BLOB_READ_WRITE_TOKEN;

export type Item = { id: string; n: string; sec: string; a: number | null; est: 0 | 1; by: "" | "g" | "d" | "s"; pct: number; day: number | null; from: string; rep: 0 | 1;
  until: string | null; paused: 0 | 1; st: "ok" | "pending" | "declined"; who: string; paid: Record<string, 1>; paidOn?: Record<string, string>; skip: Record<string, 1>; over: Record<string, number | null>; note: string; prev?: Item };
export type Budget = { v: number; items: Item[]; log: { at: string; who: string; what: string }[]; updated_at: string | null };
export class BudgetError extends Error {}

const PRIVATE = ["team", "commissions"];
const MONTH = /^\d{4}-\d{2}$/;
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const addMonths = (m: string, k: number) => { let [y, mm] = m.split("-").map(Number); mm += k; while (mm > 12) { mm -= 12; y++; } while (mm < 1) { mm += 12; y--; } return `${y}-${String(mm).padStart(2, "0")}`; };

export async function readBudget(): Promise<Budget> {
  const empty: Budget = { v: 0, items: [], log: [], updated_at: null };
  try {
    if (!blobOn()) return { ...empty, ...JSON.parse(await readFile(LOCAL, "utf8")) };
    const r = await get(KEY, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) return empty;
    return { ...empty, ...JSON.parse(await new Response(r.stream).text()) };
  } catch (e) {
    if (/NotFound|ENOENT|not found/i.test(String((e as { name?: string })?.name ?? "") + String(e))) return empty;
    throw e;
  }
}
async function writeBudget(b: Budget) {
  b.v += 1; b.updated_at = new Date().toISOString(); b.log = b.log.slice(-300); const body = JSON.stringify(b);
  if (!blobOn()) { await mkdir(path.dirname(LOCAL), { recursive: true }); await writeFile(LOCAL, body); return; }
  await put(KEY, body, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json", cacheControlMaxAge: 60 });
  await put(`glide/budget-backups/${b.updated_at.slice(0, 10)}.json`, body, { access: "private", allowOverwrite: false, addRandomSuffix: false, contentType: "application/json" }).catch(() => {});
}

export function clean(o: Record<string, unknown>, fallbackMonth: string): Omit<Item, "id" | "paused" | "st" | "who" | "paid" | "skip" | "over"> {
  const n = str(o.n, 120); if (!n) throw new BudgetError("Give it a name");
  const sec = str(o.sec, 60) || "Tools";
  if (PRIVATE.includes(sec.toLowerCase())) throw new BudgetError("Team pay and commissions are not kept here");
  const raw = o.a === "" || o.a === null || o.a === undefined ? null : Number(o.a);
  if (raw !== null && (!Number.isFinite(raw) || raw < 0 || raw > 1e7)) throw new BudgetError("The amount must be dollars, 0 or more");
  const day = o.day ? Math.max(1, Math.min(31, Math.trunc(Number(o.day)) || 1)) : null;
  const from = typeof o.from === "string" && MONTH.test(o.from) ? o.from : fallbackMonth;
  const until = typeof o.until === "string" && MONTH.test(o.until) ? o.until : null;
  const by = (["g", "d", "s"] as const).find((b) => b === o.by) ?? "";
  return { n, sec, a: raw === null ? null : Math.round(raw * 100) / 100, est: o.est ? 1 : 0, by, pct: Math.max(0, Math.min(100, Math.round(Number(o.pct) || 50))),
    day, from, rep: o.rep ? 1 : 0, until, note: str(o.note, 300) };
}

// who: andres, david, dan (the session's person). owner: Andrés.
export function applyOp(items: Item[], o: Record<string, unknown>, who: string, owner: boolean, today: string): Item[] {
  items = JSON.parse(JSON.stringify(items));
  const month = typeof o.month === "string" && MONTH.test(o.month) ? o.month : null;
  const no = () => { throw new BudgetError("Only Andrés can do that"); };
  if (o.op === "add") {
    const c = clean((o.item ?? {}) as Record<string, unknown>, today.slice(0, 7));
    items.push({ id: "sb" + randomBytes(6).toString("hex"), paused: 0, st: owner ? "ok" : "pending", who, paid: {}, skip: {}, over: {}, ...c });
    return items;
  }
  const i = items.findIndex((x) => x.id === o.id), x = items[i];
  if (!x) throw new BudgetError("That line is gone. Reload to see the latest");
  if (o.op === "edit") {
    const c = clean({ ...x, ...((o.item ?? {}) as Record<string, unknown>) }, x.from);
    if (!owner && x.st === "ok") { const prev = JSON.parse(JSON.stringify(x)) as Item; delete prev.prev; x.prev = prev; x.st = "pending"; x.who = who; }
    if (!owner && x.st === "declined") x.st = "pending";
    if (month && o.only && x.rep && c.a !== x.a) { x.over = { ...x.over, [month]: c.a }; c.a = x.a; }
    Object.assign(x, c); return items;
  }
  if (o.op === "paid") {
    if (!month) throw new BudgetError("Which month?");
    if (x.st !== "ok") throw new BudgetError("Approve it before marking it paid");
    x.paid = { ...x.paid }; x.paidOn = { ...(x.paidOn ?? {}) };
    // Dec 1: the day it was marked paid, so a late line paid this month still shows in this month's list
    if (o.on) { x.paid[month] = 1; x.paidOn[month] = new Date().toLocaleDateString("en-CA", { timeZone: "America/El_Salvador" }); } else { delete x.paid[month]; delete x.paidOn[month]; }
    return items;
  }
  if (o.op === "approve") { if (!owner) no(); x.st = "ok"; delete x.prev; return items; }
  if (o.op === "decline") {
    if (!owner) no();
    if (x.prev) { items[i] = { ...x.prev, st: "ok" }; } else x.st = "declined";
    return items;
  }
  if (o.op === "cancel") { if (!owner) no(); if (!month) throw new BudgetError("Which month?"); x.until = month; return items; }
  if (o.op === "pause") { if (!owner) no(); x.paused = o.on ? 1 : 0; return items; }
  if (o.op === "delete") {
    if (!owner && !(x.who === who && x.st !== "ok")) no();
    if (o.scope === "month" && x.rep && month) { x.skip = { ...x.skip, [month]: 1 }; return items; }
    if (x.rep && month && x.from < month) { x.until = addMonths(month, -1); return items; }
    items.splice(i, 1); return items;
  }
  throw new BudgetError("Unknown change");
}

export async function changeBudget(o: Record<string, unknown>, who: string, owner: boolean, email: string): Promise<Budget> {
  const b = await readBudget(), today = new Date().toISOString().slice(0, 10);
  if (o.op === "seed") {      // the first load: Andrés's app sends the December lines from its sealed bundle, once
    if (!owner) throw new BudgetError("Only Andrés can do that");
    if (b.items.length) return b;
    const list = Array.isArray(o.items) ? o.items.slice(0, 200) : [];
    b.items = list.map((r) => { const x = r as Record<string, unknown>;
      return { id: str(x.id, 40) || "sb" + randomBytes(6).toString("hex"), paused: x.paused ? 1 : 0, st: "ok", who: "andres", paid: {}, skip: {}, over: {}, ...clean(x, today.slice(0, 7)) } as Item; });
  } else b.items = applyOp(b.items, o, who, owner, today);
  b.log.push({ at: new Date().toISOString(), who: email, what: String(o.op) + (o.id ? " " + String(o.id) : "") });
  await writeBudget(b);
  return b;
}
