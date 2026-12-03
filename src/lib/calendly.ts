import { CHANNELS, type Call, type Doc, type Lead } from "./store";
import { addCalls } from "./calls";

// Dec 3 (Andrés): booked calls straight from Calendly, for everyone in the workspace (an owner or admin token sees the whole organization).
// Every refresh lists the meetings starting from Oct 1 on; the invitee (name, email, no-show) is fetched once per new meeting.
// A meeting counts on the day it was booked. Its channel comes from the positive reply it matches (same email, else same company domain):
// Explee leads are Explee, Smartlead leads are ScaledMail (Mailin when the campaign says so). A meeting with no matching reply is "Other",
// so it is kept but does not count toward Call book rate, which only counts calls from outbound replies.
const API = "https://api.calendly.com", FROM = "2026-10-01T00:00:00Z", NEW_PER_RUN = 250;
const FREE_MAIL = /^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|aol|proton|protonmail|msn)\./i;

type Ev = { uri: string; name: string; status: string; start_time: string; created_at: string; event_memberships?: { user_email?: string; user_name?: string }[] };
type Inv = { name?: string; email?: string; no_show?: unknown; created_at?: string; questions_and_answers?: { question: string; answer: string }[] };

async function cal<T>(token: string, url: string): Promise<T> {
  const r = await fetch(url.startsWith("http") ? url : API + url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`Calendly ${url.replace(API, "").split("?")[0]} said ${r.status}${text ? ": " + text.slice(0, 160) : ""}`);
  return JSON.parse(text) as T;
}

function channelFor(leads: Lead[], email: string) {
  const em = email.toLowerCase(), dom = em.split("@")[1] ?? "";
  const l = leads.find((x) => x.email.toLowerCase() === em) ?? (dom && !FREE_MAIL.test(dom) ? leads.find((x) => (x.email.split("@")[1] ?? "").toLowerCase() === dom) : undefined);
  if (!l) return { channel: "Other", brand: null as Call["brand"], deal: null as string | null, company: "" };
  const ch = l.source === "Explee" ? "Explee" : /mailin/i.test(l.campaign) ? "Mailin" : "ScaledMail";
  return { channel: (CHANNELS as readonly string[]).includes(ch) ? ch : "Other", brand: (l.b === 2 ? "Digital Socios" : "Glued") as Call["brand"], deal: l.n, company: l.company };
}

// One Calendly workspace per brand (Glued, Digital Socios), each with its own token. A call that matches no reply takes its workspace's brand.
export async function calendly(snap: Doc, token: string, label: string, home: Call["brand"]): Promise<{ ok: boolean; msg: string; debug?: unknown }> {
  const me = await cal<{ resource: { uri: string; current_organization: string } }>(token, "/users/me");
  const stored = new Map((snap.calls ?? []).filter((c) => c.id.startsWith("cal:")).map((c) => [c.id, c]));
  // the whole organization when the token can see it, else the token owner's own meetings
  let scope = "organization", events: Ev[] = [];
  const list = async (q: string) => {
    const out: Ev[] = []; let url: string | null = `/scheduled_events?${q}&min_start_time=${FROM}&count=100&sort=start_time:asc`;
    for (let i = 0; url && i < 40; i++) { const p: { collection: Ev[]; pagination?: { next_page?: string | null } } = await cal(token, url); out.push(...p.collection); url = p.pagination?.next_page ?? null; }
    return out;
  };
  try { events = await list(`organization=${encodeURIComponent(me.resource.current_organization)}`); }
  catch (e) { if (!/ 403/.test((e as Error).message)) throw e; scope = "own"; events = await list(`user=${encodeURIComponent(me.resource.uri)}`); }

  const now = Date.now(), rows: Record<string, unknown>[] = [];
  let fetched = 0;
  for (const ev of events) {
    const uuid = ev.uri.split("/").pop()!, id = "cal:" + uuid, had = stored.get(id);
    const status = ev.status === "canceled" ? "canceled" : had?.status === "no_show" ? "no_show" : Date.parse(ev.start_time) < now ? "held" : "booked";
    if (had) { if (had.status !== status) rows.push({ ...had, status }); continue; }
    if (fetched >= NEW_PER_RUN) continue;      // the rest come in on the next refresh
    fetched++;
    const inv = (await cal<{ collection: Inv[] }>(token, `/scheduled_events/${uuid}/invitees?count=5`)).collection[0] ?? {};
    const email = String(inv.email ?? ""), m = channelFor(snap.leads ?? [], email);
    const host = ev.event_memberships?.[0]?.user_name ?? "";
    rows.push({ id, at: ev.start_time, booked_at: inv.created_at ?? ev.created_at, person: inv.name ?? "", email, company: m.company, brand: m.brand ?? home ?? undefined,
      channel: m.channel, source: "Calendly", status: inv.no_show ? "no_show" : status, deal: m.deal, notes: `${ev.name}${host ? " with " + host : ""}` });
  }
  const r = rows.length ? await addCalls(rows.slice(0, 500), "calendly") : null;
  const left = events.filter((e) => !stored.has("cal:" + e.uri.split("/").pop())).length - fetched;
  const outbound = rows.filter((x) => x.channel !== "Other").length;
  return {
    ok: true,
    msg: `Calendly ${label}${scope === "own" ? " (only the token owner's meetings: make the token as an owner or admin to see everyone)" : ""}: ${events.length} meetings since Oct 1, `
      + (r ? `${r.added} new (${outbound} from outbound replies), ${r.updated} updated` : "nothing new") + (left > 0 ? `, ${left} more on the next refresh` : ""),
    debug: { scope, events: events.length, fetched, linked: r?.linked },
  };
}
