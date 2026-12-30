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
});
