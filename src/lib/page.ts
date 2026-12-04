import { currentUser } from "@/lib/session";
import { openSealed } from "@/lib/bundle";
import { withBudgetPolish } from "@/lib/budget-polish";
import { gunzipSync } from "node:zlib";
import { PATCHES } from "@/lib/patches";

// The app's pages share one sealed bundle; the bundle reads the address and opens that page.
// The first segment of every page address the app knows. Anything else is "Not found".
export const PAGE_ROOTS = new Set(["home", "my-tasks", "goals", "sales", "finances", "internal-projects", "bugs"]);

export async function servePage(req: Request) {
  const user = await currentUser();
  if (!user) {
    const url = new URL(req.url), back = url.pathname === "/" ? "" : `?callbackUrl=${encodeURIComponent(url.pathname)}`;
    return Response.redirect(new URL(`/login${back}`, req.url), 302);
  }
  // Dec 1: the Budget table's alignment fixes are added on the way out (src/lib/budget-polish.ts)
  const html = withBudgetPolish(gunzipSync(await openSealed("index.html")).toString("utf8"));
  const me = JSON.stringify(user).replace(/</g, "\\u003c");
  const at = html.lastIndexOf("</body>");
  const page = (at < 0 ? html + PATCHES : html.slice(0, at) + PATCHES + html.slice(at)).replace("/*__GLIDE_USER__*/{}", me);
  return new Response(page, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-robots-tag": "noindex", "x-frame-options": "DENY", "referrer-policy": "same-origin" },
  });
}
