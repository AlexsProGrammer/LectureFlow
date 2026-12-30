import type { FastifyInstance } from "fastify";
import { AppError } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { generateRoomCode, createLiveRoom } from "../services/redisState.js";
import { isQuizActive } from "../services/redisQuizState.js";
import { can } from "../services/permissions.js";
import { redis } from "../plugins/redis.js";

export async function roomsRoutes(fastify: FastifyInstance) {
  fastify.post("/rooms", { preHandler: [requireUser] }, async (request, reply) => {
    const user = currentUser(request);
    if (!can(user, "room.create")) throw new AppError("FORBIDDEN", 403);
    const code = generateRoomCode();
    await createLiveRoom(user.id, code);
    return reply.send({ code });
  });

  fastify.get("/rooms", { preHandler: [requireUser] }, async (request, reply) => {
    const user = currentUser(request);
    const keys = await redis.keys("room:*");
    const rooms = [];

    for (const key of keys) {
      const code = key.replace("room:", "");
      const data = await redis.hgetall(key);
      if (data.ownerId && can(user, "room.host", { ownerId: data.ownerId })) {
        const hasActiveQuiz = await isQuizActive(code);
        rooms.push({
          code,
          status: data.status,
          createdAt: data.createdAt,
          ownerId: data.ownerId,
          hasActiveQuiz,
        });
      }
    }

    return reply.send(rooms);
  });
}
