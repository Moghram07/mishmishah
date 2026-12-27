import { issueSignedToken } from "@vercel/blob";
import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { json, requireAdmin, seal } from "@/lib/admin/server/session";
import { storeMode } from "@/lib/admin/server/store";
import { MAX_UPLOAD_BYTES, UPLOAD_PATH, UPLOAD_TYPES } from "@/lib/admin/server/photos";

export const dynamic = "force-dynamic";

/**
 * The phone's upload, authorised: the photo goes from the phone straight to
 * the private store, never through this function (whose requests stop at
 * 4.5 MB). For a signed-in admin only, to photos/<uuid>.jpg or .heic only,
 * JPEG or HEIC only, up to 40 MB, within 10 minutes, never over another file.
 *
 *  - On Vercel: a presigned URL for that one pathname (Vercel Blob's
 *    `handleUploadPresigned`, the client's `uploadPresigned`).
 *  - On this machine: a signed URL to `upload/local`, which writes to the
 *    local store the same way.
 */
export async function POST(request: Request) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const mode = storeMode();
  if (mode === "none") return json({ error: "no private storage is connected" }, 503);
  const body = (await request.json().catch(() => null)) as (HandleUploadPresignedBody & { pathname?: string }) | { type: "local.start"; pathname: string } | null;
  if (!body) return json({ error: "bad request" }, 400);

  if (mode === "local") {
    if (body.type !== "local.start" || typeof body.pathname !== "string" || !UPLOAD_PATH.test(body.pathname)) return json({ error: "bad request" }, 400);
    const token = await seal({ k: "local-upload", p: body.pathname, e: Date.now() + 10 * 60 * 1000 });
    return json({ url: `/api/admin/upload/local?t=${encodeURIComponent(token)}` });
  }

  try {
    const result = await handleUploadPresigned({
      body: body as HandleUploadPresignedBody,
      request,
      getSignedToken: async (pathname) => {
        if (!UPLOAD_PATH.test(pathname)) throw new Error("bad pathname");
        const token = await issueSignedToken({
          pathname,
          operations: ["put"],
          allowedContentTypes: UPLOAD_TYPES,
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          validUntil: Date.now() + 15 * 60 * 1000,
        });
        return {
          token,
          urlOptions: {
            allowedContentTypes: UPLOAD_TYPES,
            maximumSizeInBytes: MAX_UPLOAD_BYTES,
            validUntil: Date.now() + 10 * 60 * 1000,
            addRandomSuffix: false,
            allowOverwrite: false,
          },
        };
      },
    });
    return json(result);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "could not authorise the upload" }, 400);
  }
}
