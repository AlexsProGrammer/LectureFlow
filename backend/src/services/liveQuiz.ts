/**
 * The running quiz of a room, in Redis. Every change of the phase and every
 * answer is one Lua script, so that nothing can slip in between check and write.
 */
import { randomUUID } from "node:crypto";
import { nanoid } from "nanoid";
import {
  answerKind,
  choiceIds,
  NUMBER_EPSILON,
  type OpenAnswer,
  type QuizPhase,
  type RunQuestion,
} from "@lectureflow/shared";
import { LIMITS } from "@lectureflow/shared/limits";
import { answerKey } from "@lectureflow/shared/answers";
import { AppError } from "../lib/errors.js";
import { redis } from "../plugins/redis.js";
import { logFailure } from "../lib/log.js";
import { recordFailedSave } from "./metrics.js";
import { toCounts } from "../utils/redisCounts.js";
import { storeRun } from "./quizRuns.js";
import { onRoomClose, registerKey, roomsEndingWithin, type Room } from "./rooms.js";

/** A question as copied at the start. */
export type LiveQuestion = RunQuestion & { timeLimitSeconds: number | null };

export interface LiveQuiz {
  runId: string;
  quizId: string;
  title: string;
  phase: QuizPhase;
  index: number;
  version: number;
  startedAt: number;
  finishedAt: number | null;
  deadline: number | null;
  timerDurationMs: number | null;
  autoReveal: boolean;
  /** When the results were last stored. */
  savedAt: number | null;
  shuffle: boolean;
  questions: LiveQuestion[];
}

/** An answer that arrives this long after the deadline still counts: it was sent in time. */
export const DEADLINE_GRACE_MS = 1000;
/** Results are stored this long before a room ends, while its data certainly exists. */
const SAVE_BEFORE_END_MS = 5 * 60 * 1000;
/** Field of the counts that no option ID can have. */
const CORRECT = "=correct";

const quizKey = (code: string) => `room:${code}:quiz`;
const questionsKey = (code: string) => `room:${code}:quiz:questions`;
const votersKey = (code: string, questionId: string) => `room:${code}:quiz:${questionId}:voters`;
const countsKey = (code: string, questionId: string) => `room:${code}:quiz:${questionId}:counts`;
const openKey = (code: string, questionId: string) => `room:${code}:quiz:${questionId}:open`;
const answerKeys = (code: string, questionId: string) =>
  [votersKey(code, questionId), countsKey(code, questionId), openKey(code, questionId)] as const;

/** Sets the deadline of the question that is about to be shown. */
const SHOW = `
local function show(index, now)
  redis.call('hset', KEYS[1], 'index', index, 'phase', 'question')
  redis.call('hdel', KEYS[1], 'deadline', 'timerDurationMs', 'autoReveal')
  local limit = cjson.decode(redis.call('hget', KEYS[1], 'meta:' .. index)).timeLimit
  if limit then
    local durationMs = limit * 1000
    redis.call('hset', KEYS[1], 'deadline', now + durationMs, 'timerDurationMs', durationMs, 'autoReveal', '1')
  end
end`;

const FINISH_FUNCTION = `
local function finish(now)
  redis.call('hset', KEYS[1], 'phase', 'finished', 'finishedAt', now)
  redis.call('hdel', KEYS[1], 'deadline', 'timerDurationMs', 'autoReveal', 'savedAt')
end`;

// A finished quiz whose results are stored may be replaced, a running one not.
const START = `${SHOW}
if redis.call('exists', KEYS[1]) == 1 then
  local old = redis.call('hmget', KEYS[1], 'phase', 'savedAt')
  if old[1] ~= 'finished' or not old[2] then return 0 end
end
for i = 1, #KEYS do redis.call('del', KEYS[i]) end
redis.call('set', KEYS[2], ARGV[1])
for i = 3, #ARGV, 2 do redis.call('hset', KEYS[1], ARGV[i], ARGV[i + 1]) end
show(0, tonumber(ARGV[2]))
return 1`;

