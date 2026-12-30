import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import type { Ack, ClientEvent, ClientEvents, ErrorCode, JoinResult } from "@lectureflow/shared";
import { buildApp } from "../src/app.js";
import { db, pool } from "../src/db/index.js";
import { users } from "../src/db/schema.js";
import type { Role } from "../src/services/permissions.js";
import { redis } from "../src/plugins/redis.js";
import { hashPassword } from "../src/utils/hash.js";
import { testEnv } from "./testEnv.js";

export const PASSWORD = "test-password";
export const ORIGIN = testEnv.PUBLIC_URL;

// Every login gets its own address, so that rate limits never couple tests.
let nextAddress = 0;
export const freshAddress = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(nextAddress / 250)}.${nextAddress++ % 250}`;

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

    /** Returns the cookie and the headers a browser on our own site would send. */
    async login(username: string, password = PASSWORD) {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { origin: ORIGIN },
        remoteAddress: freshAddress(),
        payload: { username, password },
      });
      if (res.statusCode !== 200) throw new Error(`login failed with ${res.statusCode}`);
      const { name, value } = res.cookies[0];
      const cookie = `${name}=${value}`;
      return { cookie, headers: { cookie, origin: ORIGIN } };
    },

    async createUser(username: string, role: Role = "admin") {
      const password_hash = await hashPassword(PASSWORD);
      const [{ id }] = await db.insert(users).values({ username, password_hash, role }).returning();
      return { id, username, ...(await this.login(username)) };
    },

    async connect(cookie?: string, origin = ORIGIN) {
      const socket = io(url, {
        extraHeaders: cookie ? { origin, cookie } : { origin },
        transports: ["websocket"],
        reconnection: false,
      });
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

/** Sends an event and returns the server's answer. */
export function request<E extends ClientEvent>(
  socket: Socket,
  event: E,
  payload: ClientEvents[E][0],
): Promise<Ack<ClientEvents[E][1]>> {
  return socket.timeout(3000).emitWithAck(event, payload);
}

/** For events that have to succeed. */
export async function send<E extends ClientEvent>(socket: Socket, event: E, payload: ClientEvents[E][0]) {
  const answer = await request(socket, event, payload);
  if (!answer.ok) throw new Error(`${event} failed with ${answer.error.code}`);
  return answer.data;
}

export async function errorCode<E extends ClientEvent>(
  socket: Socket,
  event: E,
  payload: ClientEvents[E][0],
): Promise<ErrorCode | "OK"> {
  const answer = await request(socket, event, payload);
  return answer.ok ? "OK" : answer.error.code;
}

export const joinRoom = (socket: Socket, code: string, participantToken?: string): Promise<JoinResult> =>
  send(socket, "room:join", { code, participantToken });
