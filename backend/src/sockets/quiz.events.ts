import {
  QuizAnswerSchema,
  QuizControlSchema,
  QuizHideAnswerSchema,
  QuizStartAdhocSchema,
  QuizStartSchema,
  QuizStartTimerSchema,
  QuizStepSchema,
  answerKind,
  type QuizQuestion,
  type QuizState,
} from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import { logFailure } from "../lib/log.js";
import {
  DEADLINE_GRACE_MS,
  addTime,
  answer,
  answeredBy,
  answeredCount,
  autoReveal,
  finish,
  getAnswerCounts,
  getLiveQuiz,
  getOpenAnswers,
  hasAnswered,
  hideAnswer,
  next,
  removeQuiz,
  reveal,
  saveRun,
  startQuiz,
  startTimer,
  stopTimer,
  type LiveQuestion,
  type LiveQuiz,
} from "../services/liveQuiz.js";
import { releasedAnswers } from "../services/present.js";
import { adhocQuestion, getQuiz } from "../services/quizzes.js";
import { onRoomClose, type Room } from "../services/rooms.js";
import { throttleRoom } from "../services/throttle.js";
import { handle } from "./handler.js";
import { countParticipants } from "./presence.js";
import { autoShow } from "./present.events.js";
import type { Viewer } from "./snapshot.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

const UPDATE_INTERVAL_MS = 250;
const CONTROL_LIMIT = { max: 30, seconds: 10 };
const START_LIMIT = { max: 10, seconds: 60 };

const autoRevealTimers = new Map<string, NodeJS.Timeout>();

function clearAutoReveal(code: string) {
  const timer = autoRevealTimers.get(code);
  if (timer) {
    clearTimeout(timer);
    autoRevealTimers.delete(code);
  }
}

export function clearQuizTimers() {
  for (const code of [...autoRevealTimers.keys()]) clearAutoReveal(code);
}

onRoomClose(async (room) => clearAutoReveal(room.code));

function syncAutoReveal(io: AppServer, code: string, quiz: LiveQuiz) {
  clearAutoReveal(code);
  if (quiz.phase !== "question" || quiz.deadline === null || !quiz.autoReveal) return;
  const { index, deadline } = quiz;
  const delay = Math.max(0, deadline + DEADLINE_GRACE_MS - Date.now());
  const timer = setTimeout(() => {
    autoRevealTimers.delete(code);
    autoReveal(code, index, deadline)
      .then(() => sendState(io, code))
      .catch((error) => {
        if (error instanceof AppError && (error.code === "STALE_ACTION" || error.code === "QUIZ_NOT_ACTIVE")) return;
        logFailure("quiz auto-reveal failed", error);
      });
  }, delay).unref();
  autoRevealTimers.set(code, timer);
}

/** What participants may know about a question. Fields are listed, never removed. */
const toParticipantQuestion = ({ id, type, content, options, media, imageAlt, scale }: LiveQuestion): QuizQuestion => ({
  id,
  type,
  content,
  options,
  media,
  imageAlt,
  scale: scale ?? null,
});

/**
 * What the projector shows of the open answers: only those the host released,
 * also before the solution is revealed.
 */
async function releasedOf(code: string, questionId: string) {
  const [answers, released] = await Promise.all([getOpenAnswers(code, questionId), releasedAnswers(code)]);
  const shown = new Set(released);
  return answers.filter((answer) => shown.has(answer.id));
}

/**
 * The quiz as the host or everybody else may see it, without what differs per
 * person. The projector is treated like a participant: the first row can read it.
 */
