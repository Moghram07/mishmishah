/**
 * The private admin (the phone-fabric plan, round 3): the location taken out
 * of a photo without touching its picture, the signed session, the site's
 * own addresses for passkeys, and every admin API refusing a signed-out
 * caller, including a stored photo's own address; and (round 4) a photo's
 * run, a step a call: a bad photo answered at the first step, the questions
 * it takes, one call at a time, and its files going with the photo.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { findLocation, scrubLocation, storedSize } from "./stripLocation";
import { readPhotoInfo } from "@/lib/lab/photoInfo";

/* ------------------------------------------------- a made-up camera photo */

/** A TIFF block: IFD0 with Make, Orientation and the GPS pointer; a GPS IFD with a latitude. */
function tiff(le: boolean): number[] {
  const out: number[] = [];
  const u16 = (v: number) => (le ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff]);
  const u32 = (v: number) => (le ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24] : [v >>> 24, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]);
  const entry = (tag: number, type: number, count: number, value: number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value, ...Array(4 - value.length).fill(0)];
  // header (8) | IFD0: 2 + 3*12 + 4 = 42 → 50 | "Apple\0" at 50 (6) → 56 | GPS IFD at 56: 2 + 2*12 + 4 = 30 → 86 | 3 rationals at 86 (24) → 110
  out.push(...(le ? [0x49, 0x49, 0x2a, 0] : [0x4d, 0x4d, 0, 0x2a]), ...u32(8));
  out.push(...u16(3));
  out.push(...entry(0x010f, 2, 6, u32(50))); // Make
  out.push(...entry(0x0112, 3, 1, u16(6))); // Orientation = 6
  out.push(...entry(0x8825, 4, 1, u32(56))); // GPS IFD
  out.push(...u32(0));
  out.push(...[..."Apple"].map((c) => c.charCodeAt(0)), 0);
  out.push(...u16(2));
  out.push(...entry(0x0001, 2, 2, [0x4e, 0])); // GPSLatitudeRef "N"
  out.push(...entry(0x0002, 5, 3, u32(86))); // GPSLatitude
  out.push(...u32(0));
  for (const [n, d] of [[24, 1], [42, 1], [3105, 100]]) out.push(...u32(n), ...u32(d));
  return out;
}

const seg = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const XMP =
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description exif:GPSLatitude="24,42.5N" photoshop:City="Riyadh" xmp:CreatorTool="17.2">' +
  "<Iptc4xmpCore:Location>Olaya</Iptc4xmpCore:Location><dc:title>cloth</dc:title></rdf:Description></rdf:RDF></x:xmpmeta>";
const PICTURE = Array.from({ length: 64 }, (_, i) => (i * 37 + 11) & 0xff);

function photo(le: boolean, withXmp = true): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe1, [...ascii("Exif"), 0, 0, ...tiff(le)]),
    ...(withXmp ? seg(0xe1, [...ascii("http://ns.adobe.com/xap/1.0/"), 0, ...ascii(XMP)]) : []),
    ...seg(0xc0, [8, 3024 >> 8, 3024 & 0xff, 4032 >> 8, 4032 & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
    ...seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0]),
    ...PICTURE,
    0xff, 0xd9,
  ]);
}
const pictureOf = (b: Uint8Array) => Array.from(b.slice(b.length - 2 - PICTURE.length, b.length - 2));
const text = (b: Uint8Array) => String.fromCharCode(...b);

describe("the location taken out of a photo", () => {
  for (const le of [true, false]) {
    it(`${le ? "little" : "big"}-endian EXIF: the GPS goes, the length, the picture and the rest stay`, () => {
      const before = photo(le, false);
      expect(findLocation(before)).toEqual(["EXIF GPS"]);
      expect(readPhotoInfo(before.slice().buffer).hasLocation).toBe(true);
      const { bytes, removed } = scrubLocation(before);
      expect(removed).toEqual(["EXIF GPS (2 fields)"]);
      expect(bytes.length).toBe(before.length);
      expect(findLocation(bytes)).toEqual([]);
      expect(pictureOf(bytes)).toEqual(PICTURE);
      expect(storedSize(bytes)).toEqual({ width: 4032, height: 3024 });
      const info = readPhotoInfo(bytes.slice().buffer);
      expect(info.hasLocation).toBe(false);
      expect(info.make).toBe("Apple");
      expect(info.orientation).toBe(6);
      // the original is not changed
      expect(findLocation(before)).toEqual(["EXIF GPS"]);
    });
  }

  it("XMP: every place field is blanked, attribute or element, any prefix; the others stay", () => {
    const before = photo(true);
    expect(findLocation(before)).toEqual(["EXIF GPS", "XMP place"]);
    const { bytes, removed } = scrubLocation(before);
    expect(removed).toEqual(["EXIF GPS (2 fields)", "XMP place (3 fields)"]);
    expect(bytes.length).toBe(before.length);
    const t = text(bytes);
    for (const gone of ["GPSLatitude", "24,42.5N", "Riyadh", "Olaya", "Location"]) expect(t).not.toContain(gone);
    for (const kept of ['xmp:CreatorTool="17.2"', "<dc:title>cloth</dc:title>", "</x:xmpmeta>"]) expect(t).toContain(kept);
    expect(findLocation(bytes)).toEqual([]);
    expect(pictureOf(bytes)).toEqual(PICTURE);
  });

  it("a photo with no location comes back byte for byte, and a second pass changes nothing", () => {
    const clean = scrubLocation(photo(false)).bytes;
    const again = scrubLocation(clean);
    expect(again.removed).toEqual([]);
    expect(Array.from(again.bytes)).toEqual(Array.from(clean));
  });
});

