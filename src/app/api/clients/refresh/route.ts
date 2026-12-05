import { json, personOr401 } from "@/lib/api";
import { isOwner } from "@/lib/session";
import { clientIndex } from "@/lib/clients";

// The Refresh button on Client Projects (Dec 4, Andrés). It pulls from Asana with ASANA_TOKEN. Until that key is added in Vercel,
// it answers honestly: no key yet, and when the copy on screen was pulled.
export async function POST() {
  const u = await personOr401(); if (u instanceof Response) return u;
  if (!isOwner(u)) return json({ error: "Not found" }, 404);
  const idx = await clientIndex();
  if (!process.env.ASANA_TOKEN) return json({ ok: false, need: "key", pulled_at: idx.pulled_at });
  return json({ ok: false, need: "build", pulled_at: idx.pulled_at });      // the pull itself is built and tested against Asana once the key is here
}
