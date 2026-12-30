import type { FastifyInstance, FastifyRequest } from "fastify";
import { RoomCreateSchema, RoomExtendSchema, RoomUpdateSchema } from "@lectureflow/shared";
import { AppError, parse } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { can } from "../services/permissions.js";
import { getQuizState } from "../services/redisQuizState.js";
import { closeRoom, createRoom, extendRoom, getRoom, listRooms, renameRoom, type Room } from "../services/rooms.js";

const toResponse = async ({ code, name, ownerId, createdAt, expiresAt }: Room) => ({
  code,
  name,
  ownerId,
  createdAt,
  expiresAt,
  hasActiveQuiz: (await getQuizState(code)) !== null,
});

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

  fastify.post("/rooms", { preHandler }, async (request, reply) => {
    const user = currentUser(request);
    if (!can(user, "room.create")) throw new AppError("FORBIDDEN", 403);
    const { name } = parse(RoomCreateSchema, request.body ?? {});
    const room = await createRoom({ ownerId: user.id, name });
    return reply.code(201).send(await toResponse(room));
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
