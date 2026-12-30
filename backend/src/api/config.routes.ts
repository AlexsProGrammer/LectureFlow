import type { FastifyInstance } from "fastify";
import type { PublicConfig } from "@lectureflow/shared";
import { config } from "../config.js";
import { mailer } from "../services/mail.js";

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
}
