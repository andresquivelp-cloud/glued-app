import { json, personOr401 } from "@/lib/api";
import { isOwner } from "@/lib/session";
import { clientIndex, clientSums } from "@/lib/clients";

// Client Projects (Dec 4, Andrés): the list of every project. His alone for now: anyone else signed in gets "not found".
export async function GET() {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return json({ error: "Not found" }, 404);
  const [idx, s] = await Promise.all([clientIndex(), clientSums(u)]);
  return json({ ...idx, sums: s.sums, ro: s.ro ?? 0, asana: !!process.env.ASANA_TOKEN });
}
