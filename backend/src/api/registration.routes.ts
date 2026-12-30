/** Registration, address confirmation and new passwords. Which routes exist depends on the settings. */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { newPasswordSchema, usernameSchema } from "../lib/credentials.js";
import { AppError, parse } from "../lib/errors.js";
import {
  isAllowedAddress,
  registerByInvite,
  registerByMail,
  registerPlain,
  resetPassword,
  sendResetMail,
  verifyAddress,
} from "../services/accounts.js";
import { mailer } from "../services/mail.js";
import { addressKey, hit } from "../services/rateLimit.js";

const email = z.string().trim().toLowerCase().max(255).pipe(z.email());
const language = z.enum(["de", "en"]).catch("en");
const token = z.string().min(1).max(64);
const account = { username: usernameSchema, password: newPasswordSchema };

const HOUR = 60 * 60;

async function limit(request: FastifyRequest, reply: FastifyReply, kind: string, max: number) {
  const retryAfter = await hit(addressKey(kind, request.ip), { max, seconds: HOUR });
  if (retryAfter) {
    reply.header("retry-after", retryAfter);
    throw new AppError("TOO_MANY_REQUESTS", 429);
  }
}

export async function registrationRoutes(fastify: FastifyInstance) {
  const mode = config.REGISTRATION_MODE;

  if (mode !== "closed") {
    fastify.post("/register", async (request, reply) => {
      await limit(request, reply, "register", config.REGISTRATION_LIMIT_PER_HOUR);
      if (mode === "invite") {
        const data = parse(z.object({ ...account, invite: token }), request.body);
        await registerByInvite(data.invite, data.username, data.password);
        return reply.code(201).send({});
      }
      if (!mailer.enabled) {
        const data = parse(z.object(account), request.body);
        await registerPlain(data.username, data.password);
        return reply.code(201).send({});
      }
      const data = parse(z.object({ ...account, email: z.string().max(255), language }), request.body);
      const address = email.safeParse(data.email);
      if (!address.success || (mode === "domain" && !isAllowedAddress(address.data, config.ALLOWED_EMAIL_DOMAINS))) {
        throw new AppError("EMAIL_NOT_ALLOWED", 400);
      }
      await registerByMail({ ...data, email: address.data }, data.language);
      // The same for a new, a known and an unusable address.
      return reply.code(202).send({});
    });
  }

  if (mailer.enabled && (mode === "domain" || mode === "open")) {
    fastify.post("/verify", async (request, reply) => {
      await verifyAddress(parse(z.object({ token }), request.body).token);
      return reply.code(204).send();
    });
  }

  if (mailer.enabled) {
    fastify.post("/forgot", async (request, reply) => {
      await limit(request, reply, "forgot", config.REGISTRATION_LIMIT_PER_HOUR);
      const data = parse(z.object({ email, language }), request.body);
      await sendResetMail(data.email, data.language);
      return reply.code(202).send({});
    });
  }

  // Also without mail: a super admin can hand such a link over.
  fastify.post("/reset", async (request, reply) => {
    const data = parse(z.object({ token, password: newPasswordSchema }), request.body);
    await resetPassword(data.token, data.password);
    return reply.code(204).send();
  });
}