/* ------------------------------------------- the session and the addresses */

let store = "";
const ENV = { ...process.env };
beforeAll(() => {
  store = mkdtempSync(path.join(tmpdir(), "mm-admin-"));
  process.env.ADMIN_LOCAL_STORE = store;
  delete process.env.VERCEL;
  delete process.env.BLOB_STORE_ID;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SETUP_CODE = "a-long-test-setup-code-0123";
});
afterAll(() => {
  process.env = ENV;
  rmSync(store, { recursive: true, force: true });
});

const req = (url: string, init: RequestInit & { cookie?: string; origin?: string | null } = {}) => {
  const headers = new Headers(init.headers);
  headers.set("host", new URL(url).host);
  if (init.origin !== null && init.method && init.method !== "GET") headers.set("origin", init.origin ?? new URL(url).origin);
  if (init.cookie) headers.set("cookie", init.cookie);
  return new Request(url, { ...init, headers });
};

describe("the session", () => {
  it("a sealed value opens only unchanged and unexpired", async () => {
    const { seal, unseal } = await import("./server/session");
    const v = await seal({ k: "x", e: Date.now() + 60_000 });
    expect(await unseal(v)).toMatchObject({ k: "x" });
    const [body, mac] = v.split(".");
    const forged = Buffer.from(JSON.stringify({ k: "session", c: "someone", e: Date.now() + 60_000 })).toString("base64url");
    expect(await unseal(`${forged}.${mac}`)).toBeNull();
    expect(await unseal(`${body}.${mac.slice(0, -2)}AA`)).toBeNull();
    expect(await unseal(await seal({ k: "x", e: Date.now() - 1 }))).toBeNull();
    expect(await unseal("")).toBeNull();
    expect(await unseal("nonsense")).toBeNull();
  });

  it("a session whose passkey is off the list is no session", async () => {
    const { sessionCookieValue, sessionFrom } = await import("./server/session");
    expect(await sessionFrom(await sessionCookieValue("not-a-passkey"))).toBeNull();
  });

  it("passkeys belong to this site's own addresses only, over https (localhost aside)", async () => {
    const { relyingParty } = await import("./server/passkeys");
    const rp = (url: string, h: Record<string, string> = {}) => relyingParty(new Request(url, { headers: h }));
    expect(rp("https://mishmishah.com/api")).toEqual({ rpID: "mishmishah.com", origin: "https://mishmishah.com" });
    expect(rp("https://www.mishmishah.com/api")).toEqual({ rpID: "mishmishah.com", origin: "https://www.mishmishah.com" });
    expect(rp("http://localhost:3100/api")).toEqual({ rpID: "localhost", origin: "http://localhost:3100" });
    expect(rp("http://mishmishah.com/api")).toBeNull();
    expect(rp("https://evil.example/api")).toBeNull();
    expect(rp("https://mishmishah.com.evil.example/api")).toBeNull();
    expect(rp("https://mishmishah.com/api", { "x-forwarded-host": "evil.example" })).toBeNull();
    process.env.VERCEL = "1";
    process.env.VERCEL_URL = "mishmishah-abc123.vercel.app";
    try {
      expect(rp("http://localhost:3000/api")).toBeNull();
      expect(rp("https://mishmishah-abc123.vercel.app/api")?.rpID).toBe("mishmishah-abc123.vercel.app");
      expect(rp("https://mishmishah-other.vercel.app/api")).toBeNull();
    } finally {
      delete process.env.VERCEL;
      delete process.env.VERCEL_URL;
    }
  });

  it("a change from another site is refused before anything else", async () => {
    const { requireAdmin, sameOrigin } = await import("./server/session");
    expect(sameOrigin(req("http://localhost:3100/api/admin/photos"))).toBe(true);
    expect(sameOrigin(req("http://localhost:3100/api/admin/photos", { method: "POST" }))).toBe(true);
    expect(sameOrigin(req("http://localhost:3100/api/admin/photos", { method: "POST", origin: "https://evil.example" }))).toBe(false);
    expect(sameOrigin(req("http://localhost:3100/api/admin/photos", { method: "POST", origin: null }))).toBe(false);
    const r = await requireAdmin(req("http://localhost:3100/api/admin/photos", { method: "DELETE", origin: "https://evil.example" }));
    expect(r.refused?.status).toBe(403);
  });
});

