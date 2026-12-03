import { todayInSV, type Doc } from "./store";
import { addCalls, removeCalls } from "./calls";

// Dec 3 (Andrés): first calls Daniel booked with a direct calendar invite, not through Calendly. Calendly never sees them, so the year's calls came out short.
// The counts come by month and brand from the DIRECT_INVITE_CALLS setting (not from this public file), like {"2026-05": {"glued": 4, "ds": 1}}.
// Only the month is known. Each call is stored on a weekday of its month, spread evenly: month and year totals are right, the exact day is a placeholder.
// No outbound channel is on record for them, so they are "Other", like a Calendly meeting that matches no reply.
// Every refresh makes the stored calls match the setting: a count that goes up adds calls, one that goes down removes them.
const BRANDS = [["glued", "Glued"], ["ds", "Digital Socios"]] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function directDays(month: string, n: number): string[] {
  const [y, m] = month.split("-").map(Number), days: string[] = [];
  for (let d = 1; d <= new Date(Date.UTC(y, m, 0)).getUTCDate(); d++) { const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); if (wd !== 0 && wd !== 6) days.push(`${month}-${String(d).padStart(2, "0")}`); }
  return Array.from({ length: n }, (_, i) => days[Math.min(days.length - 1, Math.floor((i + 0.5) * days.length / n))]);
}

export async function directInvites(snap: Doc): Promise<{ ok: boolean; msg: string } | null> {
  const raw = process.env.DIRECT_INVITE_CALLS; if (!raw) return null;
  let plan: Record<string, Record<string, unknown>>;
  try { plan = JSON.parse(raw); } catch { return { ok: false, msg: "Direct invites: the DIRECT_INVITE_CALLS setting is not valid JSON" }; }
  const today = todayInSV(), want = new Map<string, Record<string, unknown>>();
  for (const [month, by] of Object.entries(plan ?? {})) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !by || typeof by !== "object") continue;
    for (const [k, brand] of BRANDS) {
      const n = Math.max(0, Math.min(200, Math.floor(Number(by[k]) || 0)));
      directDays(month, n).forEach((date, i) => {
        if (date > today) return;
        const id = `direct:${month}:${k}:${i + 1}`, at = `${date}T12:00:00-06:00`;
        want.set(id, { id, at, booked_at: at, person: "", email: "", company: "", brand, channel: "Other", source: "Direct invite", status: "held",
          notes: `Booked by Daniel with a direct invite, not Calendly. ${MONTHS[+month.slice(5) - 1]} first call ${i + 1} of ${n} for ${brand}; only the month is known, the day is a placeholder.` });
      });
    }
  }
  const have = (snap.calls ?? []).filter((c) => c.id.startsWith("direct:"));
  const add = [...want.values()].filter((r) => { const h = have.find((c) => c.id === r.id); return !h || h.date !== String(r.at).slice(0, 10) || h.brand !== r.brand || h.status === "canceled"; });
  const gone = have.filter((c) => !want.has(c.id)).map((c) => c.id);
  if (gone.length) await removeCalls(gone, "direct-invites");
  for (let i = 0; i < add.length; i += 500) await addCalls(add.slice(i, i + 500), "direct-invites");
  return { ok: true, msg: `Direct invites: ${want.size} first call${want.size === 1 ? "" : "s"} booked outside Calendly` + (add.length || gone.length ? ` (${add.length} added, ${gone.length} removed)` : ", nothing new") };
}
