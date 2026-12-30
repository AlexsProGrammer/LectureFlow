import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import { buildApp } from "../src/app.js";
import { db, pool } from "../src/db/index.js";
import { admins } from "../src/db/schema.js";
import { redis } from "../src/plugins/redis.js";
import { hashPassword } from "../src/utils/hash.js";

export const PASSWORD = "test-password";

export async function startTestApp() {
  const logs: string[] = [];
  const app = await buildApp({ logStream: { write: (line) => void logs.push(line) } });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];

  return {
    app,
    url,
    logs,

    async createAdmin(username: string) {
      const password_hash = await hashPassword(PASSWORD);
      await db.insert(admins).values({ username, password_hash });
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { username, password: PASSWORD },
      });
      const { token } = res.json<{ token: string }>();
      return { token, headers: { authorization: `Bearer ${token}` } };
    },

    async connect(token?: string) {
      const socket = io(url, { auth: { token }, transports: ["websocket"], reconnection: false });
      sockets.push(socket);
      await nextEvent(socket, "connect");
      return socket;
    },

    async close() {
      sockets.forEach((socket) => socket.disconnect());
      await app.close();
      redis.disconnect();
      await pool.end();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;

/** Resolves with the payload of the next event. Call it before triggering the event. */
export function nextEvent<T = unknown>(socket: Socket, event: string, timeoutMs = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const handler = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`timed out waiting for "${event}"`));
    }, timeoutMs);
    socket.once(event, handler);
  });
}

export async function joinRoom(socket: Socket, code: string) {
  const joined = nextEvent<{ roomCode: string; isHost: boolean }>(socket, "joined");
  const state = nextEvent(socket, "room_state");
  socket.emit("join_room", { code });
  const result = await joined;
  await state;
  return result;
}
