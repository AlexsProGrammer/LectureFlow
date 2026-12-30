import {
  QuizAnswerSchema,
  QuizControlSchema,
  QuizStartSchema,
  type QuizRevealed,
  type QuizSnapshot,
} from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import { getQuiz } from "../services/quizzes.js";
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

const solutionOf = ({ correctOptionIds, explanation }: QuizQuestionData) => ({ correctOptionIds, explanation });

export async function quizSnapshot(room: Room, viewer: Viewer): Promise<QuizSnapshot | null> {
  const state = await getQuizState(room.code);
  const question = state?.questions[state.currentQuestionIndex];
  if (!state || !question) return null;
  const sees = viewer.role === "host" || state.revealed;
  const choice = question.type !== "open_text";
  return {
    quizId: state.quizId,
    title: state.title,
    question: publicQuestion(question),
    currentQuestionIndex: state.currentQuestionIndex,
    totalQuestions: state.questions.length,
    finished: state.finished,
    solution: state.revealed ? solutionOf(question) : null,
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

export function registerQuizEvents(socket: AppSocket) {
  handle(
    socket,
    "quiz:start",
    { schema: QuizStartSchema, role: "host", limit: { max: 10, seconds: 60 } },
    async ({ io, room, user }, { quizId }) => {
      const quiz = await getQuiz(quizId, user!);
      if (quiz.questions.length === 0) throw new AppError("QUIZ_EMPTY", 409);
      const quizQuestions: QuizQuestionData[] = quiz.questions.map(({ media, timeLimitSeconds: _, ...question }) => ({
        ...question,
        media: media && { url: media.url, width: media.width, height: media.height },
      }));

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

      if (current.type !== "open_text") {
        if (!current.options.some((option) => option.id === answer)) throw new AppError("INVALID_OPTION", 400);
        await addChoiceAnswer(room.code, questionId, participantId, answer);
        const results = await getQuestionAnswers(room.code, questionId);
        host.emit("quiz:answers", { questionId, type: "choice", results });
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
      const shared = { questionId: current.id, ...solutionOf(current) };
      const revealed: QuizRevealed =
        current.type !== "open_text"
          ? { ...shared, type: "choice", results: await getQuestionAnswers(room.code, current.id) }
          : { ...shared, type: "open_text", results: await getOpenTextAnswers(room.code, current.id) };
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
