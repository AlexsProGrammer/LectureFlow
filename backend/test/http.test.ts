import { writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.close());

describe("public endpoints", () => {
  it("answers health and readiness", async () => {
    for (const url of ["/health", "/ready"]) {
      expect((await t.app.inject({ method: "GET", url })).statusCode, url).toBe(200);
    }
  });

  it("exposes only the public settings", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/config" });
    expect(res.json()).toEqual({
      instanceName: "LectureFlow",
      imprintUrl: null,
      privacyUrl: null,
      loginEnabled: true,
      registrationMode: "closed",
      roomCreation: "admin",
      roomJoin: "guests",
      uploadsEnabled: true,
      maxUploadMb: 10,
      mailEnabled: false,
    });
  });
});

describe("security headers", () => {
  it("forbids everything on API responses", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/config" });
    expect(res.headers["content-security-policy"]).toBe("default-src 'none'");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("sandboxes uploaded files", async () => {
    const file = path.join(config.UPLOAD_DIR, "csp-test.txt");
    writeFileSync(file, "x");
    try {
      const res = await t.app.inject({ method: "GET", url: "/uploads/csp-test.txt" });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-security-policy"]).toBe("default-src 'none'; sandbox");
    } finally {
      rmSync(file);
    }
  });
});
