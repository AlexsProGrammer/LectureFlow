import type { FastifyInstance, FastifyRequest } from "fastify";
import { QuizFileSchema, QuizSaveSchema, QuizUpdateSchema } from "@lectureflow/shared";
import { parse } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import {
  createQuiz,
  deleteQuiz,
  duplicateQuiz,
  exportQuiz,
  getQuiz,
  listQuizzes,
  updateQuiz,
} from "../services/quizzes.js";

const idOf = (request: FastifyRequest) => (request.params as { id: string }).id;

export async function quizzesRoutes(fastify: FastifyInstance) {
  const preHandler = [requireUser];
  // A quiz at all its limits is larger than Fastify accepts by default.
  const whole = { preHandler, bodyLimit: 8 * 1024 * 1024 };

  fastify.get("/quizzes", { preHandler }, async (request) => listQuizzes(currentUser(request)));

  fastify.post("/quizzes", whole, async (request, reply) => {
    const quiz = await createQuiz(currentUser(request), parse(QuizSaveSchema, request.body));
    return reply.code(201).send(quiz);
  });

  fastify.post("/quizzes/import", whole, async (request, reply) => {
    const quiz = await createQuiz(currentUser(request), parse(QuizFileSchema, request.body));
    return reply.code(201).send(quiz);
  });

  fastify.get("/quizzes/:id", { preHandler }, async (request) => getQuiz(idOf(request), currentUser(request)));

  fastify.put("/quizzes/:id", whole, async (request) =>
    updateQuiz(idOf(request), currentUser(request), parse(QuizUpdateSchema, request.body)),
  );

  fastify.delete("/quizzes/:id", { preHandler }, async (request, reply) => {
    await deleteQuiz(idOf(request), currentUser(request));
    return reply.code(204).send();
  });

  fastify.post("/quizzes/:id/duplicate", { preHandler }, async (request, reply) => {
    const copy = await duplicateQuiz(idOf(request), currentUser(request));
    return reply.code(201).send(copy);
  });

  fastify.get("/quizzes/:id/export", { preHandler }, async (request, reply) => {
    const file = await exportQuiz(idOf(request), currentUser(request));
    const name = encodeURIComponent(`${file.title}.json`);
    return reply.header("content-disposition", `attachment; filename="quiz.json"; filename*=UTF-8''${name}`).send(file);
  });
}
