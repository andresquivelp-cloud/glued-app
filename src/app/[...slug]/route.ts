import { PAGE_ROOTS, servePage } from "@/lib/page";

// Nov 30: every page has its own address (/goals, /sales/plan, /internal-projects/legal/board). Same app, the bundle opens the page.
// Which pages a person may open is decided by the app and by each data API, as on "/".
export async function GET(req: Request, ctx: RouteContext<"/[...slug]">) {
  const { slug } = await ctx.params;
  if (!slug.length || slug.length > 3 || !PAGE_ROOTS.has(slug[0]) || slug.some(s => !/^[a-z0-9-]+$/.test(s))) return new Response("Not found", { status: 404 });
  return servePage(req);
}
