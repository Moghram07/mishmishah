import { json, requireAdmin } from "@/lib/admin/server/session";
import { deletePhoto, readMeta } from "@/lib/admin/server/photos";
import { removeRun } from "@/lib/admin/server/runs";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** One photo's details. Signed-in admin only. */
export async function GET(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const meta = await readMeta((await params).id);
  return meta ? json(meta) : json({ error: "no such photo" }, 404);
}

/** Deletes a photo: the original, its preview, its details, and its run with the run's pictures. Signed-in admin only. */
export async function DELETE(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const { id } = await params;
  if (!(await deletePhoto(id))) return json({ error: "no such photo" }, 404);
  await removeRun(id);
  return json({ ok: true });
}
