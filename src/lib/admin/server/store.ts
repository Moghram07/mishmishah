/**
 * The admin's private storage (the phone-fabric plan, round 3): photos, their
 * details, the passkeys. Server only.
 *
 *  - On Vercel: the private Vercel Blob store connected to this deployment's
 *    environment. Preview and Production each have their own store (the
 *    user's decision, 2026-12-27), so test uploads and unreleased code never
 *    touch live data. Nothing here names a store: the Blob SDK takes the one
 *    connected to the environment (`BLOB_STORE_ID` with the deployment's
 *    OIDC token, else `BLOB_READ_WRITE_TOKEN`), and Vercel refuses a store
 *    to an environment it is not connected to. A private blob's own URL does
 *    not open without the store's credentials, so nothing here has a public
 *    address; the app reads it and passes it on only to a signed-in admin.
 *  - On this machine (development, tests): a folder outside `public/`, never
 *    served (`.admin-store/`, or `ADMIN_LOCAL_STORE`).
 *  - On Vercel with no store connected: nothing; the admin says so.
 *
 * The first environment to use a store claims it (`admin/environment.json`);
 * any other is refused, so a store connected to two environments by mistake
 * shows up as an error instead of mixing their data.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { del, get, head, list, put } from "@vercel/blob";

export type StoreMode = "blob" | "local" | "none";

export function storeMode(): StoreMode {
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (!process.env.VERCEL) return "local";
  return "none";
}

/** The environment using the store: "production", "preview" or "development" on Vercel; "local" on this machine. */
export function storeEnvironment(): string {
  return process.env.VERCEL_ENV ?? (process.env.VERCEL ? "vercel" : "local");
}

/** A pathname inside the store: lower-case words, digits, dashes, dots and slashes; nothing that climbs out. */
export function safePath(p: string): string {
  if (!/^[a-z0-9][a-z0-9/_.-]{0,200}$/.test(p) || p.includes("..") || p.includes("//") || p.endsWith("/")) throw new Error(`not a store path: ${p}`);
  return p;
}

const TYPES: Record<string, string> = { jpg: "image/jpeg", heic: "image/heic", webp: "image/webp", json: "application/json" };
export const contentTypeOf = (p: string) => TYPES[p.split(".").pop() ?? ""] ?? "application/octet-stream";

const localRoot = () => path.resolve(process.env.ADMIN_LOCAL_STORE ?? path.join(process.cwd(), ".admin-store"));
const localFile = (p: string) => path.join(localRoot(), ...safePath(p).split("/"));

function noStore(): never {
  throw new Error("No private storage is connected: connect a private Blob store to the project in Vercel.");
}

/* ------------------------------------------------ the store's own calls */

