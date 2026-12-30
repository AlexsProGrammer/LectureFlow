/** The only place that reads the environment. Everything else imports `config`. */
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const here = path.dirname(fileURLToPath(import.meta.url));

const PLACEHOLDERS = ["change_me_in_production", "dev-secret-change-me", "lectureflow_dev"];
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

const parseUrl = (value: string) => (URL.canParse(value) ? new URL(value) : null);
const isPlaceholder = (value: string) => PLACEHOLDERS.includes(value);

/** An empty line in `.env` counts as "not set" for optional values. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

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
    UPLOAD_DIR: optional(z.string()),
    MIGRATIONS_DIR: optional(z.string()),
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
