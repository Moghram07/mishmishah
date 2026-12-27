/**
 * The admin's passkeys (the phone-fabric plan, round 3). Server only.
 *
 * Two at most for each address, by the user's decision: the iPhone's and
 * the laptop's, so losing one does not lock the admin out. Each address
 * counts its own (a passkey works only on the address it was made on), so
 * trying it on a preview first leaves mishmishah.com room for its two. Each asks for Face ID (or the
 * laptop's Windows Hello) every time: user verification is required.
 *
 * The first two can be added with the setup code (`ADMIN_SETUP_CODE`, at
 * least 16 characters, set in Vercel), so the laptop needs no phone nearby.
 * Once an address has two, the code no longer works there; with one, a
 * signed-in admin adds the other. A passkey belongs to the address it was made on: one made
 * on a preview works only there, and mishmishah.com needs its own.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readJSON, writeJSON } from "./store";

export const MAX_PASSKEYS = 2;

/** The passkeys that sign in at this address. */
export const passkeysFor = (file: PasskeyFile, rpID: string) => file.passkeys.filter((p) => p.rpID === rpID);
const PATH = "admin/passkeys.json";

export interface Passkey {
  id: string;
  /** base64url COSE public key */
  publicKey: string;
  counter: number;
  transports?: string[];
  name: string;
  /** the address it was made on: it signs in only there */
  rpID: string;
  createdAt: string;
  lastUsedAt?: string;
  backedUp?: boolean;
}

export interface PasskeyFile {
  /** the admin's WebAuthn user handle, base64url */
  userId: string;
  passkeys: Passkey[];
  /** sessions signed out before they expired (each one's own random id and expiry, ms), dropped once expired */
  ended?: { n: string; e: number }[];
}

export async function readPasskeys(): Promise<PasskeyFile> {
  return (await readJSON<PasskeyFile>(PATH)) ?? { userId: randomBytes(16).toString("base64url"), passkeys: [] };
}

export async function writePasskeys(file: PasskeyFile): Promise<void> {
  await writeJSON(PATH, file, { replace: true });
}

/** Whether the setup code is set (and long enough to be safe). */
export function setupCodeSet(): boolean {
  return (process.env.ADMIN_SETUP_CODE ?? "").length >= 16;
}

/** The setup code checked in constant time. */
export function setupCodeMatches(given: unknown): boolean {
  const want = process.env.ADMIN_SETUP_CODE ?? "";
  if (want.length < 16 || typeof given !== "string") return false;
  const a = Buffer.from(given.trim()), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The site's address for passkeys, from the request: its RP ID and origin.
 * Only this site's own addresses: mishmishah.com (and www), this deployment's
 * Vercel addresses, and localhost when not on Vercel. Null for any other.
 */
export function relyingParty(request: Request): { rpID: string; origin: string } | null {
  const url = new URL(request.url);
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host).toLowerCase();
  const proto = (request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")).split(",")[0].trim();
  const hostname = host.split(":")[0];
  const allowed = new Set(
    ["mishmishah.com", "www.mishmishah.com", process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
      .filter((h): h is string => !!h)
      .map((h) => h.toLowerCase()),
  );
  if (!process.env.VERCEL) allowed.add("localhost");
  if (!allowed.has(hostname)) return null;
  if (proto !== "https" && hostname !== "localhost") return null;
  return { rpID: hostname === "www.mishmishah.com" ? "mishmishah.com" : hostname, origin: `${proto}://${host}` };
}

export const RP_NAME = "Mishmishah admin";
