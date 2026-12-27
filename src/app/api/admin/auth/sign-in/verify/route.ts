import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { CHALLENGE_COOKIE, SESSION_COOKIE, SESSION_HOURS, cookieHeader, json, readChallenge, sameOrigin, sessionCookieValue, sessionKeyReady } from "@/lib/admin/server/session";
import { readPasskeys, relyingParty, writePasskeys } from "@/lib/admin/server/passkeys";

export const dynamic = "force-dynamic";

/**
 * Step 2 of signing in: the passkey's signature over the challenge checked
 * (with Face ID or Windows Hello required), and the session cookie set.
 * Anything else is refused.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  if (!sessionKeyReady()) return json({ error: "sign-in is not set up: ADMIN_SESSION_SECRET is missing" }, 503);
  const rp = relyingParty(request);
  if (!rp) return json({ error: "not this site's address" }, 400);
  const body = (await request.json().catch(() => ({}))) as { response?: { id?: unknown } };
  const challenge = await readChallenge(request, "signin");
  if (!challenge) return json({ error: "the request timed out: try again" }, 400);
  const file = await readPasskeys();
  const pk = file.passkeys.find((p) => p.id === body.response?.id && p.rpID === rp.rpID);
  if (!pk) return json({ error: "not one of this site's passkeys" }, 401);
  let verified;
  try {
    verified = await verifyAuthenticationResponse({
      response: body.response as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
      expectedChallenge: challenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.rpID,
      credential: { id: pk.id, publicKey: new Uint8Array(Buffer.from(pk.publicKey, "base64url")), counter: pk.counter, transports: pk.transports },
      requireUserVerification: true,
    });
  } catch {
    return json({ error: "the passkey could not be checked" }, 401);
  }
  if (!verified.verified) return json({ error: "the passkey could not be checked" }, 401);
  pk.counter = verified.authenticationInfo.newCounter;
  pk.lastUsedAt = new Date().toISOString();
  await writePasskeys(file);
  const res = json({ ok: true });
  res.headers.append("Set-Cookie", cookieHeader(CHALLENGE_COOKIE, "", 0));
  res.headers.append("Set-Cookie", cookieHeader(SESSION_COOKIE, await sessionCookieValue(pk.id), SESSION_HOURS * 3600));
  return res;
}