/** Common start of the host's steps: the question they saw must still be the current one. */
const EXPECT = `
local state = redis.call('hmget', KEYS[1], 'phase', 'index', 'total', 'deadline', 'timerDurationMs', 'autoReveal')
if not state[1] then return 'QUIZ_NOT_ACTIVE' end
if state[1] == 'finished' or state[2] ~= ARGV[1] then return 'STALE_ACTION' end`;

const REVEAL = `${EXPECT}
if state[1] ~= 'question' then return 'STALE_ACTION' end
redis.call('hset', KEYS[1], 'phase', 'revealed')
redis.call('hdel', KEYS[1], 'deadline', 'timerDurationMs', 'autoReveal')
redis.call('hincrby', KEYS[1], 'version', 1)
return 'OK'`;

const AUTO_REVEAL = `${EXPECT}
if state[1] ~= 'question' or state[6] ~= '1' or state[4] ~= ARGV[2] then return 'STALE_ACTION' end
redis.call('hset', KEYS[1], 'phase', 'revealed')
redis.call('hdel', KEYS[1], 'deadline', 'timerDurationMs', 'autoReveal')
redis.call('hincrby', KEYS[1], 'version', 1)
return 'OK'`;

const NEXT = `${SHOW}${FINISH_FUNCTION}${EXPECT}
redis.call('hincrby', KEYS[1], 'version', 1)
local index = tonumber(state[2]) + 1
if index >= tonumber(state[3]) then
  finish(ARGV[2])
  return 'finished'
end
show(index, tonumber(ARGV[2]))
return 'OK'`;

const START_TIMER = `${EXPECT}
if state[1] ~= 'question' then return 'STALE_ACTION' end
local durationMs = tonumber(ARGV[3])
local deadline = tonumber(ARGV[2]) + durationMs
redis.call('hset', KEYS[1], 'deadline', deadline, 'timerDurationMs', durationMs, 'autoReveal', ARGV[4])
redis.call('hincrby', KEYS[1], 'version', 1)
return 'OK'`;

const ADD_TIME = `${EXPECT}
if state[1] ~= 'question' or not state[4] then return 'STALE_ACTION' end
local now = tonumber(ARGV[2])
local addMs = tonumber(ARGV[3])
local oldDeadline = tonumber(state[4])
local newDeadline = math.max(oldDeadline, now) + addMs
local newDuration = oldDeadline > now and ((tonumber(state[5]) or (oldDeadline - now)) + addMs) or addMs
redis.call('hset', KEYS[1], 'deadline', newDeadline, 'timerDurationMs', newDuration)
redis.call('hincrby', KEYS[1], 'version', 1)
return 'OK'`;

const STOP_TIMER = `${EXPECT}
if state[1] ~= 'question' then return 'STALE_ACTION' end
redis.call('hdel', KEYS[1], 'deadline', 'timerDurationMs', 'autoReveal')
redis.call('hincrby', KEYS[1], 'version', 1)
return 'OK'`;

const FINISH = `${FINISH_FUNCTION}
local phase = redis.call('hget', KEYS[1], 'phase')
if not phase then return 0 end
if phase ~= 'finished' then
  finish(ARGV[1])
  redis.call('hincrby', KEYS[1], 'version', 1)
end
return 1`;

const MARK_SAVED = `
if redis.call('hget', KEYS[1], 'runId') ~= ARGV[1] then return 0 end
redis.call('hset', KEYS[1], 'savedAt', ARGV[2])
redis.call('hincrby', KEYS[1], 'version', 1)
return 1`;

const REMOVE = `
if redis.call('hget', KEYS[1], 'runId') ~= ARGV[1] then return 0 end
for i = 1, #KEYS do redis.call('del', KEYS[i]) end
return 1`;

