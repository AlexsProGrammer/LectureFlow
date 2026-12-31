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
import { mediaRoutes } from "./api/media.routes.js";
import { roomsRoutes } from "./api/rooms.routes.js";
import { runsRoutes } from "./api/runs.routes.js";
import { setupRoutes } from "./api/setup.routes.js";
import { configRoutes } from "./api/config.routes.js";
import { healthRoutes } from "./api/health.routes.js";
import { registrationRoutes } from "./api/registration.routes.js";
import { usersRoutes } from "./api/users.routes.js";
import { deleteExpiredLinks } from "./services/accounts.js";
import { initWebSockets } from "./sockets/index.js";
import { registerErrorHandler } from "./lib/errors.js";
import { checkOrigin, loadUser } from "./middlewares/auth.js";
import { deleteExpiredSessions } from "./services/sessions.js";
import { runRoomCleanup } from "./services/rooms.js";
import { deleteUnusedMedia } from "./services/media.js";
import { deleteOldRuns } from "./services/quizRuns.js";
import { saveEndingRuns } from "./services/liveQuiz.js";
import { withLock } from "./services/locks.js";
import { logFailure, setLogger } from "./lib/log.js";

const SESSION_CLEANUP_MS = 60 * 60 * 1000;
const ROOM_CLEANUP_MS = 60 * 1000;
const MEDIA_CLEANUP_MS = 24 * 60 * 60 * 1000;
/** Not right away: a server that restarts often would otherwise never wait a whole day. */
const FIRST_MEDIA_CLEANUP_MS = 5 * 60 * 1000;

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
        // The route, not the URL: that one can contain a room code.
        req: (request: FastifyRequest) => ({
          method: request.method,
          route: request.routeOptions?.url ?? "unmatched",
          id: request.id,
        }),
      },
    },
  });

  setLogger(app.log);
  // The default handler writes the requested address into the log.
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: { code: "BAD_REQUEST" } }));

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
    // A whole lecture hall behind one address loads the images of a question at once.
    allowList: (request) => request.url.startsWith("/uploads/"),
  });

  await app.register(cookie);
  registerErrorHandler(app);
  app.decorateRequest("user", null);
  app.decorateRequest("sessionId", null);
  app.addHook("onRequest", checkOrigin);
  app.addHook("onRequest", loadUser);

  await app.register(multipart, {
    limits: {
      fileSize: config.MAX_UPLOAD_MB * 1024 * 1024,
      files: 1,
      fields: 0,
    },
  });

  await app.register(fastifyStatic, {
    root: config.UPLOAD_DIR,
    prefix: "/uploads/",
    // A file never changes: its name is random and new for every upload.
    maxAge: "365d",
    immutable: true,
  });

  // What a setting switches off is not registered at all, and so answers 404.
  if (config.LOGIN_ENABLED) {
    await app.register(authRoutes, { prefix: "/api/auth" });
    await app.register(setupRoutes, { prefix: "/api/setup" });
    await app.register(registrationRoutes, { prefix: "/api/auth" });
    await app.register(usersRoutes, { prefix: "/api" });
  }
  await app.register(quizzesRoutes, { prefix: "/api" });
  if (config.UPLOADS_ENABLED) await app.register(mediaRoutes, { prefix: "/api" });
  await app.register(roomsRoutes, { prefix: "/api" });
  await app.register(runsRoutes, { prefix: "/api" });
  await app.register(configRoutes, { prefix: "/api" });
  let connections = () => 0;
  await app.register(healthRoutes, { connections: () => connections() });

  const webSockets: { close?: () => void } = {};
  app.addHook("preClose", async () => webSockets.close?.());

  // Every instance runs the jobs, a lock in Redis lets one of them work.
  const job = (name: string, lockMs: number, work: () => Promise<unknown>) => () =>
    void withLock(name, lockMs, work).catch((err) => logFailure(`${name} failed`, err));

  const cleanup = setInterval(
    job("login-cleanup", SESSION_CLEANUP_MS / 2, () => Promise.all([deleteExpiredSessions(), deleteExpiredLinks()])),
    SESSION_CLEANUP_MS,
  ).unref();
  app.addHook("onClose", async () => clearInterval(cleanup));

  const saveEnding = job("save-ending-quizzes", ROOM_CLEANUP_MS / 2, saveEndingRuns);
  const roomCleanup = setInterval(() => {
    saveEnding();
    runRoomCleanup().catch((err) => logFailure("room cleanup failed", err));
  }, ROOM_CLEANUP_MS).unref();
  app.addHook("onClose", async () => clearInterval(roomCleanup));

  // Results first, so that images of deleted results become unused.
  const cleanMedia = job("media-cleanup", FIRST_MEDIA_CLEANUP_MS, () => deleteOldRuns().then(() => deleteUnusedMedia()));
  const firstMediaCleanup = setTimeout(cleanMedia, FIRST_MEDIA_CLEANUP_MS).unref();
  const mediaCleanup = setInterval(cleanMedia, MEDIA_CLEANUP_MS).unref();
  app.addHook("onClose", async () => {
    clearTimeout(firstMediaCleanup);
    clearInterval(mediaCleanup);
  });

  await app.ready();
  const { io, close } = initWebSockets(app.server, redis, app);
  webSockets.close = close;
  connections = () => io.engine.clientsCount;

  return app;
}
