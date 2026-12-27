/**
 * Where a photo was taken, taken out of it (the phone-fabric plan, round 3,
 * 2026-12-27; the user's rule: no photo is stored with its location).
 *
 * Done on the file's own bytes, in place: the picture is never decoded or
 * re-encoded, and the file keeps its exact length, so every offset inside it
 * (the EXIF's, a HEIC's boxes, a JPEG's second image for HDR) still holds.
 * It runs in the browser before the upload, and on the server again after it.
 *
 *  - EXIF (JPEG's APP1, HEIC's Exif item, and any second image's): the GPS
 *    block is zeroed and its pointer taken out of the first IFD. The rest of
 *    the EXIF stays: the focal length the camera fit needs, the turn, the date.
 *  - XMP (JPEG's APP1, HEIC's mime item): every GPS field, and the city,
 *    region, country and place fields, is overwritten with spaces, which XML
 *    reads as nothing.
 */

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const GPS_TAG = 0x8825;

/** Positions of every TIFF block introduced by "Exif\0\0" (then "II*\0" or "MM\0*"). */
function exifBlocks(b: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i + 10 <= b.length; i++) {
    if (b[i] !== 0x45 || b[i + 1] !== 0x78 || b[i + 2] !== 0x69 || b[i + 3] !== 0x66 || b[i + 4] !== 0 || b[i + 5] !== 0) continue;
    const t = i + 6;
    const ii = b[t] === 0x49 && b[t + 1] === 0x49 && b[t + 2] === 0x2a && b[t + 3] === 0;
    const mm = b[t] === 0x4d && b[t + 1] === 0x4d && b[t + 2] === 0 && b[t + 3] === 0x2a;
    if (ii || mm) out.push(t);
  }
  return out;
}

interface Tiff {
  u16: (o: number) => number;
  u32: (o: number) => number;
  w16: (o: number, v: number) => void;
  ifd0: number;
  n: number;
  gpsEntry: number;
}

/** The first IFD of the TIFF block at `t`, checked to lie within the file; null if it does not parse. */
function openTiff(b: Uint8Array, t: number): Tiff | null {
  const le = b[t] === 0x49;
  const u16 = (o: number) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o: number) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000 : b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
  const w16 = (o: number, v: number) => {
    if (le) { b[o] = v & 0xff; b[o + 1] = v >> 8; } else { b[o] = v >> 8; b[o + 1] = v & 0xff; }
  };
  const ifd0 = t + u32(t + 4);
  if (ifd0 + 2 > b.length) return null;
  const n = u16(ifd0);
  if (n < 1 || n > 1000 || ifd0 + 2 + 12 * n + 4 > b.length) return null;
  let gpsEntry = -1;
  for (let k = 0; k < n; k++) if (u16(ifd0 + 2 + 12 * k) === GPS_TAG) gpsEntry = k;
  return { u16, u32, w16, ifd0, n, gpsEntry };
}

/** Takes the GPS block out of the TIFF block at `t`, in place. Returns how many GPS fields it held, or -1 if it had none. */
function scrubTiff(b: Uint8Array, t: number): number {
  const tf = openTiff(b, t);
  if (!tf || tf.gpsEntry < 0) return -1;
  const { u16, u32, w16, ifd0, n, gpsEntry } = tf;
  const at = ifd0 + 2 + 12 * gpsEntry;
  const gps = t + u32(at + 8);
  let fields = 0;
  if (gps + 2 <= b.length) {
    const m = u16(gps);
    if (m <= 200 && gps + 2 + 12 * m + 4 <= b.length) {
      fields = m;
      for (let k = 0; k < m; k++) {
        const e = gps + 2 + 12 * k;
        const size = (TYPE_SIZE[u16(e + 2)] ?? 1) * u32(e + 4);
        if (size > 4) {
          const off = t + u32(e + 8);
          if (off >= t && off + size <= b.length) b.fill(0, off, off + size);
        }
      }
      b.fill(0, gps, gps + 2 + 12 * m + 4);
    }
  }
  /* the pointer out of the first IFD: the entries after it, and the next-IFD offset, move up one entry */
  const tail = ifd0 + 2 + 12 * n + 4;
  b.copyWithin(at, at + 12, tail);
  b.fill(0, tail - 12, tail);
  w16(ifd0, n - 1);
  return fields;
}

/* XMP: the fields that say where (any namespace prefix) */
const PLACE = "GPS[A-Za-z]*|City|State|Country|CountryCode|CountryName|Location|LocationCreated|LocationShown|Sublocation|ProvinceState|WorldRegion";
const ATTRIBUTE = new RegExp(`\\s[A-Za-z][\\w.-]*:(?:${PLACE})\\s*=\\s*("[^"]*"|'[^']*')`, "g");
const ELEMENT = new RegExp(`<([A-Za-z][\\w.-]*:(?:${PLACE}))\\b[^>]*?(?:/>|>[\\s\\S]*?</\\1\\s*>)`, "g");

