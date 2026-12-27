import { redirect } from "next/navigation";
import { AdminFrame } from "@/components/admin/AdminFrame";
import { PasskeyList } from "@/components/admin/PasskeyList";
import { MAX_PASSKEYS, readPasskeys } from "@/lib/admin/server/passkeys";
import { currentAdmin } from "@/lib/admin/server/session";

export const dynamic = "force-dynamic";

/** The two passkeys: where each works, when last used; add this device's, remove one (never the last). */
export default async function PasskeysPage() {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/sign-in");
  const { passkeys } = await readPasskeys();
  const list = passkeys.map((p) => ({ id: p.id, name: p.name, rpID: p.rpID, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt ?? null, current: p.id === admin.credentialId }));
  return (
    <AdminFrame signedIn>
      <PasskeyList initial={list} max={MAX_PASSKEYS} />
    </AdminFrame>
  );
}
