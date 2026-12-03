import { CHANNELS, type Call, type Doc, type Lead } from "./store";
import { addCalls } from "./calls";

// Dec 3 (Andrés): booked calls straight from Calendly, for everyone in the workspace (an owner or admin token sees the whole organization).
// Every refresh lists the meetings starting from Jan 1 on; the invitee (name, email, no-show) is fetched once per new meeting.
// A meeting counts on the day it was booked. Its channel comes from the positive reply it matches (same email, else same company domain):
// Explee leads are Explee, Smartlead leads are ScaledMail (Mailin when the campaign says so). A meeting with no matching reply is "Other",
// so it is kept but does not count toward Call book rate, which only counts calls from outbound replies.
const API = "https://api.calendly.com", FROM = "2026-01-01T00:00:00Z", NEW_PER_RUN = 120, RETRACE_PER_RUN = 60, NOT_SL = " · Not found in Smartlead";
const FREE_MAIL = /^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|aol|proton|protonmail|msn)\./i;

type Ev = { uri: string; name: string; status: string; start_time: string; created_at: string; event_type?: string; event_memberships?: { user_email?: string; user_name?: string }[] };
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
// Dec 3: a meeting that matches no positive reply is looked up in Smartlead. If Smartlead emailed that person, the call is outbound (ScaledMail, or Mailin
// when the campaign says so). Older calls are checked the same way, a few each refresh; one Smartlead does not know is marked so it is not asked again.
async function inSmartlead(key: string | undefined, email: string): Promise<string | null> {
  if (!key || !email) return null;
  try {
    const r = await fetch(`https://server.smartlead.ai/api/v1/leads/?${new URLSearchParams({ api_key: key, email })}`, { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null; const j = (await r.json()) as Record<string, unknown> | null;
    if (!j || !j.id) return null;
    const camps = JSON.stringify(j.lead_campaign_data ?? j.campaigns ?? "");
    return /mailin/i.test(camps) ? "Mailin" : "ScaledMail";
  } catch { return null; }
}
// Dec 3 (Andrés): a token can be limited to some booking links (his own Calendly, where other links are one-on-ones with people).
// Then only that person's meetings booked through those links are kept.
const norm = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
export async function calendly(snap: Doc, token: string, label: string, home: Call["brand"], slKey?: string, links?: string[]): Promise<{ ok: boolean; msg: string; debug?: unknown }> {
  const me = await cal<{ resource: { uri: string; current_organization: string } }>(token, "/users/me");
  const stored = new Map((snap.calls ?? []).filter((c) => c.id.startsWith("cal:")).map((c) => [c.id, c]));
  // the whole organization when the token can see it, else the token owner's own meetings
  let scope = "organization", events: Ev[] = [];
  const list = async (q: string) => {
    const out: Ev[] = []; let url: string | null = `/scheduled_events?${q}&min_start_time=${FROM}&count=100&sort=start_time:asc`;
    for (let i = 0; url && i < 40; i++) { const p: { collection: Ev[]; pagination?: { next_page?: string | null } } = await cal(token, url); out.push(...p.collection); url = p.pagination?.next_page ?? null; }
    return out;
  };
  if (links?.length) {
    const want = new Set(links.map(norm)), types: string[] = [];
    let url: string | null = `/event_types?user=${encodeURIComponent(me.resource.uri)}&count=100`;
    for (let i = 0; url && i < 10; i++) { const p: { collection: { uri: string; scheduling_url?: string }[]; pagination?: { next_page?: string | null } } = await cal(token, url); for (const t of p.collection) if (t.scheduling_url && want.has(norm(t.scheduling_url))) types.push(t.uri); url = p.pagination?.next_page ?? null; }
    if (!types.length) throw new Error(`no event type with the link ${links.join(" or ")} on this account`);
    scope = "links"; events = (await list(`user=${encodeURIComponent(me.resource.uri)}`)).filter((e) => e.event_type && types.includes(e.event_type));
  } else {
    try { events = await list(`organization=${encodeURIComponent(me.resource.current_organization)}`); }
    catch (e) { if (!/ 403/.test((e as Error).message)) throw e; scope = "own"; events = await list(`user=${encodeURIComponent(me.resource.uri)}`); }
  }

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
    let ch = m.channel, note = `${ev.name}${host ? " with " + host : ""}`;
    if (ch === "Other" && email) { const sl = await inSmartlead(slKey, email); if (sl) ch = sl; else note += NOT_SL; }
    rows.push({ id, at: ev.start_time, booked_at: inv.created_at ?? ev.created_at, person: inv.name ?? "", email, company: m.company, brand: m.brand ?? home ?? undefined,
      channel: ch, source: "Calendly", status: inv.no_show ? "no_show" : status, deal: m.deal, notes: note });
  }
  // older calls with no channel yet: ask Smartlead, a few each refresh (only this workspace's brand, so the two workspaces don't ask twice)
  let traced = 0;
  const old = (snap.calls ?? []).filter((c) => c.source === "Calendly" && c.channel === "Other" && c.email && !c.notes.includes(NOT_SL) && (c.brand ?? home) === home && !rows.some((r) => r.id === c.id)).slice(0, RETRACE_PER_RUN);
  for (const c of old) { const sl = await inSmartlead(slKey, c.email); if (sl) traced++; rows.push({ ...c, channel: sl ?? c.channel, notes: sl ? c.notes : c.notes + NOT_SL }); }
  const r = rows.length ? await addCalls(rows.slice(0, 500), "calendly") : null;
  const left = events.filter((e) => !stored.has("cal:" + e.uri.split("/").pop())).length - fetched;
  const outbound = rows.filter((x) => x.channel !== "Other").length;
  return {
    ok: true,
    msg: `Calendly ${label}${scope === "own" ? " (only the token owner's meetings: make the token as an owner or admin to see everyone)" : scope === "links" ? " (sales booking link only)" : ""}: ${events.length} meetings since Jan 1, `
      + (r ? `${r.added} new (${outbound} from outbound replies), ${r.updated} updated` : "nothing new") + (traced ? `, ${traced} older call${traced === 1 ? "" : "s"} traced to Smartlead` : "") + (left > 0 ? `, ${left} more on the next refresh` : ""),
    debug: { scope, events: events.length, fetched, traced, checked: old.length, linked: r?.linked },
  };
}