/* -------------------------------------------- signed out, everything refuses */

const ID = "0b6f7c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e";
const BASE = "http://localhost:3100";

async function routes() {
  const params = { params: Promise.resolve({ id: ID }) };
  const [regO, regV, signO, signV, signOut, passkeys, upload, local, finish, photos, photo, file, preview, run, runImage] = await Promise.all([
    import("@/app/api/admin/auth/register/options/route"),
    import("@/app/api/admin/auth/register/verify/route"),
    import("@/app/api/admin/auth/sign-in/options/route"),
    import("@/app/api/admin/auth/sign-in/verify/route"),
    import("@/app/api/admin/auth/sign-out/route"),
    import("@/app/api/admin/passkeys/route"),
    import("@/app/api/admin/upload/route"),
    import("@/app/api/admin/upload/local/route"),
    import("@/app/api/admin/photos/finish/route"),
    import("@/app/api/admin/photos/route"),
    import("@/app/api/admin/photos/[id]/route"),
    import("@/app/api/admin/photos/[id]/file/route"),
    import("@/app/api/admin/photos/[id]/preview/route"),
    import("@/app/api/admin/photos/[id]/run/route"),
    import("@/app/api/admin/photos/[id]/run/[image]/route"),
  ]);
  const image = (name: string) => ({ params: Promise.resolve({ id: ID, image: name }) });
  const json = JSON.stringify({ pathname: `photos/${ID}.jpg`, type: "local.start" });
  return [
    ["POST /api/admin/auth/register/options (no setup code)", () => regO.POST(req(`${BASE}/api/admin/auth/register/options`, { method: "POST", body: "{}" }))],
    ["POST /api/admin/auth/register/options (wrong setup code)", () => regO.POST(req(`${BASE}/api/admin/auth/register/options`, { method: "POST", body: JSON.stringify({ setupCode: "a-long-test-setup-code-0124" }) }))],
    ["POST /api/admin/auth/register/verify", () => regV.POST(req(`${BASE}/api/admin/auth/register/verify`, { method: "POST", body: "{}" }))],
    ["POST /api/admin/auth/sign-in/verify (no challenge)", () => signV.POST(req(`${BASE}/api/admin/auth/sign-in/verify`, { method: "POST", body: "{}" }))],
    ["POST /api/admin/auth/sign-out", () => signOut.POST(req(`${BASE}/api/admin/auth/sign-out`, { method: "POST" }))],
    ["GET /api/admin/passkeys", () => passkeys.GET(req(`${BASE}/api/admin/passkeys`))],
    ["DELETE /api/admin/passkeys", () => passkeys.DELETE(req(`${BASE}/api/admin/passkeys?id=x`, { method: "DELETE" }))],
    ["POST /api/admin/upload", () => upload.POST(req(`${BASE}/api/admin/upload`, { method: "POST", body: json }))],
    ["PUT /api/admin/upload/local", () => local.PUT(req(`${BASE}/api/admin/upload/local?t=x`, { method: "PUT", body: "x" }))],
    ["POST /api/admin/photos/finish", () => finish.POST(req(`${BASE}/api/admin/photos/finish`, { method: "POST", body: json }))],
    ["GET /api/admin/photos", () => photos.GET(req(`${BASE}/api/admin/photos`))],
    ["GET /api/admin/photos/<id>", () => photo.GET(req(`${BASE}/api/admin/photos/${ID}`), params)],
    ["DELETE /api/admin/photos/<id>", () => photo.DELETE(req(`${BASE}/api/admin/photos/${ID}`, { method: "DELETE" }), params)],
    ["GET /api/admin/photos/<id>/file", () => file.GET(req(`${BASE}/api/admin/photos/${ID}/file`), params)],
    ["GET /api/admin/photos/<id>/preview", () => preview.GET(req(`${BASE}/api/admin/photos/${ID}/preview`), params)],
    ["GET /api/admin/photos/<id>/run", () => run.GET(req(`${BASE}/api/admin/photos/${ID}/run`), params)],
    ["POST /api/admin/photos/<id>/run (a step)", () => run.POST(req(`${BASE}/api/admin/photos/${ID}/run`, { method: "POST", body: JSON.stringify({ action: "step" }) }), params)],
    ["POST /api/admin/photos/<id>/run (a nudge)", () => run.POST(req(`${BASE}/api/admin/photos/${ID}/run`, { method: "POST", body: JSON.stringify({ action: "nudge", nudge: { warm: 1, light: 0 } }) }), params)],
    ["GET /api/admin/photos/<id>/run/tile", () => runImage.GET(req(`${BASE}/api/admin/photos/${ID}/run/tile`), image("tile"))],
    ["GET /api/admin/photos/<id>/run/photo", () => runImage.GET(req(`${BASE}/api/admin/photos/${ID}/run/photo`), image("photo"))],
    ["POST /api/admin/auth/sign-in/options", () => signO.POST(req(`${BASE}/api/admin/auth/sign-in/options`, { method: "POST" }))],
  ] as const;
}

