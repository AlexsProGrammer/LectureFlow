import type { Server, Socket } from "socket.io";
import { safeOn } from "./safeOn.js";
import { requireHost, socketMessage } from "./auth.js";
import { AppError } from "../lib/errors.js";
import { requireQuiz } from "../services/quizAccess.js";
import { db } from "../db/index.js";
import { questions, media } from "../db/schema.js";
import { eq } from "drizzle-orm";
import {
  initQuiz,
  getQuizState,
  setCurrentQuestion,
  incrementAnswer,
  pushOpenTextAnswer,
  getQuestionAnswers,
  getOpenTextAnswers,
  deleteQuizState,
  isQuizActive,
  type QuizQuestionData,
} from "../services/redisQuizState.js";
import { flushQuizResults } from "../services/syncService.js";

export function registerQuizEvents(io: Server, socket: Socket) {
  safeOn<{ roomCode: string; quizId: string }>(socket, "start_quiz", async ({ roomCode, quizId }) => {
    const user = await requireHost(socket, roomCode);
    if (!user) return;

    let quiz;
    try {
      quiz = await requireQuiz(quizId, user);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      return socket.emit("error", { message: socketMessage(err) });
    }

    const quizQuestions = await db
      .select({
        id: questions.id,
        type: questions.type,
        content: questions.content,
        options: questions.options,
        correct_answer: questions.correct_answer,
      })
      .from(questions)
      .where(eq(questions.quiz_id, quizId));

    if (quizQuestions.length === 0) {
      return socket.emit("error", { message: "Quiz has no questions" });
    }

    const questionIds = quizQuestions.map((q) => q.id);
    const mediaRecords = questionIds.length > 0
      ? await db
          .select()
          .from(media)
          .where(eq(media.question_id, questionIds[0]))
      : [];

    const questionsWithData: QuizQuestionData[] = quizQuestions.map((q) => {
      const questionMedia = mediaRecords.find((m) => m.question_id === q.id);
      return {
        id: q.id,
        type: q.type as "multiple_choice" | "open_text",
        content: q.content,
        options: q.options as string[] | null,
        correct_answer: q.correct_answer,
        media: questionMedia
          ? { id: questionMedia.id, file_path: questionMedia.file_path, type: questionMedia.type }
          : null,
      };
    });

    await initQuiz(roomCode, quizId, quiz.title, questionsWithData);

    const firstQuestion = questionsWithData[0];
    const { correct_answer: _, ...questionForStudents } = firstQuestion;

    io.to(roomCode).emit("quiz_started", {
      quizId,
      title: quiz.title,
      question: questionForStudents,
      totalQuestions: questionsWithData.length,
      currentQuestionIndex: 0,
    });
  });

  safeOn<{ roomCode: string; questionId: string; answer: string }>(socket, "submit_answer", async ({ roomCode, questionId, answer }) => {
    if (!(await isQuizActive(roomCode))) {
      return socket.emit("error", { message: "No active quiz in this room" });
    }

    const state = await getQuizState(roomCode);
    if (!state) return;

    const currentQuestion = state.questions[state.currentQuestionIndex];
    if (!currentQuestion || currentQuestion.id !== questionId) {
      return socket.emit("error", { message: "This question is not currently active" });
    }

    if (currentQuestion.type === "multiple_choice") {
      await incrementAnswer(roomCode, questionId, answer);
      const results = await getQuestionAnswers(roomCode, questionId);
      socket.to(roomCode).emit("quiz_answer_update", {
        questionId,
        type: "multiple_choice",
        results,
      });
    } else {
      await pushOpenTextAnswer(roomCode, questionId, answer);
      const answers = await getOpenTextAnswers(roomCode, questionId);
      socket.to(roomCode).emit("quiz_answer_update", {
        questionId,
        type: "open_text",
        answers,
      });
    }
  });

  safeOn<{ roomCode: string }>(socket, "next_question", async ({ roomCode }) => {
    if (!(await requireHost(socket, roomCode))) return;

    const state = await getQuizState(roomCode);
    if (!state || state.status !== "active") {
      return socket.emit("error", { message: "No active quiz" });
    }

    const nextIndex = state.currentQuestionIndex + 1;

    if (nextIndex >= state.questions.length) {
      io.to(roomCode).emit("quiz_question_changed", {
        finished: true,
        totalQuestions: state.questions.length,
      });
      return;
    }

    await setCurrentQuestion(roomCode, nextIndex);
    const nextQuestion = state.questions[nextIndex];
    const { correct_answer: _, ...questionForStudents } = nextQuestion;

    io.to(roomCode).emit("quiz_question_changed", {
      question: questionForStudents,
      currentQuestionIndex: nextIndex,
      totalQuestions: state.questions.length,
    });
  });

  safeOn<{ roomCode: string }>(socket, "reveal_solution", async ({ roomCode }) => {
    if (!(await requireHost(socket, roomCode))) return;

    const state = await getQuizState(roomCode);
    if (!state || state.status !== "active") {
      return socket.emit("error", { message: "No active quiz" });
    }

    const currentQuestion = state.questions[state.currentQuestionIndex];
    if (!currentQuestion) return;

    let results: Record<string, number> | string[] = {};
    if (currentQuestion.type === "multiple_choice") {
      results = await getQuestionAnswers(roomCode, currentQuestion.id);
    } else {
      results = await getOpenTextAnswers(roomCode, currentQuestion.id);
    }

    io.to(roomCode).emit("quiz_solution_revealed", {
      questionId: currentQuestion.id,
      correctAnswer: currentQuestion.correct_answer,
      type: currentQuestion.type,
      results,
    });
  });

  safeOn<{ roomCode: string }>(socket, "end_quiz", async ({ roomCode }) => {
    if (!(await requireHost(socket, roomCode))) return;

    const state = await getQuizState(roomCode);
    if (!state) {
      return socket.emit("error", { message: "No quiz state found" });
    }

    try {
      await flushQuizResults(roomCode, state);
      await deleteQuizState(roomCode);
      io.to(roomCode).emit("quiz_ended", { quizId: state.quizId });
    } catch (err) {
      console.error("Failed to flush quiz results:", err);
      socket.emit("error", { message: "Failed to save quiz results" });
    }
  });
}
