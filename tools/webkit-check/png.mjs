/*
  Just enough PNG reading to look for black boxes, with no dependency: a
  screenshot is 8-bit RGB(A), non-interlaced — inflate its IDAT, undo the
  row filters, and count pure-black pixels and where they are.
*/
import { inflateSync } from "node:zlib";

function decode(buf) {
  let p = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString("ascii", p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    p += 12 + len;
  }
  const ch = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * ch;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[y * stride + x - ch] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= ch && y > 0 ? out[(y - 1) * stride + x - ch] : 0;
      let v = row[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  return { width, height, ch, data: out };
}

export const PNG = {
  decode,
  /**
   * Solid black blocks: every `size`×`size` square, on a 4-pixel grid, that
   * is pure black throughout. A layer Safari fails to paint is a solid
   * rectangle; black text — the default 404's — is strokes, and never fills
   * a square this size.
   */
  blackBlocks(buf, size = 24) {
    const { width, height, ch, data } = decode(buf);
    const W = width + 1;
    const sum = new Uint32Array(W * (height + 1));
    for (let y = 0; y < height; y++) {
      let row = 0;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * ch;
        row += data[i] < 6 && data[i + 1] < 6 && data[i + 2] < 6 ? 1 : 0;
        sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
      }
    }
    let count = 0;
    const box = [Infinity, Infinity, -1, -1];
    for (let y = 0; y + size <= height; y += 4) {
      for (let x = 0; x + size <= width; x += 4) {
        const s = sum[(y + size) * W + x + size] - sum[y * W + x + size] - sum[(y + size) * W + x] + sum[y * W + x];
        if (s === size * size) {
          count++;
          box[0] = Math.min(box[0], x);
          box[1] = Math.min(box[1], y);
          box[2] = Math.max(box[2], x + size);
          box[3] = Math.max(box[3], y + size);
        }
      }
    }
    return { count, box };
  },
  /** Pure-black pixels (every channel under 6) — no page here is ever that black — and the box round them. */
  blackBox(buf) {
    const { width, height, ch, data } = decode(buf);
    let count = 0;
    const box = [Infinity, Infinity, -1, -1];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * ch;
        if (data[i] < 6 && data[i + 1] < 6 && data[i + 2] < 6) {
          count++;
          box[0] = Math.min(box[0], x);
          box[1] = Math.min(box[1], y);
          box[2] = Math.max(box[2], x);
          box[3] = Math.max(box[3], y);
        }
      }
    }
    return { count, box };
  },
};
