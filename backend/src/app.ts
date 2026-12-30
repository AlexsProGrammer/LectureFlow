import "dotenv/config";
import path from "path";
import { fileURLToPath } from "url";
import Fastify, { type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import jwt from "@fastify/jwt";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { redis } from "./plugins/redis.js";
import { authRoutes } from "./api/auth.routes.js";
import { quizzesRoutes } from "./api/quizzes.routes.js";
import { uploadsRoutes } from "./api/uploads.routes.js";
import { exportRoutes } from "./api/export.routes.js";
import { roomsRoutes } from "./api/rooms.routes.js";
import { setupRoutes } from "./api/setup.routes.js";
import { initWebSockets } from "./sockets/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, "../uploads");

export interface BuildAppOptions {
  /** Receives the raw JSON log lines instead of pretty output (used by tests). */
  logStream?: { write(line: string): void };
}

export async function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({
    logger: {
      ...(options.logStream
        ? { stream: options.logStream }
        : {
            transport: {
              target: "pino-pretty",
              options: { translateTime: "HH:MM:ss Z", ignore: "pid,hostname" },
            },
          }),
      serializers: {
        // Privacy: request logs must never contain an IP address or port.
        req: (request: FastifyRequest) => ({ method: request.method, url: request.url, id: request.id }),
      },
    },
  });

  await app.register(cors, {
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
    redis: redis,
  });

  await app.register(jwt, {
    secret: process.env.JWT_SECRET || "dev-secret-change-me",
  });

  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024,
    },
  });

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: "/uploads/",
  });

  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(setupRoutes, { prefix: "/api/setup" });
  await app.register(quizzesRoutes, { prefix: "/api" });
  await app.register(uploadsRoutes, { prefix: "/api" });
  await app.register(exportRoutes, { prefix: "/api" });
  await app.register(roomsRoutes, { prefix: "/api" });

  app.get("/health", async () => {
    return { status: "ok", timestamp: new Date().toISOString() };
  });

  const webSockets: { close?: () => void } = {};
  app.addHook("preClose", async () => webSockets.close?.());

  await app.ready();
  webSockets.close = initWebSockets(app.server, redis, app).close;

  return app;
}