async function rawRead(p: string): Promise<Uint8Array | null> {
  if (storeMode() === "local") {
    try { return new Uint8Array(await fs.readFile(localFile(p))); } catch { return null; }
  }
  const r = await get(safePath(p), { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return new Uint8Array(await new Response(r.stream).arrayBuffer());
}

async function rawWrite(p: string, bytes: Uint8Array, replace: boolean): Promise<void> {
  if (storeMode() === "local") {
    const f = localFile(p);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, bytes, { flag: replace ? "w" : "wx" });
    return;
  }
  await put(safePath(p), Buffer.from(bytes), { access: "private", contentType: contentTypeOf(p), addRandomSuffix: false, allowOverwrite: replace });
}

/* -------------------------------------------- one store, one environment */

const CLAIM = "admin/environment.json";
let claimed: Promise<void> | null = null;

async function claim(): Promise<void> {
  const mine = storeEnvironment();
  let raw = await rawRead(CLAIM);
  if (!raw) {
    try {
      await rawWrite(CLAIM, new TextEncoder().encode(JSON.stringify({ environment: mine, claimedAt: new Date().toISOString() })), false);
    } catch {
      /* claimed at the same moment by another request: read theirs */
    }
    raw = await rawRead(CLAIM);
  }
  let owner: unknown = null;
  try {
    owner = raw ? (JSON.parse(new TextDecoder().decode(raw)) as { environment?: unknown }).environment : null;
  } catch {
    owner = null;
  }
  if (owner !== mine) {
    throw new Error(
      `This private store belongs to "${String(owner)}", not "${mine}": each environment needs its own store (Vercel → Storage, connected to that environment only). If this store really is ${mine}'s, delete ${CLAIM} in it.`,
    );
  }
}

/** Every call starts here: the store is there and is this environment's. A refusal is not kept, so a fixed connection works at once. */
async function ready(): Promise<void> {
  if (storeMode() === "none") noStore();
  claimed ??= claim().catch((e: unknown) => {
    claimed = null;
    throw e;
  });
  await claimed;
}

/** What is wrong with the store, in words, or null when it is ready: for the admin's pages to say. */
export async function storeProblem(): Promise<string | null> {
  try {
    await ready();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** For tests: forget the claim checked (a new store). */
export function forgetClaim() {
  claimed = null;
}

/* ------------------------------------------------------------- the calls */

/** A file's bytes, or null when there is none. Always the latest: no cached copy. */
export async function readBytes(p: string): Promise<Uint8Array | null> {
  await ready();
  return rawRead(p);
}

/** A file as a stream, to pass on to a signed-in admin; null when there is none. */
export async function readStream(p: string): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string; size: number } | null> {
  await ready();
  if (storeMode() === "local") {
    const bytes = await rawRead(p);
    if (!bytes) return null;
    return { stream: new Response(new Blob([bytes as BlobPart])).body!, contentType: contentTypeOf(p), size: bytes.length };
  }
  const r = await get(safePath(p), { access: "private" });
  if (!r || r.statusCode !== 200) return null;
  return { stream: r.stream, contentType: r.blob.contentType, size: r.blob.size };
}

/** Writes a file. `replace` lets it overwrite one already there; without it, an existing file is an error. */
export async function writeBytes(p: string, bytes: Uint8Array, { replace = false } = {}): Promise<void> {
  await ready();
  await rawWrite(p, bytes, replace);
}

export async function readJSON<T>(p: string): Promise<T | null> {
  const bytes = await readBytes(p);
  return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as T) : null;
}

export async function writeJSON(p: string, value: unknown, opts: { replace?: boolean } = {}): Promise<void> {
  await writeBytes(p, new TextEncoder().encode(JSON.stringify(value, null, 1)), opts);
}

export async function remove(p: string): Promise<void> {
  await ready();
  if (storeMode() === "local") {
    await fs.rm(localFile(p), { force: true });
    return;
  }
  await del(safePath(p));
}

/**
 * A stored file's own address in the private store, or null (on this machine,
 * or when it cannot be read). It opens only with the store's credentials,
 * which only the site's server has: shown to the signed-in admin so that can
 * be checked from anywhere else.
 */
export async function storeUrl(p: string): Promise<string | null> {
  await ready();
  if (storeMode() === "local") return null;
  try {
    return (await head(safePath(p))).url;
  } catch {
    return null;
  }
}

/** The files under a folder ("photos/"), their pathnames and sizes. */
export async function listFiles(prefix: string): Promise<{ pathname: string; size: number }[]> {
  await ready();
  if (storeMode() === "local") {
    const dir = path.join(localRoot(), ...safePath(prefix.replace(/\/$/, "")).split("/"));
    try {
      const names = await fs.readdir(dir);
      return Promise.all(names.map(async (n) => ({ pathname: `${prefix.replace(/\/$/, "")}/${n}`, size: (await fs.stat(path.join(dir, n))).size })));
    } catch {
      return [];
    }
  }
  const out: { pathname: string; size: number }[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    for (const b of r.blobs) out.push({ pathname: b.pathname, size: b.size });
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}