describe("signed out, the admin's API refuses", () => {
  it("every route, with no cookie or a forged one; a stored photo's address too, until signed in", async () => {
    const store_ = await import("./server/store");
    const { writePasskeys } = await import("./server/passkeys");
    const { sessionCookieValue, SESSION_COOKIE } = await import("./server/session");
    // a stored photo and a passkey, as after a real upload and setup
    const bytes = scrubLocation(photo(true)).bytes;
    await store_.writeBytes(`photos/${ID}.jpg`, bytes);
    await store_.writeJSON(`photos/${ID}.json`, { id: ID, file: `photos/${ID}.jpg`, format: "jpeg", bytes: bytes.length, width: 4032, height: 3024, location: { inPhoto: false, removedIn: null, what: [] }, preview: null, uploadedAt: new Date().toISOString() });
    await writePasskeys({ userId: "dGVzdA", passkeys: [{ id: "pk1", publicKey: "AA", counter: 0, name: "iPhone", rpID: "localhost", createdAt: new Date().toISOString() }] });

    const forged = `${SESSION_COOKIE}=${Buffer.from(JSON.stringify({ k: "session", c: "pk1", e: Date.now() + 3600e3 })).toString("base64url")}.AAAA`;
    const statuses: Record<string, number> = {};
    for (const [name, call] of await routes()) {
      const res = await call();
      statuses[name] = res.status;
      expect(res.headers.get("cache-control") ?? "", name).toMatch(/no-store/);
    }
    for (const [name, status] of Object.entries(statuses)) {
      if (name.startsWith("POST /api/admin/auth/sign-in/options")) expect(status, name).toBe(200); // the door: a fresh challenge, nothing private
      else if (name.startsWith("POST /api/admin/auth/sign-in/verify")) expect(status, name).toBe(400); // no challenge: nothing to check
      else expect(status, name).toBe(401);
    }
    // a forged session cookie is no better than none
    const { GET } = await import("@/app/api/admin/photos/[id]/file/route");
    const params = { params: Promise.resolve({ id: ID }) };
    expect((await GET(req(`${BASE}/api/admin/photos/${ID}/file`, { cookie: forged }), params)).status).toBe(401);
    // signed in, the same address opens, with the photo's exact bytes, never cached
    const real = `${SESSION_COOKIE}=${encodeURIComponent(await sessionCookieValue("pk1"))}`;
    const ok = await GET(req(`${BASE}/api/admin/photos/${ID}/file`, { cookie: real }), params);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toMatch(/private, no-store/);
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(bytes);
    // and the local store is a folder outside public/, never served
    expect(path.relative(path.resolve("public"), store).startsWith("..")).toBe(true);
  });
});

