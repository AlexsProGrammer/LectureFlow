import type { CookieSerializeOptions } from "@fastify/cookie";
import { config } from "../config.js";
import { SESSION_MAX_AGE_MS } from "./sessions.js";

const secure = config.PUBLIC_URL.startsWith("https:");

/** The `__Host-` prefix makes browsers insist on HTTPS, `Path=/` and no domain. */
export const SESSION_COOKIE = secure ? "__Host-lf_session" : "lf_session";

export const sessionCookieOptions: CookieSerializeOptions = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure,
  maxAge: SESSION_MAX_AGE_MS / 1000,
};
