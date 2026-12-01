import { runSync } from "@/lib/sync";
import { readDoc, syncDue } from "@/lib/store";
import { json, personOr401, readJson } from "@/lib/api";

export const maxDuration = 300;

// The refresh button: pull Smartlead and Explee for today (and any days missed).
// { auto: true } is the page asking on its own because the numbers are more than 5 minutes old:
// it only pulls when no other pull started in the last 5 minutes, otherwise it hands back what is stored.
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  const b = await readJson(req).catch(() => null);
  if (b && b.auto === true && !(await syncDue())) return json({ doc: await readDoc(), report: [], skipped: true });
  return json(await runSync(b && b.auto === true ? "auto" : u.email));
}
