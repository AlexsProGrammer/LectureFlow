import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.close());

describe("request log", () => {
  it("contains no IP address", async () => {
    t.logs.length = 0;
    await t.app.inject({ method: "GET", url: "/api/config", remoteAddress: "203.0.113.7" });
    await fetch(`${t.url}/api/config`);
    const output = t.logs.join("");
    expect(output).toContain("/api/config");
    expect(output).not.toContain("203.0.113.7");
    expect(output).not.toMatch(/remoteAddress|remotePort|"ip"|"host"/);
  });
});
