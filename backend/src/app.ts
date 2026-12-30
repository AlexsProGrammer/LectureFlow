import Fastify, { type FastifyRequest } from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { config } from "./config.js";
import { redis } from "./plugins/redis.js";
import { authRoutes } from "./api/auth.routes.js";
import { quizzesRoutes } from "./api/quizzes.routes.js";
import { uploadsRoutes } from "./api/uploads.routes.js";
import { exportRoutes } from "./api/export.routes.js";
import { roomsRoutes } from "./api/rooms.routes.js";
import { setupRoutes } from "./api/setup.routes.js";
import { configRoutes } from "./api/config.routes.js";
import { healthRoutes } from "./api/health.routes.js";
import { initWebSockets } from "./sockets/index.js";
import { registerErrorHandler } from "./lib/errors.js";
import { checkOrigin, loadUser } from "./middlewares/auth.js";
import { deleteExpiredSessions } from "./services/sessions.js";
import { runRoomCleanup } from "./services/rooms.js";

const SESSION_CLEANUP_MS = 60 * 60 * 1000;
const ROOM_CLEANUP_MS = 60 * 1000;

export interface BuildAppOptions {
  /** Receives the raw JSON log lines instead of pretty output (used by tests). */
  logStream?: { write(line: string): void };
}

export async function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({
    // Without a trusted proxy, `X-Forwarded-For` is ignored.
    trustProxy: config.TRUSTED_PROXY ?? false,
    logger: {
      ...(options.logStream
        ? { stream: options.logStream }
        : // pino-pretty is a development dependency; everywhere else logs are plain JSON.
          config.NODE_ENV === "development"
          ? {
              transport: {
                target: "pino-pretty",
                options: { translateTime: "HH:MM:ss Z", ignore: "pid,hostname" },
              },
            }
          : {}),
      serializers: {
        // Privacy: request logs must never contain an IP address or port.
        req: (request: FastifyRequest) => ({ method: request.method, url: request.url, id: request.id }),
      },
    },
  });

  // The API only returns data, so nothing in a response may load or run anything.
  await app.register(helmet, {
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"] } },
  });
  // Uploaded files come from users: opened directly, they run in a sandbox.
  app.addHook("onRequest", async (request, reply) => {
    if (request.url.startsWith("/uploads/")) {
      reply.header("content-security-policy", "default-src 'none'; sandbox");
    }
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
    redis: redis,
  });

  await app.register(cookie);
  registerErrorHandler(app);
  app.decorateRequest("user", null);
  app.decorateRequest("sessionId", null);
  app.addHook("onRequest", checkOrigin);
  app.addHook("onRequest", loadUser);

  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024,
    },
  });

  await app.register(fastifyStatic, {
    root: config.UPLOAD_DIR,
    prefix: "/uploads/",
  });

  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(setupRoutes, { prefix: "/api/setup" });
  await app.register(quizzesRoutes, { prefix: "/api" });
  await app.register(uploadsRoutes, { prefix: "/api" });
  await app.register(exportRoutes, { prefix: "/api" });
  await app.register(roomsRoutes, { prefix: "/api" });
  await app.register(configRoutes, { prefix: "/api" });
  await app.register(healthRoutes);

  const webSockets: { close?: () => void } = {};
  app.addHook("preClose", async () => webSockets.close?.());

  const cleanup = setInterval(() => {
    deleteExpiredSessions().catch((err) => app.log.error(err, "session cleanup failed"));
  }, SESSION_CLEANUP_MS).unref();
  app.addHook("onClose", async () => clearInterval(cleanup));

  const roomCleanup = setInterval(() => {
    runRoomCleanup().catch((err) => app.log.error(err, "room cleanup failed"));
  }, ROOM_CLEANUP_MS).unref();
  app.addHook("onClose", async () => clearInterval(roomCleanup));

  await app.ready();
  webSockets.close = initWebSockets(app.server, redis, app).close;

  return app;
}
