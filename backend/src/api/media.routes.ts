import type { FastifyInstance } from "fastify";
import { AppError } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { storeImage } from "../services/media.js";
import { can } from "../services/permissions.js";
import { hit } from "../services/rateLimit.js";

const UPLOAD_LIMIT = { max: 30, seconds: 10 * 60 };

export async function mediaRoutes(fastify: FastifyInstance) {
  fastify.post("/media", { preHandler: [requireUser] }, async (request, reply) => {
    const user = currentUser(request);
    if (!can(user, "quiz.create")) throw new AppError("FORBIDDEN", 403);
    if ((await hit(`rl:upload:${user.id}`, UPLOAD_LIMIT)) !== null) {
      throw new AppError("TOO_MANY_REQUESTS", 429);
    }
    const file = await request.file();
    if (!file) throw new AppError("BAD_REQUEST", 400);
    // Fails on a file above the limit instead of cutting it off.
    return reply.code(201).send(await storeImage(user.id, await file.toBuffer()));
  });
}
