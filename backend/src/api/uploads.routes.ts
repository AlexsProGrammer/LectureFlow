import type { FastifyInstance } from "fastify";
import { randomUUID } from "crypto";
import { pipeline } from "stream/promises";
import { createWriteStream, mkdirSync } from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { media, questions } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { currentUser, requireUser } from "../middlewares/auth.js";
import { requireQuiz } from "../services/quizAccess.js";

mkdirSync(config.UPLOAD_DIR, { recursive: true });

export async function uploadsRoutes(fastify: FastifyInstance) {
  fastify.post("/upload", { preHandler: [requireUser] }, async (request, reply) => {
    const data = await request.file();

    if (!data) {
      return reply.code(400).send({ error: "Bad Request", message: "No file uploaded" });
    }

    const questionId = (data.fields as Record<string, { value: string }>)?.question_id?.value;
    if (!questionId) {
      return reply.code(400).send({ error: "Bad Request", message: "question_id is required" });
    }

    // Before anything is written: the question must belong to a quiz of this user.
    const id = z.uuid().safeParse(questionId);
    const [question] = id.success ? await db.select().from(questions).where(eq(questions.id, id.data)).limit(1) : [];
    if (!question) throw new AppError("QUESTION_NOT_FOUND", 404);
    await requireQuiz(question.quiz_id, currentUser(request));

    const ext = path.extname(data.filename);
    const filename = `${randomUUID()}${ext}`;
    const filePath = path.join(config.UPLOAD_DIR, filename);

    const writeStream = createWriteStream(filePath);
    await pipeline(data.file, writeStream);

    const [record] = await db
      .insert(media)
      .values({
        question_id: questionId,
        file_path: `/uploads/${filename}`,
        type: "image",
      })
      .returning();

    return reply.code(201).send(record);
  });
}
