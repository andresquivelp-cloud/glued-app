import { servePage } from "@/lib/page";

// The app: the prototype's screens, opened for the person signed in. The bundle sends "/" to the person's home page.
export async function GET(req: Request) {
  return servePage(req);
}
