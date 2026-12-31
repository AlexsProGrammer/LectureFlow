import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/db/index.js";
import { users } from "../src/db/schema.js";
import { mailer } from "../src/services/mail.js";
import { freshAddress, ORIGIN, PASSWORD, startTestApp, type TestApp } from "./helpers.js";

await vi.hoisted(async () => {
  const { useSettings } = await import("./accessEnv.js");
  useSettings({
    REGISTRATION_MODE: "domain",
    ALLOWED_EMAIL_DOMAINS: "uni-example.de",
    SMTP_URL: "smtp://127.0.0.1:1",
    MAIL_FROM: "noreply@uni-example.de",
  });
});

const send = vi.spyOn(mailer, "send").mockResolvedValue();
let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.close());
beforeEach(() => send.mockClear());

const post = (url: string, payload: object, remoteAddress = freshAddress()) =>
  t.app.inject({ method: "POST", url, headers: { origin: ORIGIN }, remoteAddress, payload });
const register = (username: string, email: string, address?: string) =>
  post("/api/auth/register", { username, email, password: PASSWORD, language: "en" }, address);
const login = (username: string, password = PASSWORD) => post("/api/auth/login", { username, password });

/** The kind and the token of the only mail that was sent. */
async function lastMail() {
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  const [to, kind, , link] = send.mock.calls.at(-1)!;
  return { to, kind, token: new URL(link).hash.slice("#token=".length) };
}

describe("registration with a university address", () => {
  it.each([
    "a@uni-example.de.evil.com",
    "a@evil.com@uni-example.de",
    "a@sub.uni-example.de",
    "a@evil.com",
    "@uni-example.de",
    "not an address",
  ])("refuses %s", async (email) => {
    const res = await register("outsider", email);
    expect(res.json().error.code).toBe("EMAIL_NOT_ALLOWED");
    expect(send).not.toHaveBeenCalled();
  });

  it("activates the account only through the link, which works once", async () => {
    expect((await register("student", "Student@UNI-EXAMPLE.de")).statusCode).toBe(202);
    const { to, kind, token } = await lastMail();
    expect([to, kind]).toEqual(["student@uni-example.de", "verify"]);
    expect((await login("student")).statusCode).toBe(401);

    expect((await post("/api/auth/verify", { token })).statusCode).toBe(204);
    expect((await login("student")).json().user.role).toBe("user");
    expect((await post("/api/auth/verify", { token })).json().error.code).toBe("INVALID_TOKEN");
  });

  it("answers the same for a known address and a taken name", async () => {
    const answers = [];
    for (const [username, email, kind] of [
      ["owner", "owner@uni-example.de", "verify"],
      ["somebody-else", "owner@uni-example.de", "exists"],
      ["owner", "other@uni-example.de", "usernameTaken"],
    ]) {
      send.mockClear();
      const res = await register(username, email);
      answers.push([res.statusCode, res.body]);
      expect((await lastMail()).kind).toBe(kind);
    }
    expect(new Set(answers.map(String)).size).toBe(1);
    expect(await db.select().from(users).where(eq(users.username, "somebody-else"))).toEqual([]);
  });

  it("sends at most 3 mails per hour to one recipient", async () => {
    for (let i = 0; i < 5; i++) await register(`flood-${i}`, "flooded@uni-example.de");
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("limits registrations per address", async () => {
    const address = freshAddress();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await register(`many-${i}`, `many-${i}@uni-example.de`, address)).statusCode);
    expect(statuses).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it("lets a forgotten password be set anew, without telling who has an account", async () => {
    await register("forgetful", "forgetful@uni-example.de");
    await post("/api/auth/verify", { token: (await lastMail()).token });
    send.mockClear();

    const unknown = await post("/api/auth/forgot", { email: "nobody@uni-example.de" });
    expect(send).not.toHaveBeenCalled();
    const known = await post("/api/auth/forgot", { email: "forgetful@uni-example.de" });
    expect([known.statusCode, known.body]).toEqual([unknown.statusCode, unknown.body]);

    const { kind, token } = await lastMail();
    expect(kind).toBe("reset");
    expect((await post("/api/auth/reset", { token, password: "another-password" })).statusCode).toBe(204);
    expect((await login("forgetful", "another-password")).statusCode).toBe(200);
  });
});
