import type { FastifyInstance, FastifyRequest } from "fastify";
import { RoomCreateSchema, RoomExtendSchema, RoomLookupSchema, RoomUpdateSchema } from "@lectureflow/shared";
import { AppError, parse } from "../lib/errors.js";
import { hashToken, newToken } from "../lib/tokens.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { can } from "../services/permissions.js";
import { getRoomDefaults } from "../services/features.js";
import { hasQuiz } from "../services/liveQuiz.js";
import { addressKey, exhausted, hit } from "../services/rateLimit.js";
import { JOIN_LIMITS } from "../sockets/room.events.js";
import { closeRoom, createRoom, extendRoom, getRoom, listRooms, renameRoom, type Room } from "../services/rooms.js";

const toResponse = async ({ code, name, ownerId, createdAt, expiresAt }: Room) => ({
  code,
  name,
  ownerId,
  createdAt,
  expiresAt,
  hasActiveQuiz: await hasQuiz(code),
});

/** Per address: without an account there is nothing else to count. */
const GUEST_ROOMS = { max: 5, seconds: 60 * 60 };

/** The room of the URL, if the user may host it. */
async function hostedRoom(request: FastifyRequest): Promise<Room> {
  const user = currentUser(request);
  const room = await getRoom((request.params as { code: string }).code);
  if (!room) throw new AppError("ROOM_NOT_FOUND", 404);
  if (!can(user, "room.host", room)) throw new AppError("FORBIDDEN", 403);
  return room;
}

export async function roomsRoutes(fastify: FastifyInstance) {
  const preHandler = [requireUser];

  fastify.post("/rooms", async (request, reply) => {
    const { user } = request;
    if (!can(user, "room.create")) {
      throw user ? new AppError("FORBIDDEN", 403) : new AppError("UNAUTHORIZED", 401);
    }
    const { name } = parse(RoomCreateSchema, request.body ?? {});
    if (user) {
      const settings = await getRoomDefaults(user.id);
      return reply.code(201).send(await toResponse(await createRoom({ ownerId: user.id, name, settings })));
    }

    const retryAfter = await hit(addressKey("guest-room", request.ip), GUEST_ROOMS);
    if (retryAfter) {
      reply.header("retry-after", retryAfter);
      throw new AppError("TOO_MANY_REQUESTS", 429);
    }
    // Shown once. The server only keeps the hash.
    const hostKey = newToken();
    const { code, expiresAt } = await createRoom({ name, hostKeyHash: hashToken(hostKey) });
    return reply.code(201).send({ code, hostKey, expiresAt });
  });

  // For "Recently visited" on the start page. Codes that do not exist count
  // like failed joins, so this is no faster way to guess them.
  fastify.post("/rooms/lookup", async (request, reply) => {
    const { codes } = parse(RoomLookupSchema, request.body);
    const failed = addressKey("join-failed", request.ip);
    const retryAfter = await exhausted(failed, JOIN_LIMITS.failed);
    if (retryAfter) {
      reply.header("retry-after", retryAfter);
      throw new AppError("TOO_MANY_REQUESTS", 429);
    }
    const existing: string[] = [];
    for (const code of new Set(codes)) {
      if (await getRoom(code)) existing.push(code);
      else await hit(failed, JOIN_LIMITS.failed);
    }
    return { codes: existing };
  });

  fastify.get("/rooms", { preHandler }, async (request) =>
    Promise.all((await listRooms(currentUser(request))).map(toResponse)),
  );

  fastify.get("/rooms/:code", { preHandler }, async (request) => toResponse(await hostedRoom(request)));

  fastify.patch("/rooms/:code", { preHandler }, async (request) => {
    const room = await hostedRoom(request);
    const { name } = parse(RoomUpdateSchema, request.body);
    return toResponse(await renameRoom(room.code, name));
  });

  fastify.post("/rooms/:code/extend", { preHandler }, async (request) => {
    const room = await hostedRoom(request);
    const { hours } = parse(RoomExtendSchema, request.body);
    return toResponse(await extendRoom(room.code, hours));
  });

  fastify.delete("/rooms/:code", { preHandler }, async (request, reply) => {
    const room = await hostedRoom(request);
    await closeRoom(room.code);
    return reply.code(204).send();
  });
}
