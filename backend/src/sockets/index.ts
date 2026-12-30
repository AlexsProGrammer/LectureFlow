import type { IncomingMessage, Server as HttpServer } from "http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import type { Redis } from "ioredis";
import proxyAddr from "@fastify/proxy-addr";
import type { FastifyInstance } from "fastify";
import { registerRoomEvents } from "./room.events.js";
import { registerQuizEvents } from "./quiz.events.js";
import { registerChatEvents } from "./chat.events.js";
import { registerPollEvents } from "./poll.events.js";
import { registerPresentEvents, sendPresent } from "./present.events.js";
import { registerFeatureEvents } from "./feature.events.js";
import { clearPulseTimers, registerPulseEvents, watchPulse } from "./pulse.events.js";
import { authenticateSocket } from "./auth.js";
import { ignoreClientErrors, onDisconnect } from "./handler.js";
import { announceParticipants } from "./presence.js";
import type { AppServer, AppSocket } from "./types.js";
import { config } from "../config.js";
import { SESSION_COOKIE } from "../services/sessionCookie.js";
import { setSocketServer } from "../services/sessions.js";
import { setRoomServer } from "../services/rooms.js";
import { clearThrottles } from "../services/throttle.js";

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
  const io: AppServer = new Server(server, {
    // Browsers apply no CORS to WebSockets and would send the cookie along.
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req)),
    // The largest event is a spontaneous question with all its texts.
    maxHttpBufferSize: 65_536,
  });

  io.adapter(createAdapter(pubClient, subClient));
  setSocketServer(io as unknown as Server);
  setRoomServer(io);

  // The same rule as Fastify's: `X-Forwarded-For` counts only from the trusted proxy.
  const clientAddress = (req: IncomingMessage) =>
    config.TRUSTED_PROXY ? proxyAddr(req, config.TRUSTED_PROXY) : (req.socket.remoteAddress ?? "");

  const authenticate = async (socket: AppSocket) => {
    socket.data.address = clientAddress(socket.request);
    const cookies = app.parseCookie(socket.handshake.headers.cookie ?? "");
    await authenticateSocket(socket, cookies[SESSION_COOKIE]);
  };

  io.use((socket, next) => {
    authenticate(socket).then(() => next(), next);
  });

  io.on("connection", (socket) => {
    ignoreClientErrors(socket);
    registerRoomEvents(socket);
    registerChatEvents(socket);
    registerPollEvents(socket);
    registerQuizEvents(socket);
    registerPresentEvents(socket);
    registerFeatureEvents(socket);
    registerPulseEvents(socket);
    onDisconnect(socket, () => {
      const { room, role } = socket.data;
      if (room && role === "participant") {
        announceParticipants(io, room.code);
        // Fewer people can mean that no numbers may be shown any more.
        watchPulse(io, room.code);
      }
      // The host sees whether a projector is connected.
      if (room && role === "presenter") {
        sendPresent(io, room.code).catch((err: Error) => console.error("present update failed:", err.message));
      }
    });
  });

  const close = () => {
    setSocketServer(null);
    setRoomServer(null);
    clearThrottles();
    clearPulseTimers();
    io.local.disconnectSockets(true);
    io.engine.close();
    pubClient.disconnect();
    subClient.disconnect();
  };

  return { io, close };
}
