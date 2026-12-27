import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { CHALLENGE_COOKIE, challengeCookie, cookieHeader, json, sameOrigin, sessionKeyReady } from "@/lib/admin/server/session";
import { readPasskeys, relyingParty } from "@/lib/admin/server/passkeys";

export const dynamic = "force-dynamic";

/**
 * Step 1 of signing in: a fresh challenge for the passkey to sign. Open to
 * anyone, as a door is: it grants nothing, and nothing private is in it (the
 * passkey is found by the phone itself, so no list of them is sent).
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  if (!sessionKeyReady()) return json({ error: "sign-in is not set up: ADMIN_SESSION_SECRET is missing" }, 503);
  const rp = relyingParty(request);
  if (!rp) return json({ error: "not this site's address" }, 400);
  const { passkeys } = await readPasskeys();
  if (!passkeys.some((p) => p.rpID === rp.rpID)) return json({ error: "no passkey here yet", setup: true }, 409);
  const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: "required", allowCredentials: [] });
  return json(options, 200, { "Set-Cookie": cookieHeader(CHALLENGE_COOKIE, await challengeCookie(options.challenge, "signin"), 300) });
}