// KEYS: quiz, voters, counts, typed answers.
// ARGV: participant, question ID, now, grace, kind of answer, chosen options and
// typed texts as JSON, answer ID, most typed answers.
const ANSWER = `
local state = redis.call('hmget', KEYS[1], 'phase', 'index', 'deadline')
if not state[1] then return 'QUIZ_NOT_ACTIVE' end
if state[1] ~= 'question' then return 'QUESTION_NOT_ACTIVE' end
local meta = cjson.decode(redis.call('hget', KEYS[1], 'meta:' .. state[2]))
if meta.id ~= ARGV[2] then return 'QUESTION_NOT_ACTIVE' end
if state[3] and tonumber(ARGV[3]) > tonumber(state[3]) + tonumber(ARGV[4]) then return 'QUESTION_NOT_ACTIVE' end

local kind = ARGV[5]
if meta.kind ~= kind then return 'INVALID_OPTION' end
local chosen = cjson.decode(ARGV[6])
local texts = cjson.decode(ARGV[7])
local right = 0
if kind ~= 'options' then
  if #texts == 0 or #chosen > 0 then return 'INVALID_OPTION' end
  if redis.call('sismember', KEYS[2], ARGV[1]) == 1 then return 'ALREADY_ANSWERED' end
  if redis.call('hlen', KEYS[4]) >= tonumber(ARGV[9]) then return 'ANSWER_LIMIT' end
  if meta.value and math.abs(tonumber(texts[1]) - meta.value) <= meta.tolerance + ${NUMBER_EPSILON} then right = 1 end
else
  if #texts > 0 or #chosen == 0 then return 'INVALID_OPTION' end
  if meta.type ~= 'multiple_choice' and #chosen ~= 1 then return 'INVALID_OPTION' end
  local known, correct, seen = {}, {}, {}
  for _, id in ipairs(meta.options) do known[id] = true end
  for _, id in ipairs(meta.correct) do correct[id] = true end
  for _, id in ipairs(chosen) do
    if not known[id] or seen[id] then return 'INVALID_OPTION' end
    seen[id] = true
    if correct[id] then right = right + 1 end
  end
  if right ~= #meta.correct or #chosen ~= #meta.correct then right = 0 end
end

if redis.call('sadd', KEYS[2], ARGV[1]) == 0 then return 'ALREADY_ANSWERED' end
for i, text in ipairs(texts) do
  redis.call('hset', KEYS[4], ARGV[8] .. '-' .. i, text)
end
for _, id in ipairs(chosen) do redis.call('hincrby', KEYS[3], id, 1) end
if right > 0 then redis.call('hincrby', KEYS[3], '${CORRECT}', 1) end
return 'OK'`;

export async function getLiveQuiz(code: string): Promise<LiveQuiz | null> {
  const [raw, questions] = await Promise.all([redis.hgetall(quizKey(code)), redis.get(questionsKey(code))]);
  if (!raw.runId || !questions) return null;
  const time = (value: string | undefined) => (value ? Number(value) : null);
  return {
    runId: raw.runId,
    quizId: raw.quizId,
    title: raw.title,
    phase: raw.phase as QuizPhase,
    index: Number(raw.index),
    version: Number(raw.version),
    startedAt: Number(raw.startedAt),
    finishedAt: time(raw.finishedAt),
    deadline: time(raw.deadline),
    timerDurationMs: time(raw.timerDurationMs),
    autoReveal: raw.autoReveal === "1",
    savedAt: time(raw.savedAt),
    shuffle: raw.shuffle === "1",
    questions: JSON.parse(questions),
  };
}

export const hasQuiz = async (code: string) => (await redis.exists(quizKey(code))) === 1;

/** Every key that answers to these questions can be stored under. */
const allAnswerKeys = (code: string, questions: { id: string }[]) =>
  [...new Set(questions.map((question) => question.id))].flatMap((id) => answerKeys(code, id));

