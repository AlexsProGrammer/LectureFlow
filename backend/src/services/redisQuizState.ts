import type { QuizQuestion } from "@lectureflow/shared";
import { redis } from "../plugins/redis.js";
import { toCounts } from "../utils/redisCounts.js";
import { registerKey } from "./rooms.js";

export interface QuizQuestionData extends QuizQuestion {
  correct_answer: string | null;
}

export interface QuizStateData {
  quizId: string;
  title: string;
  questions: QuizQuestionData[];
  currentQuestionIndex: number;
  /** The host has moved past the last question. */
  finished: boolean;
  /** The solution of the current question is visible to everyone. */
  revealed: boolean;
  startedAt: string;
}

const stateKey = (code: string) => `quiz_state:${code}`;
const countsKey = (code: string, questionId: string) => `quiz_answers:${code}:${questionId}`;
const textsKey = (code: string, questionId: string) => `quiz_open_answers:${code}:${questionId}`;
/** Latest answer of each participant, so that a reload shows it again. */
const ownKey = (code: string, questionId: string) => `quiz_own:${code}:${questionId}`;

/** What participants may know about a question. */
export const publicQuestion = ({ id, type, content, options, media }: QuizQuestionData): QuizQuestion => ({
  id,
  type,
  content,
  options,
  media,
});

async function writeState(code: string, fields: Record<string, string>) {
  await redis.hset(stateKey(code), fields);
  await registerKey(code, stateKey(code));
}

export async function initQuiz(code: string, quizId: string, title: string, questions: QuizQuestionData[]) {
  // A quiz that is replaced must not leave its votes behind.
  await deleteQuizState(code);
  await writeState(code, {
    quizId,
    title,
    questions: JSON.stringify(questions),
    currentQuestionIndex: "0",
    finished: "0",
    revealed: "0",
    startedAt: Date.now().toString(),
  });
}

export async function getQuizState(code: string): Promise<QuizStateData | null> {
  const raw = await redis.hgetall(stateKey(code));
  if (!raw.quizId) return null;
  return {
    quizId: raw.quizId,
    title: raw.title,
    questions: JSON.parse(raw.questions),
    currentQuestionIndex: Number(raw.currentQuestionIndex),
    finished: raw.finished === "1",
    revealed: raw.revealed === "1",
    startedAt: raw.startedAt,
  };
}

export const setCurrentQuestion = (code: string, index: number) =>
  writeState(code, { currentQuestionIndex: String(index), revealed: "0" });
export const setFinished = (code: string) => writeState(code, { finished: "1" });
export const setRevealed = (code: string) => writeState(code, { revealed: "1" });

export async function addChoiceAnswer(code: string, questionId: string, participantId: string, option: string) {
  await redis.hincrby(countsKey(code, questionId), option, 1);
  await registerKey(code, countsKey(code, questionId));
  await setOwnAnswer(code, questionId, participantId, option);
}

export async function addTextAnswer(code: string, questionId: string, participantId: string, text: string) {
  await redis.rpush(textsKey(code, questionId), text);
  await registerKey(code, textsKey(code, questionId));
  await setOwnAnswer(code, questionId, participantId, text);
}

async function setOwnAnswer(code: string, questionId: string, participantId: string, answer: string) {
  await redis.hset(ownKey(code, questionId), participantId, answer);
  await registerKey(code, ownKey(code, questionId));
}

export const getOwnAnswer = (code: string, questionId: string, participantId: string) =>
  redis.hget(ownKey(code, questionId), participantId);

export async function getQuestionAnswers(code: string, questionId: string): Promise<Record<string, number>> {
  return toCounts(await redis.hgetall(countsKey(code, questionId)));
}

export const getOpenTextAnswers = (code: string, questionId: string) =>
  redis.lrange(textsKey(code, questionId), 0, -1);

export async function deleteQuizState(code: string): Promise<void> {
  const state = await getQuizState(code);
  if (!state) return;
  const answers = state.questions.flatMap(({ id }) => [countsKey(code, id), textsKey(code, id), ownKey(code, id)]);
  await redis.del(stateKey(code), ...answers);
}
