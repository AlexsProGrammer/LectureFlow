/** Everything about stored quizzes. Every function checks what `user` may do. */
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import {
  LIMITS,
  QUIZ_EXPORT_VERSION,
  type QuizFile,
  type Quiz,
  type QuizSaveInput,
  type QuizSummary,
  type NumericSettings,
  type ScaleSettings,
} from "@lectureflow/shared";
import { db } from "../db/index.js";
import { media, questions, quizzes } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { toMedia } from "./media.js";
import { can, type User } from "./permissions.js";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Database = typeof db | Tx;
type QuizRow = typeof quizzes.$inferSelect;
/** A question as validated, before it has its final ID. */
type NewQuestion = Omit<QuizSaveInput["questions"][number], "explanation" | "imageAlt" | "numeric" | "scale"> & {
  explanation?: string | null;
  imageAlt?: string | null;
  numeric?: NumericSettings | null;
  scale?: ScaleSettings | null;
};
interface QuizContent {
  title: string;
  tags?: string[];
  questions: NewQuestion[];
}

const toHeader = ({ id, title, tags, ownerId, createdAt, updatedAt }: QuizRow) => ({
  id,
  title,
  tags,
  ownerId,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

/**
 * The quiz, if it exists and `user` may edit and use it. A foreign quiz looks
 * like a missing one, so that IDs cannot be probed.
 */
async function requireQuiz(quizId: unknown, user: User, database: Database = db, lock = false): Promise<QuizRow> {
  const id = z.uuid().safeParse(quizId);
  let found: QuizRow | undefined;
  if (id.success) {
    const query = database.select().from(quizzes).where(eq(quizzes.id, id.data));
    [found] = lock ? await query.for("update") : await query;
  }
  if (!found || !can(user, "quiz.edit", found)) throw new AppError("QUIZ_NOT_FOUND", 404);
  return found;
}

/** The questions of a quiz in their order, each with its image. */
async function readQuestions(database: Database, quizId: string) {
  const rows = await database
    .select({ question: questions, media })
    .from(questions)
    .leftJoin(media, eq(questions.mediaId, media.id))
    .where(eq(questions.quizId, quizId))
    .orderBy(asc(questions.position));
  return rows.map(({ question, media: image }) => ({
    id: question.id,
    type: question.type,
    content: question.content,
    options: question.options,
    correctOptionIds: question.correctOptionIds,
    explanation: question.explanation,
    timeLimitSeconds: question.timeLimitSeconds,
    media: image ? toMedia(image) : null,
    imageAlt: question.imageAlt,
    numeric: question.settings?.numeric ?? null,
    scale: question.settings?.scale ?? null,
  }));
}

export async function listQuizzes(user: User): Promise<QuizSummary[]> {
  const rows = await db
    .select({ quiz: quizzes, questionCount: count(questions.id) })
    .from(quizzes)
    .leftJoin(questions, eq(questions.quizId, quizzes.id))
    // Without an owner to compare with, only those who may edit everything pass.
    .where(can(user, "quiz.edit") ? undefined : eq(quizzes.ownerId, user.id))
    .groupBy(quizzes.id)
    .orderBy(desc(quizzes.updatedAt));
  return rows.map(({ quiz, questionCount }) => ({ ...toHeader(quiz), questionCount }));
}

export async function getQuiz(quizId: unknown, user: User): Promise<Quiz> {
  const quiz = await requireQuiz(quizId, user);
  return { ...toHeader(quiz), questions: await readQuestions(db, quiz.id) };
}

/** Only what belongs to the type is kept. */
function settingsOf({ type, numeric, scale }: NewQuestion) {
  if (type === "numeric" && numeric) return { numeric };
  if (type === "scale" && scale) return { scale };
  return null;
}

const emptyToNull = (value: string | null | undefined) => (value?.trim() ? value : null);

/** Makes the stored questions of a quiz equal to `list`, in this order. */
async function writeQuestions(tx: Tx, quizId: string, list: NewQuestion[]) {
  const stored = await tx.select({ id: questions.id }).from(questions).where(eq(questions.quizId, quizId));
  // An ID is only kept if it already belongs to this quiz, and only once.
  const free = new Set(stored.map((row) => row.id));
  const rows = list.map((question, position) => {
    const known = question.id !== undefined && free.delete(question.id);
    return {
      known,
      values: {
        id: known ? question.id! : randomUUID(),
        quizId,
        position,
        type: question.type,
        content: question.content,
        options: question.options,
        correctOptionIds: question.correctOptionIds,
        explanation: emptyToNull(question.explanation),
        timeLimitSeconds: question.timeLimitSeconds ?? null,
        mediaId: question.mediaId ?? null,
        imageAlt: emptyToNull(question.imageAlt),
        settings: settingsOf(question),
      },
    };
  });

  const kept = rows.filter((row) => row.known).map((row) => row.values.id);
  await tx
    .delete(questions)
    .where(and(eq(questions.quizId, quizId), kept.length ? notInArray(questions.id, kept) : undefined));
  // Updated in place, so that a question keeps its ID.
  for (const { values } of rows.filter((row) => row.known)) {
    await tx.update(questions).set(values).where(eq(questions.id, values.id));
  }
  const added = rows.filter((row) => !row.known).map((row) => row.values);
  if (added.length) await tx.insert(questions).values(added);
}

/**
 * Images must belong to the person saving or to the owner of the quiz, or be
 * part of this quiz already.
 */
async function checkMedia(tx: Tx, user: User, ownerId: string, quizId: string | null, list: NewQuestion[]) {
  const wanted = [...new Set(list.flatMap((question) => question.mediaId ?? []))];
  if (!wanted.length) return;
  const images = await tx
    .select({ id: media.id, ownerId: media.ownerId })
    .from(media)
    .where(inArray(media.id, wanted))
    // The cleanup job must not remove them before this transaction ends.
    .for("share");
  const used = quizId
    ? await tx.select({ mediaId: questions.mediaId }).from(questions).where(eq(questions.quizId, quizId))
    : [];
  const allowed = new Set([
    ...images.filter((image) => image.ownerId === user.id || image.ownerId === ownerId).map((image) => image.id),
    ...used.map((row) => row.mediaId),
  ]);
  if (images.length < wanted.length || wanted.some((id) => !allowed.has(id))) {
    throw new AppError("MEDIA_NOT_FOUND", 404);
  }
}

async function insertQuiz(tx: Tx, ownerId: string, { title, tags, questions: list }: QuizContent) {
  const [quiz] = await tx.insert(quizzes).values({ ownerId, title, tags }).returning();
  await writeQuestions(tx, quiz.id, list);
  return { ...toHeader(quiz), questions: await readQuestions(tx, quiz.id) };
}

function requireCreate(user: User) {
  if (!can(user, "quiz.create")) throw new AppError("FORBIDDEN", 403);
}

export async function createQuiz(user: User, content: QuizContent): Promise<Quiz> {
  requireCreate(user);
  // A new quiz cannot keep IDs of another one.
  const list = content.questions.map((question) => ({ ...question, id: undefined }));
  return db.transaction(async (tx) => {
    await checkMedia(tx, user, user.id, null, list);
    return insertQuiz(tx, user.id, { title: content.title, tags: content.tags, questions: list });
  });
}

/** Replaces the whole quiz, unless somebody else saved it since `updatedAt`. */
export async function updateQuiz(
  quizId: unknown,
  user: User,
  content: QuizContent & { updatedAt: string },
): Promise<Quiz> {
  return db.transaction(async (tx) => {
    const quiz = await requireQuiz(quizId, user, tx, true);
    if (Date.parse(content.updatedAt) !== quiz.updatedAt.getTime()) throw new AppError("QUIZ_CHANGED", 409);
    await checkMedia(tx, user, quiz.ownerId, quiz.id, content.questions);
    await writeQuestions(tx, quiz.id, content.questions);
    const [saved] = await tx
      .update(quizzes)
      // Always later than before, even within the same millisecond.
      .set({ title: content.title, tags: content.tags, updatedAt: new Date(Math.max(Date.now(), quiz.updatedAt.getTime() + 1)) })
      .where(eq(quizzes.id, quiz.id))
      .returning();
    return { ...toHeader(saved), questions: await readQuestions(tx, quiz.id) };
  });
}

export async function deleteQuiz(quizId: unknown, user: User): Promise<void> {
  const quiz = await requireQuiz(quizId, user);
  await db.delete(quizzes).where(eq(quizzes.id, quiz.id));
}

const COPY_SUFFIX = " (Copy)";

export async function duplicateQuiz(quizId: unknown, user: User): Promise<Quiz> {
  requireCreate(user);
  const source = await getQuiz(quizId, user);
  const title = source.title.slice(0, LIMITS.quizTitle - COPY_SUFFIX.length) + COPY_SUFFIX;
  const list = source.questions.map(({ id: _, media: image, ...question }) => ({
    ...question,
    mediaId: image?.id ?? null,
  }));
  return db.transaction((tx) => insertQuiz(tx, user.id, { title, tags: source.tags, questions: list }));
}

export async function exportQuiz(quizId: unknown, user: User): Promise<QuizFile> {
  const quiz = await getQuiz(quizId, user);
  return {
    version: QUIZ_EXPORT_VERSION,
    title: quiz.title,
    tags: quiz.tags,
    questions: quiz.questions.map(({ id: _, media: _image, ...question }) => question),
  };
}

/** A question made up in a room, ready to be asked. Its image has to be the user's own. */
export async function adhocQuestion(user: User, question: NewQuestion) {
  requireCreate(user);
  const image = await db.transaction(async (tx) => {
    await checkMedia(tx, user, user.id, null, [question]);
    if (!question.mediaId) return null;
    const [row] = await tx.select().from(media).where(eq(media.id, question.mediaId));
    return toMedia(row);
  });
  return {
    id: randomUUID(),
    type: question.type,
    content: question.content,
    options: question.options,
    correctOptionIds: question.correctOptionIds,
    explanation: emptyToNull(question.explanation),
    timeLimitSeconds: question.timeLimitSeconds ?? null,
    media: image && { url: image.url, width: image.width, height: image.height },
    imageAlt: emptyToNull(question.imageAlt),
    ...{ numeric: null, scale: null, ...settingsOf(question) },
  };
}
