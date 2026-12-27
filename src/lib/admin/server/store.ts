/**
 * The admin's private storage (the phone-fabric plan, round 3): photos, their
 * details, the passkeys. Server only.
 *
 *  - On Vercel: a private Vercel Blob store connected to the project. A
 *    private blob's own URL does not open without the store's credentials, so
 *    nothing here has a public address; the app reads it and passes it on
 *    only to a signed-in admin.
 *  - On this machine (development, tests): a folder outside `public/`, never
 *    served (`.admin-store/`, or `ADMIN_LOCAL_STORE`).
 *  - On Vercel with no store connected: nothing; the admin says so.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { del, get, list, put } from "@vercel/blob";

export type StoreMode = "blob" | "local" | "none";

export function storeMode(): StoreMode {
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (!process.env.VERCEL) return "local";
  return "none";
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

/** A file's bytes, or null when there is none. Always the latest: no cached copy. */
export async function readBytes(p: string): Promise<Uint8Array | null> {
  const mode = storeMode();
  if (mode === "local") {
    try { return new Uint8Array(await fs.readFile(localFile(p))); } catch { return null; }
  }
  if (mode === "none") noStore();
  const r = await get(safePath(p), { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return new Uint8Array(await new Response(r.stream).arrayBuffer());
}

/** A file as a stream, to pass on to a signed-in admin; null when there is none. */
export async function readStream(p: string): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string; size: number } | null> {
  const mode = storeMode();
  if (mode === "local") {
    const bytes = await readBytes(p);
    if (!bytes) return null;
    return { stream: new Response(new Blob([bytes as BlobPart])).body!, contentType: contentTypeOf(p), size: bytes.length };
  }
  if (mode === "none") noStore();
  const r = await get(safePath(p), { access: "private" });
  if (!r || r.statusCode !== 200) return null;
  return { stream: r.stream, contentType: r.blob.contentType, size: r.blob.size };
}

/** Writes a file. `replace` lets it overwrite one already there; without it, an existing file is an error. */
export async function writeBytes(p: string, bytes: Uint8Array, { replace = false } = {}): Promise<void> {
  const mode = storeMode();
  if (mode === "local") {
    const f = localFile(p);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, bytes, { flag: replace ? "w" : "wx" });
    return;
  }
  if (mode === "none") noStore();
  await put(safePath(p), Buffer.from(bytes), { access: "private", contentType: contentTypeOf(p), addRandomSuffix: false, allowOverwrite: replace });
}

export async function readJSON<T>(p: string): Promise<T | null> {
  const bytes = await readBytes(p);
  return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as T) : null;
}

export async function writeJSON(p: string, value: unknown, opts: { replace?: boolean } = {}): Promise<void> {
  await writeBytes(p, new TextEncoder().encode(JSON.stringify(value, null, 1)), opts);
}

export async function remove(p: string): Promise<void> {
  const mode = storeMode();
  if (mode === "local") {
    await fs.rm(localFile(p), { force: true });
    return;
  }
  if (mode === "none") noStore();
  await del(safePath(p));
}

/** The files under a folder ("photos/"), their pathnames and sizes. */
export async function listFiles(prefix: string): Promise<{ pathname: string; size: number }[]> {
  const mode = storeMode();
  if (mode === "local") {
    const dir = path.join(localRoot(), ...safePath(prefix.replace(/\/$/, "")).split("/"));
    try {
      const names = await fs.readdir(dir);
      return Promise.all(names.map(async (n) => ({ pathname: `${prefix.replace(/\/$/, "")}/${n}`, size: (await fs.stat(path.join(dir, n))).size })));
    } catch {
      return [];
    }
  }
  if (mode === "none") noStore();
  const out: { pathname: string; size: number }[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    for (const b of r.blobs) out.push({ pathname: b.pathname, size: b.size });
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}
