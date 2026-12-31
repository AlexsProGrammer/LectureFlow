import { readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { Media, Quiz } from "@lectureflow/shared";
import { config } from "../src/config.js";
import { db } from "../src/db/index.js";
import { media } from "../src/db/schema.js";
import { redis } from "../src/plugins/redis.js";
import { deleteUnusedMedia } from "../src/services/media.js";
import { startTestApp, type TestApp } from "./helpers.js";
import { choice } from "./quizData.js";

type User = Awaited<ReturnType<TestApp["createUser"]>>;

let t: TestApp;
let user: User;

beforeAll(async () => {
  // Emptied, not removed: the app has created it already.
  for (const file of readdirSync(config.UPLOAD_DIR)) rmSync(path.join(config.UPLOAD_DIR, file), { force: true });
  t = await startTestApp();
  user = await t.createUser("media-user");
});
afterAll(() => t.close());

const files = () => readdirSync(config.UPLOAD_DIR).sort();
const stored = (image: Media) => readFileSync(path.join(config.UPLOAD_DIR, path.basename(image.url)));

async function upload(data: Buffer, name = "image.png", type = "image/png", by = user) {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(data)], { type }), name);
  const res = await fetch(`${t.url}/api/media`, { method: "POST", headers: by.headers, body: form });
  return { status: res.status, body: (await res.json()) as Media & { error?: { code: string } } };
}

const plain = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#08f" } });

/** A valid PNG of a few bytes that claims a huge size. */
function bomb(width: number, height: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc(1000))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("uploads", () => {
  it("rewrites a large phone photo as WebP without its metadata", async () => {
    const [width, height] = [3000, 2000];
    const photo = await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 92 })
      .withExif({ IFD0: { Model: "SecretPhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "48/1 12/1 0/1" } })
      // Held upright: the pixels are stored sideways.
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect(photo.length).toBeGreaterThan(5 * 1024 * 1024);
    expect((await sharp(photo).metadata()).exif).toBeDefined();

    const { status, body } = await upload(photo, "IMG_1.jpg", "image/jpeg");
    expect(status).toBe(201);
    expect(body.url).toMatch(/^\/uploads\/[0-9a-f-]{36}\.webp$/);
    expect(body).toMatchObject({ width: 2000, height: 3000 });
    const result = await sharp(stored(body)).metadata();
    expect(result).toMatchObject({ format: "webp", width: 2000, height: 3000 });
    expect(result.exif).toBeUndefined();
    expect(stored(body).includes("SecretPhone")).toBe(false);
  });

  it("serves the result sandboxed, cached for a year and without a login", async () => {
    const { body } = await upload(await plain(3, 2).png().toBuffer());
    const res = await fetch(`${t.url}${body.url}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("x-ratelimit-limit")).toBeNull();
  });

  it("keeps the animation of a GIF", async () => {
    const frames = Buffer.alloc(10 * 30 * 3);
    frames.fill(255, 0, 10 * 10 * 3);
    frames.fill(128, 10 * 20 * 3);
    const gif = await sharp(frames, { raw: { width: 10, height: 30, channels: 3, pageHeight: 10 } }).gif().toBuffer();
    const { body } = await upload(gif, "a.gif", "image/gif");
    expect(body).toMatchObject({ width: 10, height: 10 });
    expect((await sharp(stored(body)).metadata()).pages).toBe(3);
  });

  it("rejects everything else and leaves no file behind", async () => {
    const before = files();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>';
    const png = await plain(100, 100).png().toBuffer();
    const attempts: [string, Buffer][] = [
      ["page.png", Buffer.from("<!doctype html><script>alert(1)</script>")],
      ["drawing.svg", Buffer.from(svg)],
      ["drawing.png", Buffer.from(svg)],
      ["program.png", Buffer.concat([Buffer.from("MZ"), randomBytes(2000)])],
      ["cut.png", png.subarray(0, png.length - 40)],
      ["photo.tiff", await plain(2, 2).tiff().toBuffer()],
      ["bomb.png", bomb(50_000, 50_000)],
    ];
    for (const [name, data] of attempts) {
      const { status, body } = await upload(data, name);
      expect(status, name).toBe(400);
      expect(body.error?.code, name).toBe("INVALID_IMAGE");
    }
    const large = await upload(Buffer.concat([png, Buffer.alloc(11 * 1024 * 1024)]));
    expect(large.status).toBe(413);
    expect(large.body.error?.code).toBe("PAYLOAD_TOO_LARGE");
    expect(files()).toEqual(before);
  });

  it("limits the uploads of one user", async () => {
    const eager = await t.createUser("media-eager");
    const png = await plain(1, 1).png().toBuffer();
    await redis.set(`rl:upload:${eager.id}`, 30, "EX", 600);
    expect((await upload(png, "x.png", "image/png", eager)).status).toBe(429);
    expect((await upload(png)).status).toBe(201);
  });

  it("needs a login", async () => {
    const res = await t.app.inject({ method: "POST", url: "/api/media", headers: { origin: config.PUBLIC_URL } });
    expect(res.statusCode).toBe(401);
  });
});

describe("cleanup", () => {
  it("removes old images that no question uses, and only those", async () => {
    const png = await plain(2, 2).png().toBuffer();
    const [used, unused, fresh] = [(await upload(png)).body, (await upload(png)).body, (await upload(png)).body];
    const res = await t.app.inject({
      method: "POST",
      url: "/api/quizzes",
      headers: user.headers,
      payload: { title: "Pictures", questions: [{ ...choice("Q"), mediaId: used.id }] },
    });
    expect(res.json<Quiz>().questions[0].media).toEqual(used);
    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    for (const image of [used, unused]) {
      await db.update(media).set({ createdAt: yesterday }).where(eq(media.id, image.id));
    }

    await deleteUnusedMedia();

    const left = files();
    expect(left).toContain(path.basename(used.url));
    expect(left).toContain(path.basename(fresh.url));
    expect(left).not.toContain(path.basename(unused.url));
    const rows = (await db.select({ id: media.id }).from(media)).map((row) => row.id);
    expect(rows).toContain(used.id);
    expect(rows).not.toContain(unused.id);
  });
});
