import { generateRegistrationOptions } from "@simplewebauthn/server";
import { CHALLENGE_COOKIE, challengeCookie, cookieHeader, json, requireAdmin, sameOrigin, sessionKeyReady } from "@/lib/admin/server/session";
import { MAX_PASSKEYS, RP_NAME, passkeysFor, readPasskeys, relyingParty, setupCodeMatches } from "@/lib/admin/server/passkeys";

export const dynamic = "force-dynamic";

/**
 * Step 1 of adding a passkey: the options for the phone or laptop to make
 * one. Allowed with the setup code, or for a signed-in admin, while this
 * address has fewer than two; refused otherwise.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);
  if (!sessionKeyReady()) return json({ error: "sign-in is not set up: ADMIN_SESSION_SECRET is missing" }, 503);
  const rp = relyingParty(request);
  if (!rp) return json({ error: "not this site's address" }, 400);
  const body = (await request.json().catch(() => ({}))) as { setupCode?: unknown };
  const byCode = setupCodeMatches(body.setupCode);
  if (!byCode && (await requireAdmin(request)).refused) return json({ error: "signed out" }, 401);
  const file = await readPasskeys();
  if (passkeysFor(file, rp.rpID).length >= MAX_PASSKEYS) return json({ error: "two passkeys for this address already" }, 409);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rp.rpID,
    userName: "admin",
    userDisplayName: "Mishmishah admin",
    userID: Buffer.from(file.userId, "base64url"),
    attestationType: "none",
    excludeCredentials: passkeysFor(file, rp.rpID).map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    supportedAlgorithmIDs: [-7, -257],
  });
  return json(options, 200, { "Set-Cookie": cookieHeader(CHALLENGE_COOKIE, await challengeCookie(options.challenge, "register"), 300) });
}