/** Without a quiz ID it is a spontaneous question. */
export async function startQuiz(
  code: string,
  quizId: string,
  title: string,
  questions: LiveQuestion[],
  shuffle = false,
) {
  const old = await getLiveQuiz(code);
  // Question IDs stay the same from run to run, so old answers have to go.
  const keys = [quizKey(code), questionsKey(code), ...allAnswerKeys(code, [...(old?.questions ?? []), ...questions])];
  const now = Date.now();
  const fields = {
    runId: randomUUID(),
    quizId,
    title,
    total: questions.length,
    version: 1,
    startedAt: now,
    shuffle: shuffle ? 1 : 0,
    ...Object.fromEntries(
      questions.map((question, i) => [
        `meta:${i}`,
        JSON.stringify({
          id: question.id,
          type: question.type,
          kind: answerKind(question.type),
          options: choiceIds(question),
          ...question.numeric,
          correct: question.correctOptionIds,
          timeLimit: question.timeLimitSeconds ?? undefined,
        }),
      ]),
    ),
  };
  const started = await redis.eval(
    START, keys.length, ...keys, JSON.stringify(questions), now, ...Object.entries(fields).flat(),
  );
  if (started !== 1) throw new AppError("QUIZ_RUNNING", 409);
  await registerKey(code, quizKey(code), questionsKey(code));
}

async function step(script: string, code: string, ...args: (string | number)[]) {
  const outcome = (await redis.eval(script, 1, quizKey(code), ...args)) as
    | "OK" | "finished" | "STALE_ACTION" | "QUIZ_NOT_ACTIVE";
  if (outcome === "STALE_ACTION" || outcome === "QUIZ_NOT_ACTIVE") throw new AppError(outcome, 409);
  return outcome;
}

export const reveal = (code: string, expectedIndex: number) => step(REVEAL, code, expectedIndex);
export const autoReveal = (code: string, expectedIndex: number, expectedDeadline: number) =>
  step(AUTO_REVEAL, code, expectedIndex, expectedDeadline);
export const next = (code: string, expectedIndex: number) => step(NEXT, code, expectedIndex, Date.now());
export const startTimer = (code: string, expectedIndex: number, seconds: number, auto = true) =>
  step(START_TIMER, code, expectedIndex, Date.now(), seconds * 1000, auto ? "1" : "0");
export const addTime = (code: string, expectedIndex: number) =>
  step(ADD_TIME, code, expectedIndex, Date.now(), LIMITS.quizAddSeconds * 1000);
export const stopTimer = (code: string, expectedIndex: number) => step(STOP_TIMER, code, expectedIndex);

/** Closes answering for good, whatever the phase. */
export async function finish(code: string): Promise<void> {
  if ((await redis.eval(FINISH, 1, quizKey(code), Date.now())) !== 1) throw new AppError("QUIZ_NOT_ACTIVE", 409);
}

interface Given {
  questionId: string;
  optionIds?: string[];
  text?: string;
  number?: number;
  words?: string[];
}

/** What was typed, one entry per stored answer. */
function typed({ text, number, words }: Given) {
  if (text !== undefined) return { kind: "text", texts: [text] };
  if (number !== undefined) return { kind: "number", texts: [String(number)] };
  if (!words) return { kind: "options", texts: [] };
  // The same word twice from one person counts once.
  return { kind: "words", texts: [...new Map(words.map((word) => [answerKey(word), word])).values()] };
}

export async function answer(code: string, participantId: string, given: Given): Promise<OpenAnswer[]> {
  const { questionId, optionIds = [] } = given;
  const { kind, texts } = typed(given);
  // Sortable by arrival.
  const id = `${Date.now().toString(36).padStart(9, "0")}-${nanoid(8)}`;
  const limit = LIMITS.openAnswersPerQuestion * (kind === "words" ? LIMITS.cloudWords : 1);
  const outcome = (await redis.eval(
    ANSWER, 4, quizKey(code), ...answerKeys(code, questionId),
    participantId, questionId, Date.now(), DEADLINE_GRACE_MS, kind, JSON.stringify(optionIds),
    JSON.stringify(texts), id, limit,
  )) as "OK" | "QUIZ_NOT_ACTIVE" | "QUESTION_NOT_ACTIVE" | "INVALID_OPTION" | "ALREADY_ANSWERED" | "ANSWER_LIMIT";
  if (outcome !== "OK") throw new AppError(outcome, outcome === "INVALID_OPTION" ? 400 : 409);
  await registerKey(code, ...answerKeys(code, questionId));
  return texts.map((text, i) => ({ id: `${id}-${i + 1}`, text }));
}

