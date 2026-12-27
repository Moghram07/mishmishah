import { json, requireAdmin } from "@/lib/admin/server/session";
import { deletePhoto, readMeta } from "@/lib/admin/server/photos";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** One photo's details. Signed-in admin only. */
export async function GET(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const meta = await readMeta((await params).id);
  return meta ? json(meta) : json({ error: "no such photo" }, 404);
}

/** Deletes a photo: the original, its preview and its details. Signed-in admin only. */
export async function DELETE(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  return (await deletePhoto((await params).id)) ? json({ ok: true }) : json({ error: "no such photo" }, 404);
}
