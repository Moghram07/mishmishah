import { describe, expect, it } from "vitest";
import { cameraFit, formatOf, readPhotoInfo } from "./photoInfo";

/* A JPEG made to order: SOI, an APP1 EXIF (either byte order), an APP2 ICC profile named by a v4 'mluc', then the picture's start. */
function jpeg({ le = true, exif = true, icc = true } = {}) {
  const parts: number[][] = [[0xff, 0xd8]];
  if (exif) {
    const t: number[] = [];
    const u16 = (v: number) => (le ? [v & 255, v >> 8] : [v >> 8, v & 255]);
    const u32 = (v: number) => (le ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24] : [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]);
    const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0)).concat([0]);
    /* layout: header 8 | IFD0 at 8 (5 entries) | Exif IFD | data */
    const make = ascii("Apple"), model = ascii("iPhone 15 Pro"), lens = ascii("iPhone 15 Pro back camera 6.765mm f/1.78"), taken = ascii("2026:12:26 10:00:00");
    const ifd0 = 8, n0 = 5, exifIfd = ifd0 + 2 + 12 * n0 + 4, n1 = 6;
    let data = exifIfd + 2 + 12 * n1 + 4;
    const at = (bytes: number[]) => { const o = data; data += bytes.length; return o; };
    const makeAt = at(make), modelAt = at(model), lensAt = at(lens), takenAt = at(taken), focalAt = at([...u32(6765), ...u32(1000)]);
    const entry = (tag: number, type: number, count: number, value: number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value, ...Array(4 - value.length).fill(0)];
    t.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(ifd0));
    t.push(...u16(n0));
    t.push(...entry(0x010f, 2, make.length, u32(makeAt)));
    t.push(...entry(0x0110, 2, model.length, u32(modelAt)));
    t.push(...entry(0x0112, 3, 1, u16(6)));
    t.push(...entry(0x8769, 4, 1, u32(exifIfd)));
    t.push(...entry(0x8825, 4, 1, u32(0)));
    t.push(...u32(0));
    t.push(...u16(n1));
    t.push(...entry(0x9003, 2, taken.length, u32(takenAt)));
    t.push(...entry(0x920a, 5, 1, u32(focalAt)));
    t.push(...entry(0xa002, 4, 1, u32(4032)));
    t.push(...entry(0xa003, 4, 1, u32(3024)));
    t.push(...entry(0xa405, 3, 1, u16(24)));
    t.push(...entry(0xa434, 2, lens.length, u32(lensAt)));
    t.push(...u32(0));
    t.push(...make, ...model, ...lens, ...taken, ...u32(6765), ...u32(1000));
    const body = [...ascii("Exif"), 0, ...t];
    parts.push([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]);
  }
  if (icc) {
    const be32 = (v: number) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255];
    const name = [..."Display P3"].flatMap((c) => [0, c.charCodeAt(0)]);
    const mluc = [..."mluc"].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], be32(1), be32(12), [0x65, 0x6e, 0x55, 0x53], be32(name.length), be32(28), name);
    const profile = Array(128).fill(0).concat(be32(1), [..."desc"].map((c) => c.charCodeAt(0)), be32(144), be32(mluc.length), mluc);
    const body = [..."ICC_PROFILE"].map((c) => c.charCodeAt(0)).concat([0, 1, 1], profile);
    parts.push([0xff, 0xe2, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]);
  }
  parts.push([0xff, 0xda, 0, 2]);
  return new Uint8Array(parts.flat()).buffer;
}

describe("what of a photo survives the phone's upload (the upload test page)", () => {
  it("reads the camera, the lens, the focal lengths, the turn, the date, the size and the colour profile, in either byte order", () => {
    for (const le of [true, false]) {
      const info = readPhotoInfo(jpeg({ le }));
      expect(info).toMatchObject({
        format: "jpeg",
        hasExif: true,
        make: "Apple",
        model: "iPhone 15 Pro",
        lens: "iPhone 15 Pro back camera 6.765mm f/1.78",
        focal35: 24,
        exifWidth: 4032,
        exifHeight: 3024,
        orientation: 6,
        taken: "2026:12:26 10:00:00",
        hasLocation: true,
        profile: "Display P3",
      });
      expect(info.focalMm).toBeCloseTo(6.765, 6);
    }
  });

  it("says plainly when nothing of the camera's data arrived", () => {
    const info = readPhotoInfo(jpeg({ exif: false, icc: false }));
    expect(info).toMatchObject({ format: "jpeg", hasExif: false, hasLocation: false });
    expect(info.focal35).toBeUndefined();
    expect(info.profile).toBeUndefined();
    expect(cameraFit(info, 4032, 3024)).toMatchObject({ ok: false, focalPx: null });
  });

  it("tells a HEIC and a PNG from a JPEG by their first bytes", () => {
    const heic = new Uint8Array([0, 0, 0, 24, ...[..."ftypheic"].map((c) => c.charCodeAt(0))]);
    expect(formatOf(heic)).toBe("heic");
    expect(formatOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))).toBe("png");
    expect(formatOf(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(readPhotoInfo(heic.buffer)).toMatchObject({ format: "heic", hasExif: false });
  });

  it("gives the camera fit the focal length in px as camera.mjs reads it, only for a photo at its full size", () => {
    const info = readPhotoInfo(jpeg());
    const full = cameraFit(info, 3024, 4032);
    expect(full.ok).toBe(true);
    expect(full.focalPx!).toBeCloseTo((24 * Math.hypot(3024, 4032)) / 43.27, 6);
    // shrunk on the way: the focal length is still there, but the photo is not the camera's
    expect(cameraFit(info, 1512, 2016)).toMatchObject({ ok: false, fullSize: false });
  });
});
