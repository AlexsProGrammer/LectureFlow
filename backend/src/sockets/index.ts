import type { IncomingMessage, Server as HttpServer } from "http";
import { Server, type Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import type { Redis } from "ioredis";
import { nanoid } from "nanoid";
import type { FastifyInstance } from "fastify";
import { registerRoomEvents } from "./room.events.js";
import { registerQuizEvents } from "./quiz.events.js";
import { authenticateSocket } from "./auth.js";
import { config } from "../config.js";
import { SESSION_COOKIE } from "../services/sessionCookie.js";
import { setSocketServer } from "../services/sessions.js";

/**
 * Browsers send `Origin` with every WebSocket and cross-origin request, but not
 * with the same-origin GET that starts long polling.
 */
function isAllowedOrigin(req: IncomingMessage) {
  const { origin, upgrade } = req.headers;
  if (origin !== undefined) return origin === config.PUBLIC_URL;
  return req.method === "GET" && !upgrade && req.headers["sec-fetch-site"] !== "cross-site";
}

export function initWebSockets(server: HttpServer, redisClient: Redis, app: FastifyInstance) {
  const pubClient = redisClient.duplicate();
  const subClient = redisClient.duplicate();

  pubClient.on("error", (err) => console.error("Redis pubClient error:", err.message));
  subClient.on("error", (err) => console.error("Redis subClient error:", err.message));

  // No CORS option: the frontend is served from the same origin.
  const io = new Server(server, {
    // Browsers apply no CORS to WebSockets and would send the cookie along.
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req)),
  });

  io.adapter(createAdapter(pubClient, subClient));
  setSocketServer(io);

  const authenticate = async (socket: Socket) => {
    const existingSessionId = socket.handshake.auth.sessionId;
    if (existingSessionId) {
      socket.data.sessionId = existingSessionId;
    } else {
      socket.data.sessionId = nanoid();
    }

    const cookies = app.parseCookie(socket.handshake.headers.cookie ?? "");
    await authenticateSocket(socket, cookies[SESSION_COOKIE]);
  };

  io.use((socket, next) => {
    authenticate(socket).then(() => next(), next);
  });

  io.on("connection", (socket) => {
    // A client may send an event named "error"; without a listener Node would
    // throw and stop the process.
    socket.on("error", (err) => console.error("socket error", err));
    socket.emit("session", { sessionId: socket.data.sessionId });
    registerRoomEvents(io, socket);
    registerQuizEvents(io, socket);
  });

  const close = () => {
    setSocketServer(null);
    io.local.disconnectSockets(true);
    io.engine.close();
    pubClient.disconnect();
    subClient.disconnect();
  };

  return { io, close };
}
