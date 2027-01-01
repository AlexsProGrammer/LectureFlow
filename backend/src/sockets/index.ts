import type { IncomingMessage, Server as HttpServer } from "http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import type { Redis } from "ioredis";
import proxyAddr from "@fastify/proxy-addr";
import type { FastifyInstance } from "fastify";
import { registerRoomEvents } from "./room.events.js";
import { registerQuizEvents, clearQuizTimers } from "./quiz.events.js";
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
import { logFailure } from "../lib/log.js";
import { SESSION_COOKIE } from "../services/sessionCookie.js";
import { setSocketServer } from "../services/sessions.js";
import { setRoomServer } from "../services/rooms.js";
import { clearThrottles } from "../services/throttle.js";

/** Browsers send `Origin` with every WebSocket and apply no CORS to it. */
const isAllowedOrigin = (req: IncomingMessage) => req.headers.origin === config.PUBLIC_URL;

export function initWebSockets(server: HttpServer, redisClient: Redis, app: FastifyInstance) {
  const pubClient = redisClient.duplicate();
  const subClient = redisClient.duplicate();

  pubClient.on("error", (err) => logFailure("Redis pubClient error", err));
  subClient.on("error", (err) => logFailure("Redis subClient error", err));

  // No CORS option: the frontend is served from the same origin.
  const io: AppServer = new Server(server, {
    // Browsers apply no CORS to WebSockets and would send the cookie along.
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req)),
    // The largest event is a spontaneous question with all its texts.
    maxHttpBufferSize: 65_536,
    // Long polling would need sticky sessions with several instances, and costs more.
    transports: ["websocket"],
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
        sendPresent(io, room.code).catch((err) => logFailure("present update failed", err));
      }
    });
  });

  const close = () => {
    setSocketServer(null);
    setRoomServer(null);
    clearThrottles();
    clearPulseTimers();
    clearQuizTimers();
    io.local.disconnectSockets(true);
    io.engine.close();
    pubClient.disconnect();
    subClient.disconnect();
  };

  return { io, close };
}
