import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config.js";
import { AppError } from "../lib/errors.js";
import type { Role, User } from "../services/permissions.js";
import { SESSION_COOKIE } from "../services/sessionCookie.js";
import { getSession } from "../services/sessions.js";

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
    sessionId: string | null;
  }
}

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/** Rejects changes requested by foreign websites, which would carry the cookie. */
export async function checkOrigin(request: FastifyRequest) {
  if (!SAFE_METHODS.includes(request.method) && request.headers.origin !== config.PUBLIC_URL) {
    throw new AppError("BAD_ORIGIN", 403);
  }
}

export async function loadUser(request: FastifyRequest) {
  // The matched route, not the raw URL, which may be percent-encoded.
  if (!request.routeOptions.url?.startsWith("/api/")) return;
  const session = await getSession(request.cookies[SESSION_COOKIE]);
  request.user = session?.user ?? null;
  request.sessionId = session?.id ?? null;
}

/** For handlers behind `requireUser`. */
export function currentUser(request: FastifyRequest): User {
  if (!request.user) throw new AppError("UNAUTHORIZED", 401);
  return request.user;
}

export async function requireUser(request: FastifyRequest, _reply: FastifyReply) {
  currentUser(request);
}

export const requireRole =
  (...roles: Role[]) =>
  async (request: FastifyRequest, _reply: FastifyReply) => {
    if (!roles.includes(currentUser(request).role)) throw new AppError("FORBIDDEN", 403);
  };
