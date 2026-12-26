/**
 * What survives of a photo when a phone hands it to a web page: its format,
 * the EXIF the camera wrote (the lens, the focal length the camera fit needs,
 * the turn, the date) and its colour profile's name. Read from the file's own
 * bytes, in the browser, for the private upload test page (`/lab/photo`); the
 * phone-fabric plan's round 1 (2026-12-26). Nothing is sent anywhere.
 */

export type PhotoFormat = "jpeg" | "heic" | "png" | "other";

export interface PhotoInfo {
  format: PhotoFormat;
  /** From the EXIF, when present. */
  make?: string;
  model?: string;
  lens?: string;
  /** The real focal length, mm. */
  focalMm?: number;
  /** The 35 mm equivalent, mm: what `camera.mjs` reads (tag 0xA405). */
  focal35?: number;
  /** The size the camera recorded, px (tags 0xA002, 0xA003). */
  exifWidth?: number;
  exifHeight?: number;
  /** 1 = upright; 6 = turned a quarter clockwise; … */
  orientation?: number;
  taken?: string;
  /** Whether a location was left in the photo (only whether: never what). */
  hasLocation: boolean;
  /** The colour profile's own name, e.g. "Display P3"; none means sRGB is assumed. */
  profile?: string;
  hasExif: boolean;
}

/** The format from the file's first bytes. */
export function formatOf(b: Uint8Array): PhotoFormat {
  if (b[0] === 0xff && b[1] === 0xd8) return "jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  const box = String.fromCharCode(...b.slice(4, 12));
  if (box.startsWith("ftyp") && /^(heic|heix|hevc|heim|heis|mif1|msf1|avif)$/.test(box.slice(4, 8))) return "heic";
  return "other";
}

/** A photo's details from its bytes (JPEG fully; HEIC and PNG by format only). */
export function readPhotoInfo(buffer: ArrayBuffer): PhotoInfo {
  const b = new Uint8Array(buffer);
  const info: PhotoInfo = { format: formatOf(b), hasLocation: false, hasExif: false };
  if (info.format !== "jpeg") return info;
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const marker = b[p + 1];
    if (marker === 0xd9 || marker === 0xda) break; // end, or the picture itself begins
    const len = (b[p + 2] << 8) | b[p + 3];
    const start = p + 4, end = p + 2 + len;
    if (end > b.length) break;
    const tag = String.fromCharCode(...b.slice(start, start + 12));
    if (marker === 0xe1 && tag.startsWith("Exif\0\0")) readExif(b.subarray(start + 6, end), info);
    if (marker === 0xe2 && tag === "ICC_PROFILE\0") {
      // a profile split over several APP2 segments: the first holds the tag table and, for Apple's, the name
      const name = profileName(b.subarray(start + 14, end));
      if (name && !info.profile) info.profile = name;
    }
    p = end;
  }
  return info;
}

/** The EXIF's TIFF block: IFD0, then its Exif and GPS sub-IFDs. */
function readExif(t: Uint8Array, info: PhotoInfo) {
  if (t.length < 8) return;
  const le = t[0] === 0x49 && t[1] === 0x49;
  const u16 = (o: number) => (o + 2 <= t.length ? (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]) : 0);
  const u32 = (o: number) => (o + 4 <= t.length ? (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16)) + t[o + 3] * 2 ** 24 : t[o] * 2 ** 24 + ((t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3])) : 0);
  const ascii = (o: number, n: number) => {
    let s = "";
    for (let i = 0; i < n && o + i < t.length && t[o + i]; i++) s += String.fromCharCode(t[o + i]);
    return s.trim();
  };
  /* each entry: tag, type, count, then the value (4 bytes) or where it lies */
  const entries = (ifd: number) => {
    const out = new Map<number, { type: number; count: number; at: number }>();
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + 12 * i;
      if (e + 12 > t.length) break;
      const type = u16(e + 2), count = u32(e + 4);
      const size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as Record<number, number>)[type] ?? 1;
      out.set(u16(e), { type, count, at: size * count > 4 ? u32(e + 8) : e + 8 });
    }
    return out;
  };
  const value = (v: { type: number; count: number; at: number } | undefined): number | string | undefined => {
    if (!v) return undefined;
    if (v.type === 2) return ascii(v.at, v.count);
    if (v.type === 3) return u16(v.at);
    if (v.type === 4) return u32(v.at);
    if (v.type === 5) { const d = u32(v.at + 4); return d ? u32(v.at) / d : undefined; }
    return undefined;
  };
  const ifd0 = entries(u32(4));
  info.hasExif = true;
  const str = (x: unknown) => (typeof x === "string" && x ? x : undefined);
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
  info.make = str(value(ifd0.get(0x010f)));
  info.model = str(value(ifd0.get(0x0110)));
  info.orientation = num(value(ifd0.get(0x0112)));
  const exifAt = num(value(ifd0.get(0x8769)));
  if (exifAt) {
    const ex = entries(exifAt);
    info.taken = str(value(ex.get(0x9003)));
    info.focalMm = num(value(ex.get(0x920a)));
    info.focal35 = num(value(ex.get(0xa405)));
    info.exifWidth = num(value(ex.get(0xa002)));
    info.exifHeight = num(value(ex.get(0xa003)));
    info.lens = str(value(ex.get(0xa434)));
  }
  info.hasLocation = ifd0.has(0x8825);
}

/** The ICC profile's description: a v2 'desc' (ASCII) or a v4 'mluc' (UTF-16, the first record). */
function profileName(icc: Uint8Array): string | undefined {
  if (icc.length < 132) return undefined;
  const u32 = (o: number) => icc[o] * 2 ** 24 + ((icc[o + 1] << 16) | (icc[o + 2] << 8) | icc[o + 3]);
  const n = u32(128);
  for (let i = 0; i < n && 132 + 12 * i + 12 <= icc.length; i++) {
    const e = 132 + 12 * i;
    if (String.fromCharCode(...icc.slice(e, e + 4)) !== "desc") continue;
    const at = u32(e + 4);
    if (at + 12 > icc.length) return undefined;
    const kind = String.fromCharCode(...icc.slice(at, at + 4));
    if (kind === "desc") {
      const len = u32(at + 8);
      let s = "";
      for (let k = 0; k < len - 1 && at + 12 + k < icc.length; k++) s += String.fromCharCode(icc[at + 12 + k]);
      return s.trim() || undefined;
    }
    if (kind === "mluc") {
      const size = u32(at + 20), off = u32(at + 24);
      let s = "";
      for (let k = 0; k + 1 < size && at + off + k + 1 < icc.length; k += 2) s += String.fromCharCode((icc[at + off + k] << 8) | icc[at + off + k + 1]);
      return s.trim() || undefined;
    }
  }
  return undefined;
}

/**
 * Whether the camera fit (`camera.mjs`) could use the photo: it needs the 35 mm
 * focal length, and the photo at the size the camera took it. Its focal length
 * in px is the 35 mm one over the 36 × 24 mm frame's diagonal (43.27 mm),
 * times the photo's own diagonal.
 */
export function cameraFit(info: PhotoInfo, width: number, height: number) {
  const fullSize = !(info.exifWidth && info.exifHeight) || Math.max(width, height) >= Math.max(info.exifWidth, info.exifHeight) - 1;
  const focalPx = info.focal35 ? (info.focal35 * Math.hypot(width, height)) / 43.27 : null;
  return { ok: !!focalPx && fullSize, focalPx, fullSize };
}
