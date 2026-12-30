import type { FastifyInstance } from "fastify";
import { config } from "../config.js";

/** Settings the frontend needs before anyone logs in. Never add a secret here. */
export async function configRoutes(fastify: FastifyInstance) {
  fastify.get("/config", async () => ({
    instanceName: config.INSTANCE_NAME,
    imprintUrl: config.IMPRINT_URL ?? null,
    privacyUrl: config.PRIVACY_URL ?? null,
  }));
}
