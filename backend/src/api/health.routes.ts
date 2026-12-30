import type { FastifyInstance } from "fastify";
import { pool } from "../db/index.js";
import { redis } from "../plugins/redis.js";

const CHECK_TIMEOUT_MS = 2000;

export async function healthRoutes(fastify: FastifyInstance) {
  // Not rate limited: the limiter needs Redis, which `/ready` is meant to report on.
  // Also not logged: the container healthcheck calls `/ready` every few seconds.
  const options = { config: { rateLimit: false as const }, logLevel: "warn" as const };

  fastify.get("/health", options, async () => ({ status: "ok", timestamp: new Date().toISOString() }));

  fastify.get("/ready", options, async (_request, reply) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        Promise.all([pool.query("SELECT 1"), redis.ping()]),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT_MS);
        }),
      ]);
      return { status: "ready" };
    } catch {
      return reply.code(503).send({ status: "unavailable" });
    } finally {
      clearTimeout(timer);
    }
  });
}
