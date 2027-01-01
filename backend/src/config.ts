/** The only place that reads the environment. Everything else imports `config`. */
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";
import { REGISTRATION_MODES, ROOM_CREATION_MODES, ROOM_JOIN_MODES } from "@lectureflow/shared/access";
import { PULSE_MIN_PARTICIPANTS } from "@lectureflow/shared/limits";

const here = path.dirname(fileURLToPath(import.meta.url));

const PLACEHOLDERS = ["change_me_in_production", "dev-secret-change-me", "lectureflow_dev"];
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

const parseUrl = (value: string) => (URL.canParse(value) ? new URL(value) : null);
const isPlaceholder = (value: string) => PLACEHOLDERS.includes(value);

/** An empty line in `.env` counts as "not set" for optional values. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const oneOf = <const T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) =>
  optional(z.enum(values, { error: `must be ${values.join(", ")}` })).transform((value) => value ?? fallback);

const flag = (fallback: boolean) =>
  optional(z.enum(["true", "false"], { error: "must be true or false" })).transform((value) =>
    value === undefined ? fallback : value === "true",
  );

const wholeNumber = (fallback: number, min: number, max: number) =>
  optional(
    z.coerce
      .number({ error: `must be a number from ${min} to ${max}` })
      .int(`must be a number from ${min} to ${max}`)
      .min(min, `must be a number from ${min} to ${max}`)
      .max(max, `must be a number from ${min} to ${max}`),
  ).transform((value) => value ?? fallback);

const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

const domains = optional(z.string()).transform((value, ctx) => {
  const list = (value ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
  if (!list.every((domain) => DOMAIN.test(domain))) {
    ctx.addIssue({ code: "custom", message: "must be domains such as uni-example.de, separated by commas" });
  }
  return list;
});

const secret = z
  .string({ error: "is required" })
  .min(1, "must not be empty")
  .refine((value) => !isPlaceholder(value), "must not be a known placeholder");

const link = optional(
  z.string().refine((value) => /^https?:$/.test(parseUrl(value)?.protocol ?? ""), "must be an http(s) URL"),
);

/** A connection URL whose password, if present, is a real one. */
const serviceUrl = (protocols: string[]) =>
  z.string({ error: "is required" }).superRefine((value, ctx) => {
    const url = parseUrl(value);
    if (!url || !protocols.includes(url.protocol)) {
      ctx.addIssue({ code: "custom", message: `must be a ${protocols.join(" or ")}// URL` });
    } else if (isPlaceholder(url.password)) {
      ctx.addIssue({ code: "custom", message: "must not contain a placeholder password" });
    }
  });

const isAddressOrRange = (value: string) => {
  const [address, prefix, ...rest] = value.split("/");
  const family = isIP(address);
  if (!family || rest.length > 0) return false;
  if (prefix === undefined) return true;
  return /^\d{1,3}$/.test(prefix) && Number(prefix) > 0 && Number(prefix) <= (family === 4 ? 32 : 128);
};

