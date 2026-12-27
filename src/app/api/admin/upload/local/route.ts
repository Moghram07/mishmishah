import { json, requireAdmin, unseal } from "@/lib/admin/server/session";
import { storeMode, writeBytes } from "@/lib/admin/server/store";
import { MAX_UPLOAD_BYTES, UPLOAD_PATH } from "@/lib/admin/server/photos";

export const dynamic = "force-dynamic";

/**
 * The local store's stand-in for Vercel Blob's presigned upload, for this
 * machine only: on Vercel it does not exist (404). It wants both the signed
 * URL from `upload` (one pathname, 10 minutes) and a signed-in admin.
 */
export async function PUT(request: Request) {
  if (storeMode() !== "local") return new Response("Not found", { status: 404 });
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const t = new URL(request.url).searchParams.get("t");
  const grant = await unseal<{ k: string; p: string; e: number }>(t);
  if (!grant || grant.k !== "local-upload" || !UPLOAD_PATH.test(grant.p)) return json({ error: "this upload address is not valid" }, 403);
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES) return json({ error: "too large" }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) return json({ error: "too large" }, 413);
  try {
    await writeBytes(grant.p, bytes);
  } catch {
    return json({ error: "already uploaded" }, 409);
  }
  return json({ pathname: grant.p, size: bytes.length });
}
