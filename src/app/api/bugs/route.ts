import { readBugs, changeBugs } from "@/lib/bugs";
import { json, fail, personOr401, readJson } from "@/lib/api";

// Bugs: everyone signed in reads and reports. The bot API (/api/v1) has no route to it.
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  return json(await readBugs());
}

// { put: [bug, ...], del: [id, ...], batch: n }
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  const b = await readJson(req); if (!b) return fail("Send JSON");
  try { return json({ ok: true, ...(await changeBugs(b.put, b.del, b.batch, u.email)) }); }
  catch (e) { return fail(e instanceof Error ? e.message : "Not saved", 400); }
}
