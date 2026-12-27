import { SESSION_COOKIE, cookieHeader, json, requireAdmin } from "@/lib/admin/server/session";
import { readPasskeys, writePasskeys } from "@/lib/admin/server/passkeys";

export const dynamic = "force-dynamic";

/**
 * Signs out: the cookie deleted, and this session listed as ended on the
 * server (a kept copy of the cookie opens nothing after this; other devices
 * stay signed in). Refused (401) when no one is signed in; the cookie is
 * deleted either way.
 */
export async function POST(request: Request) {
  const { admin, refused } = await requireAdmin(request);
  const clear = { "Set-Cookie": cookieHeader(SESSION_COOKIE, "", 0) };
  if (refused) {
    if (refused.status === 403) return refused;
    return json({ error: "signed out" }, 401, clear);
  }
  if (admin.nonce) {
    const file = await readPasskeys();
    const now = Date.now();
    file.ended = [...(file.ended ?? []).filter((x) => x.e > now), { n: admin.nonce, e: admin.expires }];
    await writePasskeys(file);
  }
  return json({ ok: true }, 200, clear);
}
