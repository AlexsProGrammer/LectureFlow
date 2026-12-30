import type { FastifyInstance, FastifyRequest } from "fastify";
import { AppError } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { deleteRun, getRun, listRuns, toCsv } from "../services/quizRuns.js";

const idOf = (request: FastifyRequest) => (request.params as { id: string }).id;

export async function runsRoutes(fastify: FastifyInstance) {
  const preHandler = [requireUser];

  fastify.get("/runs", { preHandler }, async (request) =>
    listRuns(currentUser(request), (request.query as { quizId?: unknown }).quizId),
  );

  fastify.get("/runs/:id", { preHandler }, async (request) => getRun(idOf(request), currentUser(request)));

  fastify.delete("/runs/:id", { preHandler }, async (request, reply) => {
    await deleteRun(idOf(request), currentUser(request));
    return reply.code(204).send();
  });

  fastify.get("/runs/:id/export", { preHandler }, async (request, reply) => {
    if ((request.query as { format?: unknown }).format !== "csv") throw new AppError("BAD_REQUEST", 400);
    const run = await getRun(idOf(request), currentUser(request));
    const name = encodeURIComponent(`${run.title} ${run.endedAt.slice(0, 10)}.csv`);
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", `attachment; filename="results.csv"; filename*=UTF-8''${name}`)
      .send(toCsv(run));
  });
}
