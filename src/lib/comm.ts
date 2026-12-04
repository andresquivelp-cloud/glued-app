import { type AppUser, isOwner } from "./session";

// Commissions (Dec 4, Andrés): the share of a deal each person earns when it is won. The rates are pay, so they live in the
// COMMISSION_RATES env var ("person:percent,person:percent"), never in this code or in the bundle.
// Andrés and David (the managers) get everyone's rate; anyone else gets only their own.
export function commFor(u: AppUser): Record<string, number> {
  const all: Record<string, number> = {};
  for (const part of (process.env.COMMISSION_RATES ?? "").split(",")) {
    const [k, v] = part.split(":").map((x) => x.trim()), n = Number(v);
    if (/^[a-z]{2,20}$/.test(k ?? "") && v !== "" && Number.isFinite(n) && n > 0 && n <= 50) all[k] = n;
  }
  if (isOwner(u) || u.pid === "david") return all;
  return u.pid && all[u.pid] ? { [u.pid]: all[u.pid] } : {};
}
