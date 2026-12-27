import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { CHALLENGE_COOKIE, SESSION_COOKIE, SESSION_HOURS, cookieHeader, json, readChallenge, requireAdmin, sameOrigin, sessionCookieValue, sessionKeyReady } from "@/lib/admin/server/session";
import { MAX_PASSKEYS, passkeysFor, readPasskeys, relyingParty, setupCodeMatches, writePasskeys } from "@/lib/admin/server/passkeys";

export const dynamic = "force-dynamic";

/**
 * Step 2 of adding a passkey: the new passkey checked against the challenge
 * (Face ID or Windows Hello required), kept, and the admin signed in with it.
 * The same rule as step 1: the setup code or a signed-in admin, while this
 * address has fewer than two.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  if (!sessionKeyReady()) return json({ error: "sign-in is not set up: ADMIN_SESSION_SECRET is missing" }, 503);
  const rp = relyingParty(request);
  if (!rp) return json({ error: "not this site's address" }, 400);
  const body = (await request.json().catch(() => ({}))) as { setupCode?: unknown; name?: unknown; response?: unknown };
  const byCode = setupCodeMatches(body.setupCode);
  if (!byCode && (await requireAdmin(request)).refused) return json({ error: "signed out" }, 401);
  const challenge = await readChallenge(request, "register");
  if (!challenge) return json({ error: "the request timed out: try again" }, 400);
  const file = await readPasskeys();
  if (passkeysFor(file, rp.rpID).length >= MAX_PASSKEYS) return json({ error: "two passkeys for this address already" }, 409);
  let verified;
  try {
    verified = await verifyRegistrationResponse({
      response: body.response as Parameters<typeof verifyRegistrationResponse>[0]["response"],
      expectedChallenge: challenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      requireUserVerification: true,
    });
  } catch {
    return json({ error: "the passkey could not be checked" }, 400);
  }
  if (!verified.verified) return json({ error: "the passkey could not be checked" }, 400);
  const { credential, credentialBackedUp } = verified.registrationInfo;
  if (file.passkeys.some((p) => p.id === credential.id)) return json({ error: "this passkey is already on the list" }, 409);
  const name = (typeof body.name === "string" ? body.name.trim() : "").slice(0, 40) || "Passkey";
  file.passkeys.push({
    id: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString("base64url"),
    counter: credential.counter,
    transports: credential.transports,
    name,
    rpID: rp.rpID,
    createdAt: new Date().toISOString(),
    lastUsedAt: new Date().toISOString(),
    backedUp: credentialBackedUp,
  });
  await writePasskeys(file);
  const res = json({ ok: true, count: file.passkeys.length });
  res.headers.append("Set-Cookie", cookieHeader(CHALLENGE_COOKIE, "", 0));
  res.headers.append("Set-Cookie", cookieHeader(SESSION_COOKIE, await sessionCookieValue(credential.id), SESSION_HOURS * 3600));
  return res;
}
