import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import type { AdminServerInfo, PublicConfig } from "@lectureflow/shared";
import { config } from "../config.js";
import { requireRole } from "../middlewares/auth.js";
import { mailer } from "../services/mail.js";

const here = path.dirname(fileURLToPath(import.meta.url));
function readAppVersion(): string {
  for (const candidate of [
    path.resolve(here, "../../../package.json"),
    path.resolve(here, "../../package.json"),
  ]) {
    try {
      const pkg = JSON.parse(readFileSync(candidate, "utf8")) as { version?: string };
      if (pkg.version) return pkg.version;
    } catch {
      // try next path
    }
  }
  return "0.0.0";
}
const APP_VERSION = readAppVersion();

/** Settings the frontend needs before anyone logs in. Never add a secret here. */
export async function configRoutes(fastify: FastifyInstance) {
  fastify.get("/config", async (): Promise<PublicConfig> => ({
    instanceName: config.INSTANCE_NAME,
    imprintUrl: config.IMPRINT_URL ?? null,
    privacyUrl: config.PRIVACY_URL ?? null,
    loginEnabled: config.LOGIN_ENABLED,
    registrationMode: config.REGISTRATION_MODE,
    roomCreation: config.ROOM_CREATION,
    roomJoin: config.ROOM_JOIN,
    uploadsEnabled: config.UPLOADS_ENABLED,
    maxUploadMb: config.MAX_UPLOAD_MB,
    mailEnabled: mailer.enabled,
  }));

  /** Explicit non-secret allowlist for admins. Never spread `config` or `process.env`. */
  fastify.get(
    "/admin/info",
    { preHandler: [requireRole("admin", "superadmin")] },
    async (): Promise<AdminServerInfo> => ({
      version: APP_VERSION,
      instanceName: config.INSTANCE_NAME,
      publicUrl: config.PUBLIC_URL,
      nodeEnv: config.NODE_ENV,
      imprintUrl: config.IMPRINT_URL ?? null,
      privacyUrl: config.PRIVACY_URL ?? null,
      loginEnabled: config.LOGIN_ENABLED,
      registrationMode: config.REGISTRATION_MODE,
      allowedEmailDomains: [...config.ALLOWED_EMAIL_DOMAINS],
      roomCreation: config.ROOM_CREATION,
      roomJoin: config.ROOM_JOIN,
      registrationLimitPerHour: config.REGISTRATION_LIMIT_PER_HOUR,
      roomTtlHours: config.ROOM_TTL_HOURS,
      maxRoomsPerUser: config.MAX_ROOMS_PER_USER,
      maxParticipantsPerRoom: config.MAX_PARTICIPANTS_PER_ROOM,
      pulseMinParticipants: config.PULSE_MIN_PARTICIPANTS,
      uploadsEnabled: config.UPLOADS_ENABLED,
      maxUploadMb: config.MAX_UPLOAD_MB,
      resultRetentionDays: config.RESULT_RETENTION_DAYS,
      mailEnabled: mailer.enabled,
      mailFrom: config.MAIL_FROM ?? null,
      trustedProxyConfigured: Boolean(config.TRUSTED_PROXY),
    }),
  );
}
