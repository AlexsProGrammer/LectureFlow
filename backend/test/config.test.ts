import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";

const valid = {
  NODE_ENV: "production",
  PUBLIC_URL: "https://quiz.example.org",
  APP_SECRET: "a".repeat(64),
  DATABASE_URL: "postgresql://lf:0f1e2d@postgres:5432/lf",
  REDIS_URL: "redis://:9a8b7c@redis:6379",
};

/** Returns the printed problems and fails if the configuration is accepted. */
function problemsOf(changes: Record<string, string | undefined>) {
  const result = parseConfig({ ...valid, ...changes });
  if (result.ok) throw new Error(`accepted ${Object.keys(changes).join(", ")}`);
  return result.problems.join("\n");
}

describe("configuration", () => {
  it("accepts safe settings and freezes them", () => {
    const result = parseConfig(valid);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.isFrozen(result.config)).toBe(true);
    expect(result.config).toMatchObject({ APP_PORT: 3000, INSTANCE_NAME: "LectureFlow" });
  });

  it.each(["change_me_in_production", "dev-secret-change-me", "lectureflow_dev", ""])(
    "rejects the secret %j everywhere",
    (bad) => {
      for (const NODE_ENV of ["development", "test", "production"]) {
        expect(problemsOf({ NODE_ENV, APP_SECRET: bad })).toContain("APP_SECRET");
        if (!bad) continue;
        const changes = {
          DATABASE_URL: `postgresql://lf:${bad}@postgres:5432/lf`,
          REDIS_URL: `redis://:${bad}@redis:6379`,
          POSTGRES_PASSWORD: bad,
          REDIS_PASSWORD: bad,
          SETUP_TOKEN: bad,
        };
        for (const [name, value] of Object.entries(changes)) {
          expect(problemsOf({ NODE_ENV, [name]: value })).toContain(name);
        }
      }
    },
  );

  it.each([
    ["APP_SECRET", "too-short-secret"],
    ["APP_SECRET", undefined],
    ["PUBLIC_URL", "http://quiz.example.org"],
    ["PUBLIC_URL", "https://quiz.example.org/app"],
    ["PUBLIC_URL", "https://quiz.example.org/"],
    ["PUBLIC_URL", "school.example.net"],
    ["REDIS_URL", "redis://redis:6379"],
    ["DATABASE_URL", "not a url"],
    ["APP_PORT", "abc"],
    ["TRUSTED_PROXY", "true"],
    ["TRUSTED_PROXY", "172.30.0.0/99"],
    ["IMPRINT_URL", "javascript:alert(1)"],
    ["NODE_ENV", "staging"],
  ])("rejects %s=%j and does not print it", (name, value) => {
    const problems = problemsOf({ [name]: value });
    expect(problems).toContain(name);
    if (value && value !== "true") expect(problems).not.toContain(value);
  });

  it("allows plain HTTP on localhost and no Redis password in development", () => {
    expect(parseConfig({ ...valid, PUBLIC_URL: "http://localhost" }).ok).toBe(true);
    expect(parseConfig({ ...valid, NODE_ENV: "development", REDIS_URL: "redis://localhost:6379" }).ok).toBe(true);
  });

  it("opens nothing by default", () => {
    const result = parseConfig(valid);
    expect(result.ok && result.config).toMatchObject({
      REGISTRATION_MODE: "closed",
      ROOM_CREATION: "admin",
      LOGIN_ENABLED: true,
      ROOM_JOIN: "guests",
      ALLOWED_EMAIL_DOMAINS: [],
    });
  });

  const mail = { SMTP_URL: "smtp://lf:0a1b@mail.example.org:587", MAIL_FROM: "noreply@example.org" };
  const open = { ROOM_CREATION: "guests" };

  it.each([
    ["ROOM_CREATION", { LOGIN_ENABLED: "false" }],
    ["ROOM_JOIN", { ...open, LOGIN_ENABLED: "false", ROOM_JOIN: "users" }],
    ["REGISTRATION_MODE", { ...open, LOGIN_ENABLED: "false", REGISTRATION_MODE: "open" }],
    ["ALLOWED_EMAIL_DOMAINS", { ...mail, REGISTRATION_MODE: "domain" }],
    ["SMTP_URL", { REGISTRATION_MODE: "domain", ALLOWED_EMAIL_DOMAINS: "uni-example.de" }],
    ["MAIL_FROM", { SMTP_URL: mail.SMTP_URL }],
    ["ALLOWED_EMAIL_DOMAINS", { ALLOWED_EMAIL_DOMAINS: "@uni-example.de" }],
    ["ROOM_TTL_HOURS", { ROOM_TTL_HOURS: "169" }],
    ["ROOM_TTL_HOURS", { ROOM_TTL_HOURS: "0" }],
    ["LOGIN_ENABLED", { LOGIN_ENABLED: "no" }],
    ["ROOM_CREATION", { ROOM_CREATION: "everyone" }],
  ] as const)("refuses to start and names %s", (name, changes) => {
    expect(problemsOf(changes)).toContain(name);
  });

  it("accepts a server without accounts", () => {
    expect(parseConfig({ ...valid, ...open, LOGIN_ENABLED: "false" }).ok).toBe(true);
  });
});
