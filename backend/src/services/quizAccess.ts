import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { quizzes } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { can, type User } from "./permissions.js";

/** The quiz, if it exists and `user` may edit and use it. */
export async function requireQuiz(quizId: unknown, user: User) {
  const id = z.uuid().safeParse(quizId);
  const [quiz] = id.success ? await db.select().from(quizzes).where(eq(quizzes.id, id.data)).limit(1) : [];
  if (!quiz) throw new AppError("QUIZ_NOT_FOUND", 404);
  if (!can(user, "quiz.edit", quiz)) throw new AppError("FORBIDDEN", 403);
  return quiz;
}
