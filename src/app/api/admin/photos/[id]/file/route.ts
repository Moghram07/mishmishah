import { requireAdmin } from "@/lib/admin/server/session";
import { readStream } from "@/lib/admin/server/store";
import { readMeta } from "@/lib/admin/server/photos";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * A stored photo, the original, passed on to a signed-in admin only: the
 * private store's own URL never reaches the browser. Not cached by any
 * shared cache, nor kept by the browser.
 */
export async function GET(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const meta = await readMeta((await params).id);
  const file = meta ? await readStream(meta.file) : null;
  if (!meta || !file) return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  return new Response(file.stream, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Content-Disposition": `inline; filename="${meta.id}.${meta.format === "jpeg" ? "jpg" : "heic"}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