async function viewOf(code: string, quiz: LiveQuiz, role: Viewer["role"]): Promise<QuizState> {
  const host = role === "host";
  const finished = quiz.phase === "finished";
  const question = finished ? null : quiz.questions[quiz.index];
  const solved = !!question && (host || quiz.phase === "revealed");
  const kind = question && answerKind(question.type);
  /** Answered by typing, so there are texts instead of counts. */
  const typed = !!kind && kind !== "options";
  return {
    runId: quiz.runId,
    version: quiz.version,
    title: quiz.title,
    phase: quiz.phase,
    shuffle: quiz.shuffle,
    index: quiz.index,
    total: quiz.questions.length,
    question: question && toParticipantQuestion(question),
    deadline: quiz.deadline,
    timerDurationMs: quiz.timerDurationMs,
    autoReveal: quiz.autoReveal,
    serverNow: Date.now(),
    hasAnswered: false,
    answered: question ? await answeredCount(code, question.id) : 0,
    solution: solved
      ? {
          correctOptionIds: question.correctOptionIds,
          numeric: question.numeric ?? null,
          explanation: question.explanation,
        }
      : null,
    counts: solved && !typed ? (await getAnswerCounts(code, question.id)).counts : null,
    openAnswers:
      // Numbers and words reach the projector with the solution, so that the host can hide words first.
      role === "presenter" && question?.type === "open_text"
        ? await releasedOf(code, question.id)
        : solved && typed
          ? await getOpenAnswers(code, question.id)
          : null,
    summary: finished
      ? quiz.questions.map(({ id, type, correctOptionIds, numeric }) => ({
          questionId: id,
          type,
          correctOptionIds,
          numeric: numeric ?? null,
        }))
      : null,
    ...(host ? { saved: finished && quiz.savedAt !== null } : {}),
  };
}

export async function quizSnapshot(room: Room, viewer: Viewer, io?: AppServer): Promise<QuizState | null> {
  const quiz = await getLiveQuiz(room.code);
  if (!quiz) return null;
  if (io && quiz.phase === "question" && quiz.deadline !== null && quiz.autoReveal && !autoRevealTimers.has(room.code)) {
    syncAutoReveal(io, room.code, quiz);
  }
  const view = await viewOf(room.code, quiz, viewer.role);
  if (viewer.role === "participant" && view.question) {
    view.hasAnswered = await hasAnswered(room.code, view.question.id, viewer.participantId);
  }
  return view;
}

/** After an answer was released or taken back. */
export async function sendPresenterQuiz(io: AppServer, code: string) {
  const quiz = await getLiveQuiz(code);
  if (quiz) io.to(channels.presenter(code)).emit("quiz:state", await viewOf(code, quiz, "presenter"));
}

/** Sends everyone the state they may see. */
async function sendState(io: AppServer, code: string) {
  const quiz = await getLiveQuiz(code);
  if (!quiz) {
    clearAutoReveal(code);
    return;
  }
  syncAutoReveal(io, code, quiz);
  io.to(channels.host(code)).emit("quiz:state", await viewOf(code, quiz, "host"));

  const view = await viewOf(code, quiz, "participant");
  const answered = view.question ? await answeredBy(code, view.question.id) : [];
  const theirs = answered.map((participantId) => channels.participant(code, participantId));
  // An empty list of channels would address everybody.
  if (theirs.length) io.to(theirs).emit("quiz:state", { ...view, hasAnswered: true });
  io.to(channels.participants(code)).except(theirs).emit("quiz:state", view);
  await sendPresenterQuiz(io, code);
}

/** How many have answered, and for the host what. Bundled, as answers come in bursts. */
function announceAnswers(io: AppServer, code: string) {
  throttleRoom(code, "quiz:answers", UPDATE_INTERVAL_MS, async () => {
    const quiz = await getLiveQuiz(code);
    if (!quiz || quiz.phase === "finished") return;
    const question = quiz.questions[quiz.index];
    const [answered, participants] = await Promise.all([
      answeredCount(code, question.id),
      countParticipants(io, code),
    ]);
    io.to(channels.all(code)).emit("quiz:progress", { runId: quiz.runId, index: quiz.index, answered, participants });
    if (answerKind(question.type) === "options") {
      const { counts } = await getAnswerCounts(code, question.id);
      io.to(channels.host(code)).emit("quiz:results", { questionId: question.id, counts });
    }
  });
}

/** Stores the results and tells everyone the state, also if that failed. */
async function saveAndSend(io: AppServer, room: Room) {
  try {
    await saveRun(room);
  } finally {
    await sendState(io, room.code);
  }
}

