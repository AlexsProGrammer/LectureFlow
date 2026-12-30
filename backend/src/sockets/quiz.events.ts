import { eq } from "drizzle-orm";
import {
  QuizAnswerSchema,
  QuizControlSchema,
  QuizStartSchema,
  type QuizRevealed,
  type QuizSnapshot,
} from "@lectureflow/shared";
import { db } from "../db/index.js";
import { media, questions } from "../db/schema.js";
import { AppError } from "../lib/errors.js";
import { requireQuiz } from "../services/quizAccess.js";
import {
  addChoiceAnswer,
  addTextAnswer,
  deleteQuizState,
  getOpenTextAnswers,
  getOwnAnswer,
  getQuestionAnswers,
  getQuizState,
  initQuiz,
  publicQuestion,
  setCurrentQuestion,
  setFinished,
  setRevealed,
  type QuizQuestionData,
  type QuizStateData,
} from "../services/redisQuizState.js";
import type { Room } from "../services/rooms.js";
import { flushQuizResults } from "../services/syncService.js";
import { handle } from "./handler.js";
import type { Viewer } from "./snapshot.js";
import { channels, type AppSocket } from "./types.js";

const CONTROL_LIMIT = { max: 30, seconds: 10 };

export async function quizSnapshot(room: Room, viewer: Viewer): Promise<QuizSnapshot | null> {
  const state = await getQuizState(room.code);
  const question = state?.questions[state.currentQuestionIndex];
  if (!state || !question) return null;
  const sees = viewer.role === "host" || state.revealed;
  const choice = question.type === "multiple_choice";
  return {
    quizId: state.quizId,
    title: state.title,
    question: publicQuestion(question),
    currentQuestionIndex: state.currentQuestionIndex,
    totalQuestions: state.questions.length,
    finished: state.finished,
    solution: state.revealed ? { correctAnswer: question.correct_answer } : null,
    myAnswer: await getOwnAnswer(room.code, question.id, viewer.participantId),
    mcResults: sees && choice ? await getQuestionAnswers(room.code, question.id) : null,
    openTextAnswers: sees && !choice ? await getOpenTextAnswers(room.code, question.id) : [],
  };
}

/** The state of a quiz that is running and has a question on screen or behind it. */
async function requireState(code: string): Promise<{ state: QuizStateData; current: QuizQuestionData }> {
  const state = await getQuizState(code);
  const current = state?.questions[state.currentQuestionIndex];
  if (!state || !current) throw new AppError("QUIZ_NOT_ACTIVE", 409);
  return { state, current };
}

async function loadQuestions(quizId: string): Promise<QuizQuestionData[]> {
  const rows = await db.select().from(questions).where(eq(questions.quiz_id, quizId));
  const mediaRecords = rows.length
    ? await db.select().from(media).where(eq(media.question_id, rows[0].id))
    : [];
  return rows.map((q) => {
    const file = mediaRecords.find((m) => m.question_id === q.id);
    return {
      id: q.id,
      type: q.type,
      content: q.content,
      options: q.options as string[] | null,
      correct_answer: q.correct_answer,
      media: file ? { id: file.id, file_path: file.file_path, type: file.type } : null,
    };
  });
}

export function registerQuizEvents(socket: AppSocket) {
  handle(
    socket,
    "quiz:start",
    { schema: QuizStartSchema, role: "host", limit: { max: 10, seconds: 60 } },
    async ({ io, room, user }, { quizId }) => {
      const quiz = await requireQuiz(quizId, user!);
      const quizQuestions = await loadQuestions(quiz.id);
      if (quizQuestions.length === 0) throw new AppError("QUIZ_EMPTY", 409);

      await initQuiz(room.code, quiz.id, quiz.title, quizQuestions);
      io.to(channels.all(room.code)).emit("quiz:started", {
        quizId: quiz.id,
        title: quiz.title,
        question: publicQuestion(quizQuestions[0]),
        totalQuestions: quizQuestions.length,
        currentQuestionIndex: 0,
      });
      return {};
    },
  );

  handle(
    socket,
    "quiz:answer",
    { schema: QuizAnswerSchema, role: "participant", limit: { max: 10, seconds: 10 } },
    async ({ io, room, participantId }, { questionId, answer }) => {
      const { state, current } = await requireState(room.code);
      if (state.finished || current.id !== questionId) throw new AppError("QUESTION_NOT_ACTIVE", 409);
      const host = io.to(channels.host(room.code));

      if (current.type === "multiple_choice") {
        if (!current.options?.includes(answer)) throw new AppError("VALIDATION_FAILED", 400);
        await addChoiceAnswer(room.code, questionId, participantId, answer);
        const results = await getQuestionAnswers(room.code, questionId);
        host.emit("quiz:answers", { questionId, type: "multiple_choice", results });
      } else {
        await addTextAnswer(room.code, questionId, participantId, answer);
        const answers = await getOpenTextAnswers(room.code, questionId);
        host.emit("quiz:answers", { questionId, type: "open_text", answers });
      }
      return {};
    },
  );

  handle(
    socket,
    "quiz:next",
    { schema: QuizControlSchema, role: "host", limit: CONTROL_LIMIT },
    async ({ io, room }) => {
      const { state } = await requireState(room.code);
      const nextIndex = state.currentQuestionIndex + 1;
      const totalQuestions = state.questions.length;

      if (nextIndex >= totalQuestions) {
        await setFinished(room.code);
        io.to(channels.all(room.code)).emit("quiz:question", { finished: true, totalQuestions });
        return {};
      }
      await setCurrentQuestion(room.code, nextIndex);
      io.to(channels.all(room.code)).emit("quiz:question", {
        question: publicQuestion(state.questions[nextIndex]),
        currentQuestionIndex: nextIndex,
        totalQuestions,
      });
      return {};
    },
  );

  handle(
    socket,
    "quiz:reveal",
    { schema: QuizControlSchema, role: "host", limit: CONTROL_LIMIT },
    async ({ io, room }) => {
      const { current } = await requireState(room.code);
      await setRevealed(room.code);
      const shared = { questionId: current.id, correctAnswer: current.correct_answer };
      const revealed: QuizRevealed =
        current.type === "multiple_choice"
          ? { ...shared, type: current.type, results: await getQuestionAnswers(room.code, current.id) }
          : { ...shared, type: current.type, results: await getOpenTextAnswers(room.code, current.id) };
      io.to(channels.all(room.code)).emit("quiz:revealed", revealed);
      return {};
    },
  );

  handle(
    socket,
    "quiz:end",
    { schema: QuizControlSchema, role: "host", limit: CONTROL_LIMIT },
    async ({ io, room }) => {
      const { state } = await requireState(room.code);
      await flushQuizResults(room.code, state);
      await deleteQuizState(room.code);
      io.to(channels.all(room.code)).emit("quiz:ended", { quizId: state.quizId });
      return {};
    },
  );
}
