import type { FastifyInstance } from "fastify";
import { pool } from "../db/index.js";
import { redis } from "../plugins/redis.js";
import { renderMetrics } from "../services/metrics.js";
import { countActiveRooms } from "../services/rooms.js";

const CHECK_TIMEOUT_MS = 2000;

/** Postgres and Redis answer in time. */
async function isReady() {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      Promise.all([pool.query("SELECT 1"), redis.ping()]),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), CHECK_TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function healthRoutes(fastify: FastifyInstance, { connections }: { connections: () => number }) {
  // Not rate limited: the limiter needs Redis, which `/ready` is meant to report on.
  // Also not logged: the container healthcheck calls `/ready` every few seconds.
  const options = { config: { rateLimit: false as const }, logLevel: "warn" as const };

  fastify.get("/health", options, async () => ({ status: "ok", timestamp: new Date().toISOString() }));

  fastify.get("/ready", options, async (_request, reply) =>
    (await isReady()) ? { status: "ready" } : reply.code(503).send({ status: "unavailable" }),
  );

  // For Prometheus inside the Docker network. Caddy does not forward this path,
  // and whatever came through any other proxy is refused.
  fastify.get("/metrics", options, async (request, reply) => {
    if (request.headers["x-forwarded-for"]) return reply.code(404).send();
    const body = await renderMetrics({ connections, activeRooms: countActiveRooms, ready: isReady });
    return reply.type("text/plain; version=0.0.4; charset=utf-8").send(body);
  });
}
