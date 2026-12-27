import { json, requireAdmin } from "@/lib/admin/server/session";
import { MAX_PASSKEYS, readPasskeys, setupCodeSet, writePasskeys } from "@/lib/admin/server/passkeys";

export const dynamic = "force-dynamic";

/** The passkeys, for a signed-in admin: names, where each works, when made and last used (never the keys). */
export async function GET(request: Request) {
  const { admin, refused } = await requireAdmin(request);
  if (refused) return refused;
  const { passkeys } = await readPasskeys();
  return json({
    max: MAX_PASSKEYS,
    setupCodeSet: setupCodeSet(),
    passkeys: passkeys.map((p) => ({ id: p.id, name: p.name, rpID: p.rpID, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt, backedUp: p.backedUp, current: p.id === admin.credentialId })),
  });
}

/** Takes a passkey off the list (?id=), for a signed-in admin; never the last one. Its sessions end with it. */
export async function DELETE(request: Request) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const id = new URL(request.url).searchParams.get("id");
  const file = await readPasskeys();
  if (!file.passkeys.some((p) => p.id === id)) return json({ error: "no such passkey" }, 404);
  if (file.passkeys.length <= 1) return json({ error: "the last passkey stays: add another first" }, 409);
  file.passkeys = file.passkeys.filter((p) => p.id !== id);
  await writePasskeys(file);
  return json({ ok: true });
}
