import { json, requireAdmin } from "@/lib/admin/server/session";
import { storeMode } from "@/lib/admin/server/store";
import { ingest } from "@/lib/admin/server/photos";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** After the phone's upload: the photo taken in (checked again for location, described, a preview made). Signed-in admin only. */
export async function POST(request: Request) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  if (storeMode() === "none") return json({ error: "no private storage is connected" }, 503);
  const body = (await request.json().catch(() => null)) as { pathname?: unknown; removedInBrowser?: unknown; picked?: Record<string, unknown> } | null;
  if (!body || typeof body.pathname !== "string") return json({ error: "bad request" }, 400);
  const r = await ingest(body.pathname, { removedInBrowser: body.removedInBrowser, picked: body.picked && typeof body.picked === "object" ? body.picked : undefined });
  return r.meta ? json({ meta: r.meta }) : json({ error: r.error }, r.status ?? 400);
}
