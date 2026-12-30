/** Stored results of finished quizzes. Every function for users checks what they may do. */
import { asc, count, desc, eq, and, lt } from "drizzle-orm";
import { z } from "zod";
import {
  choiceIds,
  groupAnswers,
  isNumberRight,
  type QuestionResults,
  type Run,
  type RunQuestion,
  type RunSummary,
} from "@lectureflow/shared";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { quizRunQuestions, quizRuns, quizzes } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { can, type User } from "./permissions.js";

type RunRow = typeof quizRuns.$inferSelect;
export type NewRun = Omit<typeof quizRuns.$inferInsert, "quizId"> & {
  /** `null` for a spontaneous question, which belongs to no quiz. */
  quizId: string | null;
  questions: { question: RunQuestion; results: QuestionResults }[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Writes a run, or brings an already written one up to date. */
export async function storeRun({ questions, ...run }: NewRun): Promise<void> {
  await db.transaction(async (tx) => {
    // The quiz may have been deleted while it was running.
    const [quiz] = run.quizId
      ? await tx.select({ id: quizzes.id }).from(quizzes).where(eq(quizzes.id, run.quizId)).for("key share")
      : [];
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
        eq(quizRuns.ownerId, user.id),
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
  // A negative number is not a formula.
  if (/^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = `'${text}`;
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
    const add = (answer: string, correct: number | "", n: number) =>
      rows.push([...start, answer, correct, n, results.answered, share(n)]);
    const none = () => add("", "", 0);

    switch (question.type) {
      case "open_text":
        for (const answer of results.answers) add(answer, "", 1);
        if (!results.answers.length) none();
        break;
      case "numeric": {
        const counts = new Map<number, number>();
        for (const answer of results.answers) counts.set(Number(answer), (counts.get(Number(answer)) ?? 0) + 1);
        for (const [value, n] of [...counts].sort(([a], [b]) => a - b)) {
          add(String(value), question.numeric ? Number(isNumberRight(value, question.numeric)) as 0 | 1 : "", n);
        }
        if (!counts.size) none();
        break;
      }
      case "word_cloud":
        for (const { text, count } of groupAnswers(results.answers, (word) => word)) add(text, "", count);
        if (!results.answers.length) none();
        break;
      default:
        for (const id of choiceIds(question)) {
          const option = question.options.find((entry) => entry.id === id);
          const correct = question.correctOptionIds.length ? Number(question.correctOptionIds.includes(id)) : "";
          add(option?.text ?? id, correct as number | "", results.counts[id] ?? 0);
        }
    }
  });
  return `\uFEFF${rows.map((row) => row.map(cell).join(";")).join("\r\n")}\r\n`;
}