/** Every XMP packet's span: from "<x:xmpmeta" to the end of "</x:xmpmeta>". */
function xmpPackets(b: Uint8Array): [number, number][] {
  const open = [0x3c, 0x78, 0x3a, 0x78, 0x6d, 0x70, 0x6d, 0x65, 0x74, 0x61]; // <x:xmpmeta
  const close = [0x3c, 0x2f, 0x78, 0x3a, 0x78, 0x6d, 0x70, 0x6d, 0x65, 0x74, 0x61, 0x3e]; // </x:xmpmeta>
  const find = (sig: number[], from: number) => {
    outer: for (let i = from; i + sig.length <= b.length; i++) {
      for (let k = 0; k < sig.length; k++) if (b[i + k] !== sig[k]) continue outer;
      return i;
    }
    return -1;
  };
  const out: [number, number][] = [];
  for (let s = find(open, 0); s >= 0; s = find(open, s + 1)) {
    const e = find(close, s);
    if (e < 0) break;
    out.push([s, e + close.length]);
  }
  return out;
}

/** The place fields in an XMP packet, as spans of the file to blank. */
function xmpPlaces(b: Uint8Array, s: number, e: number): [number, number][] {
  let text = "";
  for (let i = s; i < e; i++) text += String.fromCharCode(b[i]); // one char a byte: positions stay the file's
  const spans: [number, number][] = [];
  for (const re of [ELEMENT, ATTRIBUTE]) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const from = re === ATTRIBUTE ? m.index + 1 : m.index; // keep the space before an attribute
      spans.push([s + from, s + m.index + m[0].length]);
    }
  }
  return spans;
}

export interface ScrubResult {
  /** The photo without its location: a copy, the same length as the original. */
  bytes: Uint8Array;
  /** What was taken out, in words; empty when the photo had no location. */
  removed: string[];
}

/** The photo with every location in it taken out (see the top). The original is not changed. */
export function scrubLocation(input: Uint8Array): ScrubResult {
  const b = input.slice();
  const removed: string[] = [];
  for (const t of exifBlocks(b)) {
    const fields = scrubTiff(b, t);
    if (fields >= 0) removed.push(`EXIF GPS (${fields} fields)`);
  }
  for (const [s, e] of xmpPackets(b)) {
    const spans = xmpPlaces(b, s, e);
    for (const [from, to] of spans) b.fill(0x20, from, to);
    if (spans.length) removed.push(`XMP place (${spans.length} fields)`);
  }
  return { bytes: b, removed };
}

/** What location is left in a photo, in words; empty when there is none. */
export function findLocation(b: Uint8Array): string[] {
  const found: string[] = [];
  for (const t of exifBlocks(b)) {
    const tf = openTiff(b, t);
    if (tf && tf.gpsEntry >= 0) found.push("EXIF GPS");
  }
  for (const [s, e] of xmpPackets(b)) if (xmpPlaces(b, s, e).length) found.push("XMP place");
  return found;
}

/**
 * The picture's own size in pixels, as stored (before any EXIF turn): a JPEG's
 * first frame header; a HEIC's largest image extent (its full picture, not a
 * tile). Null when it cannot be read.
 */
export function storedSize(b: Uint8Array): { width: number; height: number } | null {
  if (b[0] === 0xff && b[1] === 0xd8) {
    let p = 2;
    while (p + 9 < b.length && b[p] === 0xff) {
      const marker = b[p + 1];
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { p += 2; continue; }
      const len = (b[p + 2] << 8) | b[p + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: (b[p + 5] << 8) | b[p + 6], width: (b[p + 7] << 8) | b[p + 8] };
      }
      if (marker === 0xda || marker === 0xd9) return null;
      p += 2 + len;
    }
    return null;
  }
  /* HEIC: 'ispe' boxes (size, "ispe", version and flags, width, height); the largest is the whole picture */
  let best: { width: number; height: number } | null = null;
  const limit = Math.min(b.length - 16, 1 << 20);
  for (let i = 4; i < limit; i++) {
    if (b[i] !== 0x69 || b[i + 1] !== 0x73 || b[i + 2] !== 0x70 || b[i + 3] !== 0x65) continue;
    const u32 = (o: number) => b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
    if (u32(i - 4) !== 20) continue;
    const width = u32(i + 8), height = u32(i + 12);
    if (width > 0 && height > 0 && width < 100000 && height < 100000 && (!best || width * height > best.width * best.height)) best = { width, height };
  }
  return best;
}
