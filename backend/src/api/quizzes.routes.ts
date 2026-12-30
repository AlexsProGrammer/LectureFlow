import type { FastifyInstance } from "fastify";
import { db } from "../db/index.js";
import { quizzes, questions } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { AppError } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { can } from "../services/permissions.js";
import { requireQuiz } from "../services/quizAccess.js";
import { isQuestionType, type QuestionType } from "../utils/questionType.js";

export async function quizzesRoutes(fastify: FastifyInstance) {
  fastify.get("/quizzes", { preHandler: [requireUser] }, async (request, reply) => {
    const user = currentUser(request);
    const all = await db.select().from(quizzes).orderBy(quizzes.created_at);
    return reply.send(all.filter((quiz) => can(user, "quiz.edit", quiz)));
  });

  fastify.post("/quizzes", { preHandler: [requireUser] }, async (request, reply) => {
    const user = currentUser(request);
    if (!can(user, "quiz.create")) throw new AppError("FORBIDDEN", 403);
    const { title } = request.body as { title: string };

    if (!title) {
      return reply.code(400).send({ error: "Bad Request", message: "Title is required" });
    }

    const [created] = await db
      .insert(quizzes)
      .values({ ownerId: user.id, title })
      .returning();

    return reply.code(201).send(created);
  });

  fastify.put("/quizzes/:id", { preHandler: [requireUser] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { title } = request.body as { title: string };

    await requireQuiz(id, currentUser(request));

    const [updated] = await db
      .update(quizzes)
      .set({ title })
      .where(eq(quizzes.id, id))
      .returning();

    return reply.send(updated);
  });

  fastify.delete("/quizzes/:id", { preHandler: [requireUser] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    await requireQuiz(id, currentUser(request));

    await db.delete(quizzes).where(eq(quizzes.id, id));
    return reply.code(204).send();
  });

  fastify.get("/quizzes/:quizId/questions", { preHandler: [requireUser] }, async (request, reply) => {
    const { quizId } = request.params as { quizId: string };

    await requireQuiz(quizId, currentUser(request));

    const quizQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.quiz_id, quizId));
    return reply.send(quizQuestions);
  });

  fastify.post("/quizzes/:quizId/questions", { preHandler: [requireUser] }, async (request, reply) => {
    const { quizId } = request.params as { quizId: string };
    const body = request.body as { type?: QuestionType; content: string; options?: unknown; correct_answer?: string };

    await requireQuiz(quizId, currentUser(request));

    if (!body.content) {
      return reply.code(400).send({ error: "Bad Request", message: "Content is required" });
    }

    if (body.type && !isQuestionType(body.type)) {
      return reply.code(400).send({ error: "Bad Request", message: "Unknown question type" });
    }

    if (body.options && typeof body.options !== "object") {
      return reply.code(400).send({ error: "Bad Request", message: "Options must be valid JSON" });
    }

    const [created] = await db
      .insert(questions)
      .values({
        quiz_id: quizId,
        type: body.type || "multiple_choice",
        content: body.content,
        options: body.options || null,
        correct_answer: body.correct_answer || null,
      })
      .returning();

    return reply.code(201).send(created);
  });

  fastify.put("/questions/:id", { preHandler: [requireUser] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { type?: QuestionType; content?: string; options?: unknown; correct_answer?: string };

    const existingQuestion = await db
      .select()
      .from(questions)
      .where(eq(questions.id, id))
      .limit(1);

    if (existingQuestion.length === 0) {
      return reply.code(404).send({ error: "Not Found", message: "Question not found" });
    }

    await requireQuiz(existingQuestion[0].quiz_id, currentUser(request));

    if (body.type && !isQuestionType(body.type)) {
      return reply.code(400).send({ error: "Bad Request", message: "Unknown question type" });
    }

    if (body.options && typeof body.options !== "object") {
      return reply.code(400).send({ error: "Bad Request", message: "Options must be valid JSON" });
    }

    const [updated] = await db
      .update(questions)
      .set({
        type: body.type || existingQuestion[0].type,
        content: body.content || existingQuestion[0].content,
        options: body.options !== undefined ? body.options : existingQuestion[0].options,
        correct_answer: body.correct_answer !== undefined ? body.correct_answer : existingQuestion[0].correct_answer,
      })
      .where(eq(questions.id, id))
      .returning();

    return reply.send(updated);
  });

  fastify.delete("/questions/:id", { preHandler: [requireUser] }, async (request, reply) => {
    const { id } = request.params as { id: string };

    const existingQuestion = await db
      .select()
      .from(questions)
      .where(eq(questions.id, id))
      .limit(1);

    if (existingQuestion.length === 0) {
      return reply.code(404).send({ error: "Not Found", message: "Question not found" });
    }

    await requireQuiz(existingQuestion[0].quiz_id, currentUser(request));

    await db.delete(questions).where(eq(questions.id, id));
    return reply.code(204).send();
  });
}
