import { randomBytes } from "node:crypto";
import { putShot, getShot } from "@/lib/bugs";
import { json, fail, personOr401, readJson } from "@/lib/api";

// A bug's screenshot: only people signed in can see one, and nobody can list them.
export async function GET(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!/^[a-z0-9]{8,40}$/.test(id)) return new Response("Not found", { status: 404 });
  const s = await getShot(id); if (!s) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(s.buf), { headers: { "content-type": s.type, "cache-control": "private, max-age=31536000, immutable" } });
}

// { data: "data:image/jpeg;base64,..." } → { id, url }
export async function POST(req: Request) {
  const u = await personOr401(); if (u instanceof Response) return u;
  const b = await readJson(req); if (!b) return fail("Send JSON");
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ""));
  if (!m) return fail("Send a JPEG, PNG or WebP image");
  const buf = Buffer.from(m[2], "base64"); if (buf.length > 4 * 1024 * 1024) return fail("That screenshot is over 4 MB");
  const id = randomBytes(12).toString("hex"); await putShot(id, buf, m[1]);
  return json({ ok: true, id, url: "/api/bugs/shot?id=" + id });
}
