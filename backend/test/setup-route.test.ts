import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../src/db/index.js";
import { admins } from "../src/db/schema.js";
import { startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
const superAdmins = () => db.select().from(admins).where(eq(admins.is_super_admin, true));

beforeAll(async () => {
  // The token is only active when no super admin exists at startup.
  await db.delete(admins).where(eq(admins.is_super_admin, true));
  t = await startTestApp();
});
afterAll(async () => {
  await db.delete(admins).where(eq(admins.is_super_admin, true));
  await t.close();
});

const init = (token: unknown, remoteAddress: string, forwardedFor?: string) =>
  t.app.inject({
    method: "POST",
    url: "/api/setup/init",
    remoteAddress,
    headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
    payload: { username: `setup-${remoteAddress}`, password: "test-password", token },
  });

describe("first setup", () => {
  it("refuses a wrong or missing token", async () => {
    for (const token of ["wrong", "", undefined, 7]) {
      expect((await init(token, "198.51.100.1")).statusCode).toBe(403);
    }
    expect(await superAdmins()).toHaveLength(0);
  });

  it("limits attempts per client, not per proxy", async () => {
    const proxy = "172.30.0.2";
    const attempts = (client: string) => Promise.all(Array.from({ length: 6 }, () => init("wrong", proxy, client)));
    const first = await attempts("203.0.113.1");
    expect(first.filter((res) => res.statusCode === 429)).toHaveLength(1);
    expect((await init("wrong", proxy, "203.0.113.2")).statusCode).toBe(403);
  });

  it("ignores X-Forwarded-For from anyone but the proxy", async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await init("wrong", "198.51.100.9", `203.0.113.${50 + i}`)).statusCode);
    expect(statuses.at(-1)).toBe(429);
  });

  it("creates exactly one super admin for 10 parallel requests", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => init("test-setup-token", `192.0.2.${i}`)));
    expect(results.filter((res) => res.statusCode === 201)).toHaveLength(1);
    expect(results.filter((res) => res.statusCode === 403)).toHaveLength(9);
    expect(await superAdmins()).toHaveLength(1);
  });
});