describe("an upload, signed in, as the add page makes it", () => {
  const upload = async (bytes: Uint8Array, name: string, removedInBrowser: string[]) => {
    const { sessionCookieValue, SESSION_COOKIE } = await import("./server/session");
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(await sessionCookieValue("pk1"))}`;
    const [start, local, finish] = await Promise.all([
      import("@/app/api/admin/upload/route"),
      import("@/app/api/admin/upload/local/route"),
      import("@/app/api/admin/photos/finish/route"),
    ]);
    const pathname = `photos/${crypto.randomUUID()}.${name}`;
    const s = await start.POST(req(`${BASE}/api/admin/upload`, { method: "POST", cookie, body: JSON.stringify({ type: "local.start", pathname }) }));
    expect(s.status).toBe(200);
    const { url } = (await s.json()) as { url: string };
    const put = await local.PUT(req(`${BASE}${url}`, { method: "PUT", cookie, body: bytes as BodyInit }));
    expect(put.status).toBe(200);
    // the same address again: never over a stored file
    expect((await local.PUT(req(`${BASE}${url}`, { method: "PUT", cookie, body: bytes as BodyInit }))).status).toBe(409);
    const f = await finish.POST(req(`${BASE}/api/admin/photos/finish`, { method: "POST", cookie, body: JSON.stringify({ pathname, removedInBrowser, picked: { bytes: bytes.length, width: 4032, height: 3024, name: "IMG.jpg", via: "files" } }) }));
    return { pathname, status: f.status, data: (await f.json()) as { meta?: import("./server/photos").PhotoMeta; error?: string } };
  };

  it("cleaned in the browser: stored whole, its size and the camera's recorded, the browser credited", async () => {
    const clean = scrubLocation(photo(true));
    const r = await upload(clean.bytes, "jpg", clean.removed);
    expect(r.status).toBe(200);
    const m = r.data.meta!;
    expect(m).toMatchObject({ format: "jpeg", bytes: clean.bytes.length, width: 4032, height: 3024, orientation: 6, make: "Apple", location: { inPhoto: true, removedIn: "browser" } });
    expect(m.file).toBe(r.pathname);
    const store_ = await import("./server/store");
    expect(Array.from((await store_.readBytes(m.file))!)).toEqual(Array.from(clean.bytes));
  });

  it("not cleaned in the browser: taken out on the server, the original replaced", async () => {
    const raw = photo(false);
    const r = await upload(raw, "jpg", []);
    expect(r.status).toBe(200);
    const m = r.data.meta!;
    expect(m.location).toEqual({ inPhoto: true, removedIn: "server", what: ["EXIF GPS (2 fields)", "XMP place (3 fields)"] });
    expect(m.file).not.toBe(r.pathname);
    const store_ = await import("./server/store");
    expect(await store_.readBytes(r.pathname)).toBeNull(); // the original, with its location, is gone
    const kept = (await store_.readBytes(m.file))!;
    expect(kept.length).toBe(raw.length);
    expect(findLocation(kept)).toEqual([]);
  });

  it("a file that is not what its name says is refused and deleted", async () => {
    const r = await upload(scrubLocation(photo(true)).bytes, "heic", []);
    expect(r.status).toBe(415);
    const store_ = await import("./server/store");
    expect(await store_.readBytes(r.pathname)).toBeNull();
  });
});

describe("a photo's run, signed in, a step a call (round 4)", () => {
  /** cloth with a print and no card, as a real JPEG: the run must turn it down at its first step */
  const noCard = async () => {
    const { default: sharp } = await import("sharp");
    const w = 1600, h = 1200, data = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dot = Math.hypot((x % 160) - 80, ((y + Math.floor(x / 160) * 20) % 140) - 70) < 18;
        const o = (y * w + x) * 3;
        data[o] = dot ? 120 : 210; data[o + 1] = dot ? 80 : 180; data[o + 2] = dot ? 60 : 120;
      }
    return new Uint8Array(await sharp(data, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92 }).toBuffer());
  };
  const stored = async (id: string, bytes: Uint8Array) => {
    const store_ = await import("./server/store");
    await store_.writeBytes(`photos/${id}.jpg`, bytes);
    await store_.writeJSON(`photos/${id}.json`, { id, file: `photos/${id}.jpg`, format: "jpeg", bytes: bytes.length, width: 1600, height: 1200, location: { inPhoto: false, removedIn: null, what: [] }, preview: null, uploadedAt: new Date().toISOString() });
  };
  type View = import("./server/runs").RunView;
  const api = async () => {
    const { sessionCookieValue, SESSION_COOKIE } = await import("./server/session");
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(await sessionCookieValue("pk1"))}`;
    const [run, runImage, photo] = await Promise.all([
      import("@/app/api/admin/photos/[id]/run/route"),
      import("@/app/api/admin/photos/[id]/run/[image]/route"),
      import("@/app/api/admin/photos/[id]/route"),
    ]);
    const call = async (id: string, body?: object) => {
      const params = { params: Promise.resolve({ id }) };
      const url = `${BASE}/api/admin/photos/${id}/run`;
      const res = body ? await run.POST(req(url, { method: "POST", cookie, body: JSON.stringify(body) }), params) : await run.GET(req(url, { cookie }), params);
      expect(res.headers.get("cache-control") ?? "").toMatch(/no-store/);
      return { status: res.status, ...((await res.json()) as { run?: View; error?: string }) };
    };
    const imageOf = (id: string, name: string) => runImage.GET(req(`${BASE}/api/admin/photos/${id}/run/${name}`, { cookie }), { params: Promise.resolve({ id, image: name }) });
    const remove = (id: string) => photo.DELETE(req(`${BASE}/api/admin/photos/${id}`, { method: "DELETE", cookie }), { params: Promise.resolve({ id }) });
    return { call, imageOf, remove };
  };

  it("a photo with no card is answered at the first step, in seconds, in both languages; the rest never runs", async () => {
    const { writePasskeys } = await import("./server/passkeys");
    await writePasskeys({ userId: "dGVzdA", passkeys: [{ id: "pk1", publicKey: "AA", counter: 0, name: "iPhone", rpID: "localhost", createdAt: new Date().toISOString() }] });
    const id = crypto.randomUUID();
    await stored(id, await noCard());
    const { call, imageOf } = await api();
    const before = await call(id);
    expect(before.status).toBe(200);
    expect(before.run).toMatchObject({ verdict: "running", next: "check", length: "down", canTurn: false, tile: null, nudge: { warm: 0, light: 0 } });
    expect(before.run!.steps.map((s) => `${s.name}:${s.state}`)).toEqual(["check", "lattice", "windows", "camera", "repeat", "tile"].map((n) => `${n}:waiting`));

    const t0 = Date.now();
    const after = await call(id, { action: "step" });
    expect(after.status).toBe(200);
    expect(Date.now() - t0).toBeLessThan(20_000);
    const v = after.run!;
    expect(v).toMatchObject({ verdict: "retake", next: null, canTurn: false, tile: null, failed: null, busy: null });
    expect(v.notes.map((n) => n.code)).toEqual(["noCard"]);
    expect(v.notes[0].ar).toContain("البطاقة");
    expect(v.steps.map((s) => s.state)).toEqual(["stopped", "waiting", "waiting", "waiting", "waiting", "waiting"]);
    expect(v.calls.map((c) => c.step)).toEqual(["check"]);
    expect(v.steps[0].ms).toBe(v.calls[0].ms);
    // nothing more to run: another call changes nothing
    const again = await call(id, { action: "step" });
    expect(again.status).toBe(200);
    expect(again.run!.calls).toEqual(v.calls);
    // no tile: nothing to nudge, nothing to show
    expect((await call(id, { action: "nudge", nudge: { warm: 1, light: 0 } })).status).toBe(409);
    expect((await imageOf(id, "tile")).status).toBe(404);
    expect((await imageOf(id, "photo")).status).toBe(404);
  });

  it("asks only what it can use: the width's way is down or across; a nudge needs a tile; an unknown action, address or image is refused", async () => {
    const id = crypto.randomUUID();
    await stored(id, await noCard());
    const { call, imageOf } = await api();
    expect((await call(id, { action: "length", length: "sideways" })).status).toBe(400);
    const turned = await call(id, { action: "length", length: "across" });
    expect(turned.status).toBe(200);
    expect(turned.run).toMatchObject({ length: "across", next: "check" }); // before the first step: the run simply starts that way
    expect((await call(id, { action: "run-everything" })).status).toBe(400);
    expect((await call(id, {})).status).toBe(400);
    expect((await call(id, { action: "nudge", nudge: { warm: 1, light: 0 } })).status).toBe(409);
    expect((await call("not-a-photo-id", { action: "step" })).status).toBe(404);
    expect((await call(crypto.randomUUID(), { action: "step" })).status).toBe(404); // a good address with no photo
    expect((await imageOf(id, "original")).status).toBe(404);
    expect((await imageOf(id, "../photos/x")).status).toBe(404);
  });

  it("four taps where the finder missed the card: the run starts again from its first step with them; taps that aren't four points on the photo are refused (round 5)", async () => {
    const id = crypto.randomUUID();
    await stored(id, await noCard());
    const { call } = await api();
    expect((await call(id, { action: "step" })).run!.notes.map((n) => n.code)).toEqual(["noCard"]);
    const three = [[400, 300], [1200, 300], [1200, 800]];
    for (const taps of [three, [...three, [400, "800"]], [...three, [400, 5000]], [...three, [-1, 800]], [...three, [400, 800], [500, 900]], "four", null])
      expect((await call(id, { action: "taps", taps })).status, JSON.stringify(taps)).toBe(400);
    const tapped = await call(id, { action: "taps", taps: [...three, [400, 800]] });
    expect(tapped.status).toBe(200);
    expect(tapped.run).toMatchObject({ verdict: "running", next: "check", calls: [], tile: null });
    const v = (await call(id, { action: "step" })).run!;
    expect(v.verdict).toBe("retake");
    expect(v.notes.map((n) => n.code)).toEqual(["tapsMissed"]);
    expect(v.notes[0].ar).toContain("اللمسات");
  });

  it("runs a stage a call, every step once and in order: the quick checks, the windows, then the camera to the tile (round 5)", async () => {
    const { STAGES, RUN_STEPS } = await import("./server/runs");
    expect(STAGES.flat()).toEqual(RUN_STEPS);
    expect(STAGES.map((s) => s.join(" "))).toEqual(["check lattice", "windows", "camera repeat tile"]);
  });

  it("a photo the server can't read is turned down at the first step, with what to change on the iPhone", async () => {
    const id = crypto.randomUUID();
    await stored(id, scrubLocation(photo(true)).bytes); // the made-up photo: JPEG markers round a picture that isn't one
    const { call } = await api();
    const v = (await call(id, { action: "step" })).run!;
    expect(v.verdict).toBe("retake");
    expect(v.notes.map((n) => n.code)).toEqual(["unreadable"]);
    expect(v.notes[0].en).toMatch(/Most Compatible/);
  });

  it("one call at a time: a step at work is waited for; a mark left by a call that died is taken over", async () => {
    const id = crypto.randomUUID();
    await stored(id, await noCard());
    const { call } = await api();
    await call(id); // nothing stored yet: a GET doesn't make the run
    const store_ = await import("./server/store");
    expect(await store_.readJSON(`runs/${id}.json`)).toBeNull();
    const { newRun } = await import("../../../tools/fabric-import/auto.mjs");
    const rec = (busy: { step: string; since: number }) => ({ id, run: newRun(), busy, endedAt: null, failed: null, calls: [], tile: null, view: null, nudge: { warm: 0, light: 0 }, updatedAt: new Date().toISOString() });
    await store_.writeJSON(`runs/${id}.json`, rec({ step: "check", since: Date.now() - 1000 }), { replace: true });
    const busy = await call(id, { action: "step" });
    expect(busy.status).toBe(409);
    expect(busy.run!.steps[0].state).toBe("running");
    expect((await call(id, { action: "length", length: "across" })).status).toBe(409);
    await store_.writeJSON(`runs/${id}.json`, rec({ step: "check", since: Date.now() - 400_000 }), { replace: true });
    const took = await call(id, { action: "step" });
    expect(took.status).toBe(200);
    expect(took.run!.verdict).toBe("retake");
  });

  it("deleting the photo deletes its run too", async () => {
    const id = crypto.randomUUID();
    await stored(id, await noCard());
    const { call, remove } = await api();
    await call(id, { action: "step" });
    const store_ = await import("./server/store");
    expect(await store_.readJSON(`runs/${id}.json`)).not.toBeNull();
    for (const name of ["tile", "photo"]) await store_.writeBytes(`runs/${id}-${name}.webp`, new Uint8Array([1, 2, 3]), { replace: true });
    expect((await remove(id)).status).toBe(200);
    expect(await store_.readJSON(`runs/${id}.json`)).toBeNull();
    for (const name of ["tile", "photo"]) expect(await store_.readBytes(`runs/${id}-${name}.webp`)).toBeNull();
    expect((await call(id)).status).toBe(404);
  });
});

