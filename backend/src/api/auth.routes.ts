import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";
import { newPasswordSchema, passwordSchema, usernameSchema } from "../lib/credentials.js";
import { AppError, parse } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { startPasswordAttempt } from "../services/loginGuard.js";
import { SESSION_COOKIE, sessionCookieOptions } from "../services/sessionCookie.js";
import { createSession, getSession, revokeAllSessions, revokeSession } from "../services/sessions.js";
import { hashPassword, verifyPassword } from "../utils/hash.js";

const loginSchema = z.object({ username: usernameSchema, password: passwordSchema });
const changeSchema = z.object({ currentPassword: passwordSchema, newPassword: newPasswordSchema });

/** Turns a 429 of the login guard into one with a `Retry-After` header. */
async function guarded(reply: FastifyReply, username: string, address: string) {
  try {
    return await startPasswordAttempt(username, address);
  } catch (err) {
    if (err instanceof AppError && err.status === 429) {
      reply.header("retry-after", (err.details as { retryAfter: number }).retryAfter);
    }
    throw err;
  }
}

export async function authRoutes(fastify: FastifyInstance) {
  // Compared for unknown users, so that they take as long as known ones.
  const dummyHash = await hashPassword(randomBytes(32).toString("hex"));

  fastify.post("/login", async (request, reply) => {
    const { username, password } = parse(loginSchema, request.body);
    const attempt = await guarded(reply, username, request.ip);

    const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
    const matches = await verifyPassword(password, user?.password_hash ?? dummyHash);
    if (!user || !matches || !user.isActive) {
      await attempt.failed();
      throw new AppError("INVALID_CREDENTIALS", 401);
    }
    await attempt.succeeded();

    // A login replaces whatever this browser was logged in as.
    if (request.sessionId) await revokeSession(request.sessionId);
    const token = await createSession(user.id);
    reply.setCookie(SESSION_COOKIE, token, sessionCookieOptions);
    return { user: (await getSession(token))!.user };
  });

  fastify.post("/logout", async (request, reply) => {
    if (request.sessionId) await revokeSession(request.sessionId);
    return reply.clearCookie(SESSION_COOKIE, sessionCookieOptions).code(204).send();
  });

  fastify.post("/logout-all", { preHandler: [requireUser] }, async (request, reply) => {
    await revokeAllSessions(currentUser(request).id);
    return reply.clearCookie(SESSION_COOKIE, sessionCookieOptions).code(204).send();
  });

  fastify.get("/me", async (request) => ({ user: request.user }));

  fastify.post("/change-password", { preHandler: [requireUser] }, async (request, reply) => {
    const { id, username } = currentUser(request);
    const { currentPassword, newPassword } = parse(changeSchema, request.body);
    // A stolen session must not allow unlimited guessing of the password.
    const attempt = await guarded(reply, username, request.ip);

    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!(await verifyPassword(currentPassword, user.password_hash))) {
      await attempt.failed();
      // Not 401: the session itself is fine.
      throw new AppError("WRONG_PASSWORD", 403);
    }
    await attempt.succeeded();

    await db.update(users).set({ password_hash: await hashPassword(newPassword) }).where(eq(users.id, id));
    await revokeAllSessions(id, request.sessionId!);
    return reply.code(204).send();
  });
}
