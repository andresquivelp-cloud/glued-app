import { readDoc, updateDoc, isChannel, CHANNELS, addLog } from "@/lib/store";
import { json, fail, botOk, readJson } from "@/lib/api";

const NEED = "Send Authorization: Bearer <GLIDE_API_TOKEN>", MONTHS = ["nov", "dec", "jan", "feb"];
// Each channel's plan for the next months (the Capacity tab's "Edit plan"): emails to send. Dec 3: emails per positive reply and the
// client rate are no longer set by hand; the app always uses the last 30 days, so ratio and close_rate are accepted but not kept
export async function GET(req: Request) {
  if (!botOk(req)) return fail(NEED, 401);
  const doc = await readDoc();
  return json({ projections: doc.projections, close_rate: doc.close_rate ?? null, months: MONTHS });
}
// { rows: [ { channel, month: "dec", emails: 120000 } ]. null clears a month (the app then uses the healthy capacity)
export async function POST(req: Request) {
  if (!botOk(req)) return fail(NEED, 401);
  const b = await readJson(req); const rows = (Array.isArray(b?.rows) ? b!.rows : b?.channel ? [b] : []) as Record<string, unknown>[];
  const hasCr = b !== null && typeof b === "object" && "close_rate" in b, cr = hasCr ? (b as Record<string, unknown>).close_rate : undefined;
  if (!rows.length && !hasCr) return fail("Send { rows: [ { channel, month, emails, ratio } ], close_rate }");
  const errors: string[] = [];
  if (hasCr && cr !== null && !(typeof cr === "number" && cr > 0 && cr <= 100)) errors.push("close_rate must be a percent above 0 and up to 100 (1.5 means 1.5%), or null");
  rows.forEach((r, i) => {
    if (!isChannel(r.channel)) errors.push(`row ${i}: channel must be ${CHANNELS.join(", ")}`);
    if (!MONTHS.includes(String(r.month))) errors.push(`row ${i}: month must be nov, dec, jan or feb`);
    const ok = (v: unknown, min: number) => v === undefined || v === null || (typeof v === "number" && Number.isInteger(v) && v >= min);
    if (!ok(r.emails, 0)) errors.push(`row ${i}: emails must be a whole number, 0 or more, or null`);
    if (!ok(r.ratio, 1)) errors.push(`row ${i}: ratio must be a whole number, 1 or more, or null`);
  });
  if (errors.length) return fail(errors.join("; "));
  const doc = await updateDoc((doc) => {
    for (const r of rows) { const ch = r.channel as (typeof CHANNELS)[number], m = String(r.month), cur = doc.projections[ch]?.[m] ?? { e: null, r: null };
      doc.projections[ch] = { ...(doc.projections[ch] ?? {}), [m]: { e: r.emails === undefined ? cur.e : (r.emails as number | null), r: null } }; }
    doc.close_rate = null;
    addLog(doc, "grokbot", `projections: ${rows.length} rows`);
  });
  return json({ ok: true, projections: doc.projections, close_rate: null, note: rows.some((r) => r.ratio != null) || (hasCr && cr != null) ? "ratio and close_rate are not kept: the app uses the last 30 days" : undefined });
}