const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"], { error: "must be development, test or production" })
      .default("production"),
    PUBLIC_URL: z.string({ error: "is required" }).refine((value) => {
      const url = parseUrl(value);
      return !!url && /^https?:$/.test(url.protocol) && url.origin === value;
    }, "must be a URL without path or trailing slash, such as https://quiz.example.org"),
    APP_SECRET: secret.min(32, "must have at least 32 characters (openssl rand -hex 32)"),
    DATABASE_URL: serviceUrl(["postgresql:", "postgres:"]),
    REDIS_URL: serviceUrl(["redis:", "rediss:"]),
    POSTGRES_PASSWORD: optional(secret),
    REDIS_PASSWORD: optional(secret),
    APP_PORT: z.coerce
      .number({ error: "must be a port number" })
      .int("must be a port number")
      .min(0, "must be a port number")
      .max(65535, "must be a port number")
      .default(3000),
    TRUSTED_PROXY: optional(z.string().refine(isAddressOrRange, "must be an IP address or range, or empty")),
    SETUP_TOKEN: optional(secret),
    INSTANCE_NAME: optional(z.string().max(60, "must have at most 60 characters")),
    IMPRINT_URL: link,
    PRIVACY_URL: link,
    RESULT_RETENTION_DAYS: optional(
      z.coerce
        .number({ error: "must be a number of days" })
        .int("must be a number of days")
        .min(1, "must be at least 1"),
    ),
    // Every default is the strictest useful choice: forgetting a line never opens the server.
    REGISTRATION_MODE: oneOf(REGISTRATION_MODES, "closed"),
    ALLOWED_EMAIL_DOMAINS: domains,
    ROOM_CREATION: oneOf(ROOM_CREATION_MODES, "admin"),
    LOGIN_ENABLED: flag(true),
    ROOM_JOIN: oneOf(ROOM_JOIN_MODES, "guests"),
    ROOM_TTL_HOURS: wholeNumber(24, 1, 168),
    MAX_ROOMS_PER_USER: wholeNumber(20, 1, 10_000),
    MAX_PARTICIPANTS_PER_ROOM: wholeNumber(200, 1, 100_000),
    PULSE_MIN_PARTICIPANTS: wholeNumber(PULSE_MIN_PARTICIPANTS, 1, 1000),
    UPLOADS_ENABLED: flag(true),
    MAX_UPLOAD_MB: wholeNumber(10, 1, 100),
    SMTP_URL: optional(serviceUrl(["smtp:", "smtps:"])),
    MAIL_FROM: optional(z.string().max(200, "must have at most 200 characters")),
    /** Per address. A campus network may need more. */
    REGISTRATION_LIMIT_PER_HOUR: wholeNumber(5, 1, 100_000),
    UPLOAD_DIR: optional(z.string()),
    MIGRATIONS_DIR: optional(z.string()),
  })
  .superRefine((env, ctx) => {
    const refuse = (name: string, message: string) => ctx.addIssue({ code: "custom", path: [name], message });
    if (!env.LOGIN_ENABLED) {
      if (env.ROOM_CREATION !== "guests") {
        refuse("ROOM_CREATION", "must be guests with LOGIN_ENABLED=false, or nobody could create a room");
      }
      if (env.ROOM_JOIN === "users") {
        refuse("ROOM_JOIN", "must be guests with LOGIN_ENABLED=false, or nobody could join");
      }
      if (env.REGISTRATION_MODE !== "closed") {
        refuse("REGISTRATION_MODE", "must be closed with LOGIN_ENABLED=false, an account would have no use");
      }
    }
    if (env.REGISTRATION_MODE === "domain") {
      if (env.ALLOWED_EMAIL_DOMAINS.length === 0) {
        refuse("ALLOWED_EMAIL_DOMAINS", "is required with REGISTRATION_MODE=domain");
      }
      if (!env.SMTP_URL) refuse("SMTP_URL", "is required with REGISTRATION_MODE=domain, to check addresses");
    }
    if (env.SMTP_URL && !env.MAIL_FROM) refuse("MAIL_FROM", "is required with SMTP_URL");
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
    const publicUrl = parseUrl(env.PUBLIC_URL);
    if (publicUrl?.protocol === "http:" && !LOCAL_HOSTS.includes(publicUrl.hostname)) {
      ctx.addIssue({ code: "custom", path: ["PUBLIC_URL"], message: "must use https in production" });
    }
    if (!parseUrl(env.REDIS_URL)?.password) {
      ctx.addIssue({ code: "custom", path: ["REDIS_URL"], message: "must contain a password in production" });
    }
  });

export function parseConfig(env: Record<string, string | undefined>) {
  const result = schema.safeParse(env);
  if (!result.success) {
    // Names and expectations only: a value may be a secret.
    const problems = result.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`);
    return { ok: false as const, problems };
  }
  const data = result.data;
  return {
    ok: true as const,
    config: Object.freeze({
      ...data,
      INSTANCE_NAME: data.INSTANCE_NAME ?? "LectureFlow",
      RESULT_RETENTION_DAYS: data.RESULT_RETENTION_DAYS ?? 365,
      // Both defaults work from `src/` and from the compiled `dist/`.
      UPLOAD_DIR: path.resolve(data.UPLOAD_DIR ?? path.join(here, "../uploads")),
      MIGRATIONS_DIR: path.resolve(data.MIGRATIONS_DIR ?? path.join(here, "../drizzle")),
    }),
  };
}

function loadConfig() {
  // Tests bring their own environment and must not pick up a developer's `.env`.
  if (process.env.NODE_ENV !== "test") {
    dotenv.config({ path: path.resolve(here, "../../.env"), quiet: true });
  }
  const result = parseConfig(process.env);
  if (!result.ok) {
    console.error(`Invalid configuration:\n${result.problems.map((line) => `  ${line}`).join("\n")}`);
    process.exit(1);
  }
  return result.config;
}

export const config = loadConfig();
export type Config = typeof config;