export const answeredCount = (code: string, questionId: string) => redis.scard(votersKey(code, questionId));

export const answeredBy = (code: string, questionId: string) => redis.smembers(votersKey(code, questionId));

export const hasAnswered = async (code: string, questionId: string, participantId: string) =>
  (await redis.sismember(votersKey(code, questionId), participantId)) === 1;

export async function getAnswerCounts(code: string, questionId: string) {
  const { [CORRECT]: correct = 0, ...counts } = toCounts(await redis.hgetall(countsKey(code, questionId)));
  return { counts, correct };
}

/** Oldest first. */
export async function getOpenAnswers(code: string, questionId: string): Promise<OpenAnswer[]> {
  return Object.entries(await redis.hgetall(openKey(code, questionId)))
    .map(([id, text]) => ({ id, text }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Removes an open answer and every identical one from the current question. */
export async function hideAnswer(code: string, answerId: string): Promise<void> {
  const quiz = await getLiveQuiz(code);
  if (!quiz) throw new AppError("QUIZ_NOT_ACTIVE", 409);
  // Stored results do not change any more.
  if (quiz.phase === "finished") throw new AppError("STALE_ACTION", 409);
  const key = openKey(code, quiz.questions[quiz.index].id);
  const answers = await redis.hgetall(key);
  if (!Object.hasOwn(answers, answerId)) return;
  const hidden = answerKey(answers[answerId]);
  await redis.hdel(key, ...Object.keys(answers).filter((id) => answerKey(answers[id]) === hidden));
  await redis.hincrby(quizKey(code), "version", 1);
}

/**
 * Stores what has been asked so far. Repeating it updates the same run. A
 * finished quiz no longer changes, so it is only stored once.
 */
export async function saveRun(room: Room): Promise<void> {
  const quiz = await getLiveQuiz(room.code);
  if (!quiz || (quiz.phase === "finished" && quiz.savedAt)) return;
  try {
    const shown = quiz.questions.slice(0, quiz.index + 1);
    const questions = await Promise.all(
      shown.map(async ({ timeLimitSeconds: _, ...question }) => {
        const [answered, { counts, correct }, open] = await Promise.all([
          answeredCount(room.code, question.id),
          getAnswerCounts(room.code, question.id),
          getOpenAnswers(room.code, question.id),
        ]);
        return { question, results: { answered, counts, correct, answers: open.map((a) => a.text) } };
      }),
    );
    const participants = await redis.sunion(...shown.map((question) => votersKey(room.code, question.id)));
    await storeRun({
      id: quiz.runId,
      quizId: quiz.quizId || null,
      ownerId: room.ownerId,
      roomName: room.name,
      title: quiz.title,
      startedAt: new Date(quiz.startedAt),
      endedAt: new Date(quiz.finishedAt ?? Date.now()),
      participantCount: participants.length,
      questions,
    });
  } catch (error) {
    logFailure("saving quiz results failed", error);
    recordFailedSave();
    throw new AppError("SAVE_FAILED", 503);
  }
  await redis.eval(MARK_SAVED, 1, quizKey(room.code), quiz.runId, Date.now());
}

/** Deletes the live data of a run, unless another run has taken its place. */
export async function removeQuiz(code: string, quiz: LiveQuiz): Promise<void> {
  const keys = [quizKey(code), questionsKey(code), ...allAnswerKeys(code, quiz.questions)];
  await redis.eval(REMOVE, keys.length, ...keys, quiz.runId);
}

/** Stores the quizzes of rooms that are about to end. */
export async function saveEndingRuns(): Promise<void> {
  for (const room of await roomsEndingWithin(SAVE_BEFORE_END_MS)) {
    // Already logged; the next run of the job tries again.
    await saveRun(room).catch(() => {});
  }
}

// A room whose results cannot be stored is not closed, so that nothing is lost.
onRoomClose(saveRun);
