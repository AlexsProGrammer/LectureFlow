/** Server-side logins. The client only holds a random token in a cookie. */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, lte, ne, or } from "drizzle-orm";
import type { Server } from "socket.io";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { sessions, users } from "../db/schema.js";
import { ROLES, type User } from "./permissions.js";

const DAY = 24 * 60 * 60 * 1000;
export const SESSION_MAX_AGE_MS = 14 * DAY;
export const SESSION_IDLE_MS = 3 * DAY;
/** `lastSeenAt` is not written more often than this. */
const TOUCH_AFTER_MS = 5 * 60 * 1000;

export interface Session {
  id: string;
  user: User;
}

/** Socket.io channels of one account and of one login. */
export const userChannel = (userId: string) => `user:${userId}`;
export const sessionChannel = (sessionId: string) => `session:${sessionId}`;

// Revoking a login has to reach the sockets it opened.
let socketServer: Server | null = null;
export function setSocketServer(io: Server | null) {
  socketServer = io;
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await db.insert(sessions).values({
    tokenHash: hashToken(token),
    userId,
    createdAt: new Date(now),
    lastSeenAt: new Date(now),
    expiresAt: new Date(now + SESSION_MAX_AGE_MS),
  });
  return token;
}

export async function getSession(token: string | undefined): Promise<Session | null> {
  // Without logins, cookies from earlier settings count for nothing.
  if (!token || !config.LOGIN_ENABLED) return null;
  const [row] = await db
    .select({
      id: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
      userId: users.id,
      username: users.username,
      role: users.role,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .limit(1);

  const now = Date.now();
  if (!row || !row.isActive) return null;
  if (row.expiresAt.getTime() <= now || now - row.lastSeenAt.getTime() >= SESSION_IDLE_MS) return null;
  const role = z.enum(ROLES).safeParse(row.role);
  if (!role.success) return null;

  if (now - row.lastSeenAt.getTime() >= TOUCH_AFTER_MS) {
    await db.update(sessions).set({ lastSeenAt: new Date(now) }).where(eq(sessions.id, row.id));
  }
  return { id: row.id, user: { id: row.userId, username: row.username, role: role.data } };
}

/** Ends one login; other devices of the same account stay logged in. */
export async function revokeSession(sessionId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
  socketServer?.in(sessionChannel(sessionId)).disconnectSockets(true);
}

/** Ends every login of an account, optionally except the one in use. */
export async function revokeAllSessions(userId: string, exceptId?: string): Promise<void> {
  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), exceptId ? ne(sessions.id, exceptId) : undefined));
  if (!socketServer) return;
  const all = socketServer.in(userChannel(userId));
  (exceptId ? all.except(sessionChannel(exceptId)) : all).disconnectSockets(true);
}

export async function deleteExpiredSessions(): Promise<void> {
  const now = Date.now();
  await db
    .delete(sessions)
    .where(or(lte(sessions.expiresAt, new Date(now)), lte(sessions.lastSeenAt, new Date(now - SESSION_IDLE_MS))));
}