export function registerQuizEvents(socket: AppSocket) {
  handle(
    socket,
    "quiz:start",
    { schema: QuizStartSchema, role: "host", watching: true, feature: "quiz", limit: START_LIMIT },
    async ({ io, room, user }, { quizId, questionId, shuffle }) => {
      // Results belong to an account, which a guest room does not have.
      if (!user || !room.ownerId) throw new AppError("FORBIDDEN", 403);
      const quiz = await getQuiz(quizId, user);
      const asked = quiz.questions.filter((question) => !questionId || question.id === questionId);
      if (asked.length === 0) throw new AppError(questionId ? "QUIZ_CHANGED" : "QUIZ_EMPTY", 409);
      const questions: LiveQuestion[] = asked.map(({ media, ...question }) => ({
        ...question,
        media: media && { url: media.url, width: media.width, height: media.height },
      }));
      await startQuiz(room.code, quiz.id, quiz.title, questions, shuffle);
      await sendState(io, room.code);
      await autoShow(io, room.code, { view: "quiz" });
      return {};
    },
  );

  handle(
    socket,
    "quiz:startAdhoc",
    { schema: QuizStartAdhocSchema, role: "host", watching: true, feature: "quiz", limit: START_LIMIT },
    async ({ io, room, user }, { title, question }) => {
      if (!user || !room.ownerId) throw new AppError("FORBIDDEN", 403);
      await startQuiz(room.code, "", title, [await adhocQuestion(user, question)]);
      await sendState(io, room.code);
      await autoShow(io, room.code, { view: "quiz" });
      return {};
    },
  );

  handle(
    socket,
    "quiz:answer",
    { schema: QuizAnswerSchema, role: "participant", feature: "quiz", limit: { max: 10, seconds: 10 } },
    async ({ io, room, role, participantId }, data) => {
      if (role === "host") throw new AppError("FORBIDDEN", 403);
      for (const added of await answer(room.code, participantId, data)) {
        io.to(channels.host(room.code)).emit("quiz:openAnswer", { questionId: data.questionId, ...added });
      }
      announceAnswers(io, room.code);
      return {};
    },
  );

  handle(
    socket,
    "quiz:startTimer",
    { schema: QuizStartTimerSchema, role: "host", watching: true, feature: "quiz", limit: CONTROL_LIMIT },
    async ({ io, room }, { expectedIndex, seconds, autoReveal: shouldAutoReveal }) => {
      await startTimer(room.code, expectedIndex, seconds, shouldAutoReveal);
      await sendState(io, room.code);
      return {};
    },
  );

  for (const [event, step] of [
    ["quiz:reveal", reveal],
    ["quiz:addTime", addTime],
    ["quiz:stopTimer", stopTimer],
  ] as const) {
    handle(
      socket,
      event,
      { schema: QuizStepSchema, role: "host", watching: true, feature: "quiz", limit: CONTROL_LIMIT },
      async ({ io, room }, data) => {
      await step(room.code, data.expectedIndex);
      await sendState(io, room.code);
      return {};
    });
  }

  handle(
    socket,
    "quiz:next",
    { schema: QuizStepSchema, role: "host", watching: true, feature: "quiz", limit: CONTROL_LIMIT },
    async ({ io, room }, { expectedIndex }) => {
      if ((await next(room.code, expectedIndex)) === "finished") await saveAndSend(io, room);
      else await sendState(io, room.code);
      return {};
    },
  );

  handle(
    socket,
    "quiz:hideAnswer",
    { schema: QuizHideAnswerSchema, role: "host", feature: "quiz", limit: CONTROL_LIMIT },
    async ({ io, room }, { answerId }) => {
      await hideAnswer(room.code, answerId);
      await sendState(io, room.code);
      return {};
    },
  );

  handle(
    socket,
    "quiz:save",
    { schema: QuizControlSchema, role: "host", limit: CONTROL_LIMIT },
    async ({ io, room }) => {
      const quiz = await getLiveQuiz(room.code);
      if (!quiz) throw new AppError("QUIZ_NOT_ACTIVE", 409);
      if (quiz.phase !== "finished") throw new AppError("STALE_ACTION", 409);
      await saveAndSend(io, room);
      return {};
    },
  );

  handle(
    socket,
    "quiz:end",
    { schema: QuizControlSchema, role: "host", watching: true, limit: CONTROL_LIMIT },
    async ({ io, room }) => {
      // Close answering first, so that the stored numbers are final.
      await finish(room.code);
      try {
        await saveRun(room);
      } catch (error) {
        await sendState(io, room.code);
        throw error;
      }
      const quiz = await getLiveQuiz(room.code);
      clearAutoReveal(room.code);
      if (quiz) await removeQuiz(room.code, quiz);
      io.to(channels.all(room.code)).emit("quiz:ended", {});
      return {};
    },
  );
}
