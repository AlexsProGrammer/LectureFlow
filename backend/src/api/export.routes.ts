import type { FastifyInstance } from "fastify";
import { stringify } from "csv-stringify/sync";
import { db } from "../db/index.js";
import { quizzes, questions } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { AppError } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { can } from "../services/permissions.js";
import { requireQuiz } from "../services/quizAccess.js";
import { isQuestionType, type QuestionType } from "../utils/questionType.js";

export async function exportRoutes(fastify: FastifyInstance) {
  fastify.get("/export/quizzes/:id", { preHandler: [requireUser] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const format = (request.query as { format?: string }).format || "json";

    const quiz = await requireQuiz(id, currentUser(request));

    const quizQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.quiz_id, id));

    const result = {
      ...quiz,
      questions: quizQuestions,
    };

    if (format === "csv") {
      const csvData = quizQuestions.map((q) => ({
        id: q.id,
        type: q.type,
        content: q.content,
        options: q.options ? JSON.stringify(q.options) : "",
        correct_answer: q.correct_answer || "",
      }));

      const csv = stringify(csvData, { header: true });

      return reply
        .header("Content-Type", "text/csv")
        .header("Content-Disposition", `attachment; filename="quiz_${id}.csv"`)
        .send(csv);
    }

    return reply.send(result);
  });

  fastify.post("/import/quizzes", { preHandler: [requireUser] }, async (request, reply) => {
    const user = currentUser(request);
    if (!can(user, "quiz.create")) throw new AppError("FORBIDDEN", 403);
    const body = request.body as { title: string; questions?: Array<{ type?: QuestionType; content: string; options?: unknown; correct_answer?: string }> };

    if (!body.title) {
      return reply.code(400).send({ error: "Bad Request", message: "Title is required" });
    }

    if (body.questions?.some((q) => q.type && !isQuestionType(q.type))) {
      return reply.code(400).send({ error: "Bad Request", message: "Unknown question type" });
    }

    const [quiz] = await db
      .insert(quizzes)
      .values({ ownerId: user.id, title: body.title })
      .returning();

    if (body.questions && body.questions.length > 0) {
      const questionValues = body.questions.map((q) => ({
        quiz_id: quiz.id,
        type: q.type || "multiple_choice",
        content: q.content,
        options: q.options || null,
        correct_answer: q.correct_answer || null,
      }));

      await db.insert(questions).values(questionValues);
    }

    const createdQuiz = await db
      .select()
      .from(quizzes)
      .where(eq(quizzes.id, quiz.id))
      .limit(1);

    const createdQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.quiz_id, quiz.id));

    return reply.code(201).send({
      ...createdQuiz[0],
      questions: createdQuestions,
    });
  });
}
