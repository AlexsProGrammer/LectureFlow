/** User and invite management for super admins. */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { usernameSchema } from "../lib/credentials.js";
import { AppError, parse } from "../lib/errors.js";
import { currentUser } from "../middlewares/auth.js";
import {
  createAccount,
  createInvite,
  deleteAccount,
  listInvites,
  listUsers,
  passwordLink,
  updateAccount,
  withdrawInvite,
} from "../services/accounts.js";
import { can, ROLES } from "../services/permissions.js";

const createSchema = z.object({
  username: usernameSchema,
  email: z.string().trim().toLowerCase().max(255).pipe(z.email()).optional(),
  role: z.enum(ROLES),
  language: z.enum(["de", "en"]).catch("en"),
});
const updateSchema = z
  .strictObject({ role: z.enum(ROLES).optional(), isActive: z.boolean().optional() })
  .refine((changes) => changes.role !== undefined || changes.isActive !== undefined);

/** An unknown ID and a malformed one look the same. */
function idOf(request: FastifyRequest, notFound: "USER_NOT_FOUND" | "INVITE_NOT_FOUND"): string {
  const id = z.uuid().safeParse((request.params as { id: string }).id);
  if (!id.success) throw new AppError(notFound, 404);
  return id.data;
}

async function requireManager(request: FastifyRequest) {
  const user = currentUser(request);
  if (!can(user, "user.manage")) throw new AppError("FORBIDDEN", 403);
}

export async function usersRoutes(fastify: FastifyInstance) {
  const preHandler = [requireManager];

  fastify.get("/users", { preHandler }, async () => listUsers());

  fastify.post("/users", { preHandler }, async (request, reply) => {
    const { language, ...data } = parse(createSchema, request.body);
    const { id } = await createAccount(data);
    return reply.code(201).send({ id, ...(await passwordLink(id, language)) });
  });

  fastify.patch("/users/:id", { preHandler }, async (request, reply) => {
    await updateAccount(idOf(request, "USER_NOT_FOUND"), parse(updateSchema, request.body));
    return reply.code(204).send();
  });

  fastify.post("/users/:id/reset", { preHandler }, async (request) => {
    const { language } = parse(z.object({ language: z.enum(["de", "en"]).catch("en") }), request.body ?? {});
    return passwordLink(idOf(request, "USER_NOT_FOUND"), language);
  });

  fastify.delete("/users/:id", { preHandler }, async (request, reply) => {
    await deleteAccount(idOf(request, "USER_NOT_FOUND"));
    return reply.code(204).send();
  });

  if (config.REGISTRATION_MODE !== "invite") return;

  fastify.get("/invites", { preHandler }, async () => listInvites());

  fastify.post("/invites", { preHandler }, async (request, reply) => {
    const { role } = parse(z.object({ role: z.enum(["user", "admin"]) }), request.body);
    return reply.code(201).send(await createInvite(currentUser(request).id, role));
  });

  fastify.delete("/invites/:id", { preHandler }, async (request, reply) => {
    await withdrawInvite(idOf(request, "INVITE_NOT_FOUND"));
    return reply.code(204).send();
  });
}
