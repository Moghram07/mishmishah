import { requireAdmin } from "@/lib/admin/server/session";
import { readStream } from "@/lib/admin/server/store";
import { readMeta } from "@/lib/admin/server/photos";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** A stored photo's small preview (no metadata in it), for a signed-in admin only. */
export async function GET(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const meta = await readMeta((await params).id);
  const file = meta?.preview ? await readStream(meta.preview) : null;
  if (!file) return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  return new Response(file.stream, {
    headers: { "Content-Type": "image/webp", "Content-Length": String(file.size), "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" },
  });
}
