import { requireAdmin } from "@/lib/admin/server/session";
import { readStream } from "@/lib/admin/server/store";
import { PHOTO_ID } from "@/lib/admin/server/photos";
import { RUN_IMAGES, runImagePath, type RunImage } from "@/lib/admin/server/runs";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; image: string }> };

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });

/** A run's tile, or the straightened photo round it, for the review. Signed-in admin only. */
export async function GET(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const { id, image } = await params;
  if (!PHOTO_ID.test(id) || !(RUN_IMAGES as readonly string[]).includes(image)) return notFound();
  const file = await readStream(runImagePath(id, image as RunImage));
  if (!file) return notFound();
  return new Response(file.stream, {
    headers: { "Content-Type": "image/webp", "Content-Length": String(file.size), "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" },
  });
}
