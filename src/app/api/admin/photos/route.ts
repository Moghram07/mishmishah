import { json, requireAdmin } from "@/lib/admin/server/session";
import { storeMode } from "@/lib/admin/server/store";
import { listPhotos } from "@/lib/admin/server/photos";

export const dynamic = "force-dynamic";

/** The uploaded photos' details, newest first. Signed-in admin only. */
export async function GET(request: Request) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  if (storeMode() === "none") return json({ error: "no private storage is connected", photos: [] }, 503);
  return json({ mode: storeMode(), photos: await listPhotos() });
}
