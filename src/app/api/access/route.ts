import { readAccess, writeAccess } from "@/lib/access";
import { json, fail, personOr401, readJson } from "@/lib/api";
import { isOwner } from "@/lib/session";
import { commFor } from "@/lib/comm";

// Sales tab access. GET: for everyone signed in (with the commission rates that person may see). POST { sales: { david: [...tabs], dan: [...tabs] } }: Andrés only.
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  return json({ ...(await readAccess()), comm: commFor(u) });      // comm: the commission rates this person may see (Dec 4)
}
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return fail("Only Andrés can change who sees what", 403);
  const b = await readJson(req); if (!b || !b.sales || typeof b.sales !== "object") return fail("Send { sales: { person: [tabs] } }");
  return json(await writeAccess(b.sales as Record<string, unknown>));
}
