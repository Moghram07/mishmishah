/**
 * The admin's photos (the phone-fabric plan, round 3): taken in after the
 * phone's direct upload, checked for location again, described, listed.
 * Server only.
 */
import sharp from "sharp";
import { formatOf, readPhotoInfo } from "@/lib/lab/photoInfo";
import { findLocation, scrubLocation, storedSize } from "@/lib/admin/stripLocation";
import { listFiles, readBytes, readJSON, remove, storeUrl, writeBytes, writeJSON } from "./store";

export const PHOTO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** What the phone may upload: photos/<uuid>.jpg or .heic, nothing else. */
export const UPLOAD_PATH = /^photos\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(jpg|heic)$/;
export const UPLOAD_TYPES = ["image/jpeg", "image/heic", "image/heif"];
export const MAX_UPLOAD_BYTES = 40 * 1024 * 1024;

export interface PhotoMeta {
  id: string;
  /** the stored original's pathname */
  file: string;
  format: "jpeg" | "heic";
  bytes: number;
  /** as stored, before any EXIF turn */
  width: number | null;
  height: number | null;
  orientation?: number;
  /** the size the camera recorded in the EXIF, when it did */
  exifWidth?: number;
  exifHeight?: number;
  focal35?: number;
  focalMm?: number;
  make?: string;
  model?: string;
  profile?: string;
  taken?: string;
  location: { inPhoto: boolean; removedIn: "browser" | "server" | null; what: string[] };
  picked?: { bytes?: number; width?: number; height?: number; name?: string; via?: string };
  preview: string | null;
  /** the original's own address in the private store (Vercel only): it opens only with the store's credentials */
  storeUrl?: string;
  uploadedAt: string;
}

const metaPath = (id: string) => `photos/${id}.json`;
const previewPath = (id: string) => `previews/${id}.webp`;

export async function readMeta(id: string): Promise<PhotoMeta | null> {
  return PHOTO_ID.test(id) ? readJSON<PhotoMeta>(metaPath(id)) : null;
}

export async function listPhotos(): Promise<PhotoMeta[]> {
  const files = await listFiles("photos/");
  const metas = await Promise.all(files.filter((f) => f.pathname.endsWith(".json")).map((f) => readJSON<PhotoMeta>(f.pathname)));
  return metas.filter((m): m is PhotoMeta => !!m).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export async function deletePhoto(id: string): Promise<boolean> {
  const meta = await readMeta(id);
  if (!meta) return false;
  await Promise.all([remove(meta.file), meta.preview ? remove(meta.preview) : null, remove(metaPath(id))]);
  return true;
}

const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);

/**
 * A photo the phone has just uploaded, taken in: read back from the store,
 * checked again for any location (taken out and the original replaced if the
 * browser left any; deleted if it cannot be), described, given a preview.
 */
export async function ingest(pathname: string, given: { removedInBrowser?: unknown; picked?: Record<string, unknown> }): Promise<{ meta?: PhotoMeta; error?: string; status?: number }> {
  const m = UPLOAD_PATH.exec(pathname);
  if (!m) return { error: "not an upload", status: 400 };
  const [, id, ext] = m;
  if (await readMeta(id)) return { error: "already taken in", status: 409 };
  let bytes = await readBytes(pathname);
  if (!bytes) return { error: "no such upload", status: 404 };
  let file = pathname;
  let removedIn: PhotoMeta["location"]["removedIn"] = null;
  const browser = Array.isArray(given.removedInBrowser) ? given.removedInBrowser.filter((x): x is string => typeof x === "string").slice(0, 10) : [];
  let what = browser;
  if (browser.length) removedIn = "browser";
  const left = findLocation(bytes);
  if (left.length) {
    /* the browser left some: taken out here, and the original replaced */
    const clean = scrubLocation(bytes);
    if (findLocation(clean.bytes).length) {
      await remove(pathname);
      return { error: "the location could not be taken out of this photo, so it was deleted", status: 422 };
    }
    file = `photos/${id}-c.${ext}`;
    await writeBytes(file, clean.bytes);
    await remove(pathname);
    bytes = clean.bytes;
    removedIn = "server";
    what = clean.removed;
  }
  const format: PhotoMeta["format"] = ext === "jpg" ? "jpeg" : "heic";
  if (formatOf(bytes) !== format) {
    await remove(file);
    return { error: "the file is not the kind its name says", status: 415 };
  }
  const info = readPhotoInfo(bytes.slice().buffer);
  const size = storedSize(bytes);
  let preview: string | null = null;
  try {
    /* a small copy to look at: turned upright, sRGB, no metadata at all (sharp writes none unless asked) */
    const small = await sharp(Buffer.from(bytes)).rotate().resize({ width: 1200, height: 1200, fit: "inside" }).webp({ quality: 80 }).toBuffer();
    await writeBytes(previewPath(id), new Uint8Array(small), { replace: true });
    preview = previewPath(id);
  } catch {
    preview = null; // HEIC (HEVC) is beyond the server's decoder: no preview, the original is kept
  }
  const p = given.picked ?? {};
  const url = await storeUrl(file);
  const meta: PhotoMeta = {
    id,
    file,
    format,
    bytes: bytes.length,
    width: size?.width ?? null,
    height: size?.height ?? null,
    orientation: info.orientation,
    exifWidth: info.exifWidth,
    exifHeight: info.exifHeight,
    focal35: info.focal35,
    focalMm: info.focalMm,
    make: info.make,
    model: info.model,
    profile: info.profile,
    taken: info.taken,
    location: { inPhoto: removedIn !== null, removedIn, what },
    picked: { bytes: num(p.bytes), width: num(p.width), height: num(p.height), name: str(p.name, 80), via: str(p.via, 10) },
    preview,
    ...(url ? { storeUrl: url } : {}),
    uploadedAt: new Date().toISOString(),
  };
  await writeJSON(metaPath(id), meta);
  return { meta };
}