describe("signing out", () => {
  it("ends that session on the server, not only in the browser; the other devices' stay; a new sign-in works", async () => {
    const { sessionCookieValue, sessionFrom, SESSION_COOKIE } = await import("./server/session");
    const { POST } = await import("@/app/api/admin/auth/sign-out/route");
    const value = await sessionCookieValue("pk1");
    const phone = await sessionCookieValue("pk1"); // the same passkey's session on another device
    expect(await sessionFrom(value)).toMatchObject({ credentialId: "pk1" });
    const out = await POST(req(`${BASE}/api/admin/auth/sign-out`, { method: "POST", cookie: `${SESSION_COOKIE}=${encodeURIComponent(value)}` }));
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toMatch(/^__Host-mm-admin=; Path=\/; Max-Age=0; HttpOnly; Secure; SameSite=Strict$/);
    expect(await sessionFrom(value)).toBeNull(); // a kept copy of the cookie opens nothing now
    expect(await sessionFrom(phone)).toMatchObject({ credentialId: "pk1" });
    expect(await sessionFrom(await sessionCookieValue("pk1"))).toMatchObject({ credentialId: "pk1" });
  });
});

describe("two passkeys for each address", () => {
  it("a third at the same address is refused, even with the setup code; another address has room for its own two", async () => {
    const { writePasskeys } = await import("./server/passkeys");
    const { POST } = await import("@/app/api/admin/auth/register/options/route");
    const now = new Date().toISOString();
    const pk = (id: string, rpID: string) => ({ id, publicKey: "AA", counter: 0, name: id, rpID, createdAt: now });
    const code = JSON.stringify({ setupCode: "a-long-test-setup-code-0123" });
    await writePasskeys({ userId: "dGVzdA", passkeys: [pk("a", "localhost"), pk("b", "localhost")] });
    expect((await POST(req(`${BASE}/api/admin/auth/register/options`, { method: "POST", body: code }))).status).toBe(409);
    await writePasskeys({ userId: "dGVzdA", passkeys: [pk("a", "mishmishah-git-phone-fabric.vercel.app"), pk("b", "mishmishah-git-phone-fabric.vercel.app")] });
    const ok = await POST(req(`${BASE}/api/admin/auth/register/options`, { method: "POST", body: code }));
    expect(ok.status).toBe(200);
    const opts = (await ok.json()) as { rp: { id: string }; excludeCredentials: unknown[]; authenticatorSelection: object };
    expect(opts.rp.id).toBe("localhost");
    expect(opts.excludeCredentials).toEqual([]);
    expect(opts.authenticatorSelection).toMatchObject({ residentKey: "required", userVerification: "required" });
    expect(ok.headers.get("set-cookie")).toMatch(/^__Host-mm-challenge=[^;]+; Path=\/; Max-Age=300; HttpOnly; Secure; SameSite=Strict$/);
  });
});

