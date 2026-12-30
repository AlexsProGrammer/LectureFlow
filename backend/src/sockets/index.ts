import type { Server as HttpServer } from "http";
import { Server, type Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import type Redis from "ioredis";
import { nanoid } from "nanoid";
import type { FastifyInstance } from "fastify";
import { registerRoomEvents } from "./room.events.js";
import { registerQuizEvents } from "./quiz.events.js";

export function initWebSockets(server: HttpServer, redisClient: Redis, app: FastifyInstance) {
  const pubClient = redisClient.duplicate();
  const subClient = redisClient.duplicate();

  pubClient.on("error", (err) => console.error("Redis pubClient error:", err.message));
  subClient.on("error", (err) => console.error("Redis subClient error:", err.message));

  const io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_URL || "http://localhost:5173",
      credentials: true,
    },
  });

  io.adapter(createAdapter(pubClient, subClient));

  const authenticate = async (socket: Socket) => {
    const existingSessionId = socket.handshake.auth.sessionId;
    if (existingSessionId) {
      socket.data.sessionId = existingSessionId;
    } else {
      socket.data.sessionId = nanoid();
    }

    const token = socket.handshake.auth.token;
    if (token) {
      try {
        const decoded = await app.jwt.verify(token);
        socket.data.admin = decoded;
      } catch {
        socket.data.admin = null;
      }
    } else {
      socket.data.admin = null;
    }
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
    io.local.disconnectSockets(true);
    io.engine.close();
    pubClient.disconnect();
    subClient.disconnect();
  };

  return { io, close };
}
