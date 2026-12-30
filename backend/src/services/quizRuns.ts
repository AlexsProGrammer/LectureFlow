/** Stored results of finished quizzes. Every function for users checks what they may do. */
import { asc, count, desc, eq, and, lt } from "drizzle-orm";
import { z } from "zod";
import type { QuestionResults, Run, RunQuestion, RunSummary } from "@lectureflow/shared";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { quizRunQuestions, quizRuns, quizzes } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { can, type User } from "./permissions.js";

type RunRow = typeof quizRuns.$inferSelect;
export type NewRun = Omit<typeof quizRuns.$inferInsert, "quizId"> & {
  quizId: string;
  questions: { question: RunQuestion; results: QuestionResults }[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Writes a run, or brings an already written one up to date. */
export async function storeRun({ questions, ...run }: NewRun): Promise<void> {
  await db.transaction(async (tx) => {
    // The quiz may have been deleted while it was running.
    const [quiz] = await tx.select({ id: quizzes.id }).from(quizzes).where(eq(quizzes.id, run.quizId)).for("key share");
    const values = { ...run, quizId: quiz?.id ?? null };
    const { id, ...changed } = values;
    await tx.insert(quizRuns).values(values).onConflictDoUpdate({ target: quizRuns.id, set: changed });
    for (const [position, { question, results }] of questions.entries()) {
      await tx
        .insert(quizRunQuestions)
        .values({ runId: id, position, question, results })
        .onConflictDoUpdate({
          target: [quizRunQuestions.runId, quizRunQuestions.position],
          set: { question, results },
        });
    }
  });
}

const toSummary = ({ ownerId: _, startedAt, endedAt, ...run }: RunRow): RunSummary => ({
  ...run,
  startedAt: startedAt.toISOString(),
  endedAt: endedAt.toISOString(),
});

/** A foreign run looks like a missing one, so that IDs cannot be probed. */
async function requireRun(runId: unknown, user: User): Promise<RunRow> {
  const id = z.uuid().safeParse(runId);
  const [run] = id.success ? await db.select().from(quizRuns).where(eq(quizRuns.id, id.data)) : [];
  if (!run || !can(user, "results.view", run)) throw new AppError("RUN_NOT_FOUND", 404);
  return run;
}

/** Newest first, of one quiz if given. */
export async function listRuns(user: User, quizId?: unknown): Promise<(RunSummary & { questionCount: number })[]> {
  const filter = z.uuid().optional().safeParse(quizId);
  if (!filter.success) return [];
  const rows = await db
    .select({ run: quizRuns, questionCount: count(quizRunQuestions.position) })
    .from(quizRuns)
    .leftJoin(quizRunQuestions, eq(quizRunQuestions.runId, quizRuns.id))
    .where(
      and(
        can(user, "results.view") ? undefined : eq(quizRuns.ownerId, user.id),
        filter.data ? eq(quizRuns.quizId, filter.data) : undefined,
      ),
    )
    .groupBy(quizRuns.id)
    .orderBy(desc(quizRuns.endedAt));
  return rows.map(({ run, questionCount }) => ({ ...toSummary(run), questionCount }));
}

export async function getRun(runId: unknown, user: User): Promise<Run> {
  const run = await requireRun(runId, user);
  const questions = await db
    .select({ question: quizRunQuestions.question, results: quizRunQuestions.results })
    .from(quizRunQuestions)
    .where(eq(quizRunQuestions.runId, run.id))
    .orderBy(asc(quizRunQuestions.position));
  return { ...toSummary(run), questions };
}

export async function deleteRun(runId: unknown, user: User): Promise<void> {
  const run = await requireRun(runId, user);
  await db.delete(quizRuns).where(eq(quizRuns.id, run.id));
}

/** Open answers can contain personal data, so nothing is kept forever. */
export async function deleteOldRuns(now = Date.now()): Promise<number> {
  const limit = new Date(now - config.RESULT_RETENTION_DAYS * DAY_MS);
  const deleted = await db.delete(quizRuns).where(lt(quizRuns.endedAt, limit)).returning({ id: quizRuns.id });
  return deleted.length;
}

/** Spreadsheets run cells that start like a formula. */
function cell(value: string | number) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One row per option or open answer, for Excel: UTF-8 with BOM and semicolons. */
export function toCsv(run: Run): string {
  const rows: (string | number)[][] = [
    ["question_number", "question", "type", "answer", "correct", "count", "answered", "percent"],
  ];
  run.questions.forEach(({ question, results }, i) => {
    const start = [i + 1, question.content, question.type];
    const share = (n: number) => (results.answered ? Math.round((n / results.answered) * 100) : 0);
    if (question.type === "open_text") {
      for (const answer of results.answers) rows.push([...start, answer, "", 1, results.answered, share(1)]);
      if (!results.answers.length) rows.push([...start, "", "", 0, results.answered, 0]);
      return;
    }
    for (const option of question.options) {
      const n = results.counts[option.id] ?? 0;
      const correct = question.correctOptionIds.length ? (question.correctOptionIds.includes(option.id) ? 1 : 0) : "";
      rows.push([...start, option.text, correct, n, results.answered, share(n)]);
    }
  });
  return `\uFEFF${rows.map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
}