describe("the user's changes before the push (2026-12-27)", () => {
  it("the session key comes only from ADMIN_SESSION_SECRET on Vercel: without it no one signs in, and nothing is kept in the store", async () => {
    const { forgetKey, seal, sessionKeyReady } = await import("./server/session");
    const { POST } = await import("@/app/api/admin/auth/sign-in/options/route");
    process.env.VERCEL = "1";
    forgetKey();
    try {
      for (const secret of [undefined, "too-short-for-a-key"]) {
        if (secret) process.env.ADMIN_SESSION_SECRET = secret;
        else delete process.env.ADMIN_SESSION_SECRET;
        forgetKey();
        expect(sessionKeyReady()).toBe(false);
        await expect(seal({ e: Date.now() + 1000 })).rejects.toThrow(/ADMIN_SESSION_SECRET/);
        expect((await POST(req(`${BASE}/api/admin/auth/sign-in/options`, { method: "POST" }))).status).toBe(503);
      }
      process.env.ADMIN_SESSION_SECRET = "x".repeat(40);
      forgetKey();
      expect(sessionKeyReady()).toBe(true);
      const a = await seal({ e: Date.now() + 1000 });
      forgetKey();
      expect(await seal({ e: JSON.parse(Buffer.from(a.split(".")[0], "base64url").toString()).e })).toBe(a); // the same key every time: the secret's
    } finally {
      delete process.env.VERCEL;
      delete process.env.ADMIN_SESSION_SECRET;
      forgetKey();
    }
    const { readdirSync, existsSync } = await import("node:fs");
    expect(existsSync(path.join(store, "admin", "secret.json"))).toBe(false);
    expect(readdirSync(path.join(store, "admin")).sort()).toEqual(["environment.json", "passkeys.json"]);
  });

  it("setup closes itself: without ADMIN_SETUP_CODE the page is not there and an old code opens nothing", async () => {
    const { default: SetupPage } = await import("@/app/admin/setup/page");
    const { POST } = await import("@/app/api/admin/auth/register/options/route");
    const code = process.env.ADMIN_SETUP_CODE!;
    delete process.env.ADMIN_SETUP_CODE;
    try {
      await expect(SetupPage()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
      const r = await POST(req(`${BASE}/api/admin/auth/register/options`, { method: "POST", body: JSON.stringify({ setupCode: code }) }));
      expect(r.status).toBe(401);
    } finally {
      process.env.ADMIN_SETUP_CODE = code;
    }
    await expect(SetupPage()).resolves.toBeTruthy(); // with the code set, the form
  });

  it("one store, one environment: a store another environment claimed is refused, with the reason", async () => {
    const { forgetClaim, readJSON, storeProblem, storeUrl } = await import("./server/store");
    const { readFileSync, writeFileSync } = await import("node:fs");
    const file = path.join(store, "admin", "environment.json");
    expect(JSON.parse(readFileSync(file, "utf8")).environment).toBe("local");
    const mine = readFileSync(file);
    writeFileSync(file, JSON.stringify({ environment: "production", claimedAt: new Date().toISOString() }));
    forgetClaim();
    try {
      expect(await storeProblem()).toMatch(/belongs to "production", not "local"/);
      await expect(readJSON("admin/passkeys.json")).rejects.toThrow(/belongs to "production"/);
    } finally {
      writeFileSync(file, mine);
      forgetClaim();
    }
    expect(await storeProblem()).toBeNull();
    expect(await storeUrl("admin/passkeys.json")).toBeNull(); // on this machine there is no storage address to show
  });
});
