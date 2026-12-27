/**
 * Who is signed in to the admin (the phone-fabric plan, round 3). Server only.
 *
 * Signing in is a passkey (Face ID on the iPhone, Windows Hello on the
 * laptop; see `passkeys.ts`). It sets one cookie: HttpOnly (no script can read
 * it), Secure, SameSite=Strict (another site cannot send it), signed with a
 * key only the server holds, for 12 hours. A passkey taken off the list ends
 * every session it opened, at the next request. Signing out ends that one
 * session on the server too, not only in the browser: a kept copy of the
 * cookie opens nothing after it, and other devices stay signed in.
 *
 * The key: `ADMIN_SESSION_SECRET`, set in each Vercel environment (at least
 * 32 characters; the user's decision, 2026-12-27: never kept in the store).
 * On Vercel without it, no one can sign in. On this machine (development,
 * tests) a key made at random for the run stands in, kept nowhere. Changing
 * the secret signs everyone out.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { readPasskeys } from "./passkeys";

export const SESSION_COOKIE = "__Host-mm-admin";
export const CHALLENGE_COOKIE = "__Host-mm-challenge";
export const SESSION_HOURS = 12;

let cachedKey: Buffer | null = null;

/** Whether sessions can be signed here: the secret is set (on Vercel), or this is this machine. */
export function sessionKeyReady(): boolean {
  return (process.env.ADMIN_SESSION_SECRET ?? "").length >= 32 || !process.env.VERCEL;
}

async function key(): Promise<Buffer> {
  if (cachedKey) return cachedKey;
  const env = process.env.ADMIN_SESSION_SECRET ?? "";
  if (env.length >= 32) return (cachedKey = Buffer.from(env, "utf8"));
  if (process.env.VERCEL) throw new Error("ADMIN_SESSION_SECRET is not set (at least 32 characters) in this Vercel environment");
  return (cachedKey = randomBytes(32)); // this machine only: for this run, kept nowhere
}

/** `payload` signed: base64url(JSON).base64url(HMAC-SHA256). */
export async function seal(payload: object): Promise<string> {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", await key()).update(body).digest("base64url");
  return `${body}.${mac}`;
}

/** The payload of a sealed value, if its signature holds and it has not expired (`e`, ms); else null. */
export async function unseal<T extends { e: number }>(value: string | undefined | null): Promise<T | null> {
  if (!value || value.length > 4096) return null;
  const dot = value.indexOf(".");
  if (dot <= 0) return null;
  const body = value.slice(0, dot), mac = Buffer.from(value.slice(dot + 1), "base64url");
  const want = createHmac("sha256", await key()).update(body).digest();
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
    return typeof p.e === "number" && p.e > Date.now() ? p : null;
  } catch {
    return null;
  }
}

export interface AdminSession {
  /** The passkey that opened it. */
  credentialId: string;
  name: string;
  expires: number;
  /** this session's own random id: signing out lists it as ended */
  nonce?: string;
}

/** The session behind a cookie value, if it is valid and its passkey is still on the list. */
export async function sessionFrom(value: string | undefined | null): Promise<AdminSession | null> {
  const p = await unseal<{ k: "session"; c: string; e: number; n?: string }>(value);
  if (!p || p.k !== "session" || !p.n) return null;
  const file = await readPasskeys();
  const pk = file.passkeys.find((x) => x.id === p.c);
  if (!pk || file.ended?.some((x) => x.n === p.n)) return null;
  return { credentialId: pk.id, name: pk.name, expires: p.e, nonce: p.n };
}

/** The signed-in admin, for pages (server components). */
export async function currentAdmin(): Promise<AdminSession | null> {
  try {
    return await sessionFrom((await cookies()).get(SESSION_COOKIE)?.value);
  } catch {
    return null;
  }
}

/** A Set-Cookie header: HttpOnly, Secure, SameSite=Strict, the whole site, `maxAgeSeconds` (0 deletes it). */
export function cookieHeader(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Strict`;
}

export async function sessionCookieValue(credentialId: string): Promise<string> {
  return seal({ k: "session", c: credentialId, e: Date.now() + SESSION_HOURS * 3600 * 1000, n: randomBytes(12).toString("base64url") });
}

/* ----------------------------------------------------------------- routes */

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...NO_STORE, ...headers } });
}

/** The same site only: a change must come from this site's own pages (the Origin header), never another's. */
export function sameOrigin(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Every admin API route starts with this: the session, or the refusal to send back (401 signed out, 403 from another site). */
export async function requireAdmin(request: Request): Promise<{ admin: AdminSession; refused?: undefined } | { admin?: undefined; refused: Response }> {
  if (!sameOrigin(request)) return { refused: json({ error: "forbidden" }, 403) };
  const value = request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  let admin: AdminSession | null = null;
  try {
    admin = await sessionFrom(value ? decodeURIComponent(value) : null);
  } catch {
    admin = null;
  }
  return admin ? { admin } : { refused: json({ error: "signed out" }, 401) };
}

/** The challenge a passkey must sign, carried in a short-lived signed cookie between the two steps. */
export async function challengeCookie(challenge: string, purpose: "register" | "signin"): Promise<string> {
  return seal({ k: "challenge", ch: challenge, p: purpose, e: Date.now() + 5 * 60 * 1000 });
}

export async function readChallenge(request: Request, purpose: "register" | "signin"): Promise<string | null> {
  const value = request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${CHALLENGE_COOKIE}=`))?.slice(CHALLENGE_COOKIE.length + 1);
  const p = await unseal<{ k: string; ch: string; p: string; e: number }>(value ? decodeURIComponent(value) : null);
  return p && p.k === "challenge" && p.p === purpose ? p.ch : null;
}

/** For tests: forget the cached key (a new store, a new key). */
export function forgetKey() {
  cachedKey = null;
}
