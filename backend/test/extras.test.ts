/** Feature switches, mood buttons, upvotes, approval and the further question types. */
import type { Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  ChatMessage, ClientEvent, PulseSummary, Quiz, QuizState, Run, RunSummary,
} from "@lectureflow/shared";
import { redis } from "../src/plugins/redis.js";
import { errorCode, joinRoom, nextEvent, send, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser("extras-host");
});
afterAll(() => t.close());
beforeEach(async () => {
  const counters = [...(await redis.keys("rl:*")), ...(await redis.keys("fastify-rate-limit-*"))];
  if (counters.length) await redis.del(...counters);
});

const createRoom = async () =>
  (await t.app.inject({ method: "POST", url: "/api/rooms", headers: host.headers, payload: {} })).json<{
    code: string;
  }>().code;

async function roomWithHost() {
  const code = await createRoom();
  const hostSocket = await t.connect(host.cookie);
  await joinRoom(hostSocket, code);
  return { code, hostSocket };
}

async function student(code: string) {
  const socket = await t.connect();
  /** Everything this participant ever receives. */
  const received: [string, unknown][] = [];
  socket.onAny((event: string, payload: unknown) => received.push([event, payload]));
  const joined = await joinRoom(socket, code);
  /** Joins again as the same person. */
  const snapshot = async () => (await joinRoom(socket, code, joined.participantToken)).snapshot;
  return { socket, received, joined, snapshot, seen: () => JSON.stringify([received, joined]) };
}

const snapshot = async (socket: Socket, code: string) => (await joinRoom(socket, code)).snapshot;

describe("feature switches", () => {
  it("are all on, can be switched by the host only, and refuse events", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { socket, joined } = await student(code);
    expect(joined.snapshot.features).toEqual({ chat: true, polls: true, quiz: true, pulse: true });
    expect(await errorCode(socket, "room:setFeatures", { chat: false })).toBe("UNAUTHORIZED");

    const told = nextEvent(socket, "room:features");
    await send(hostSocket, "room:setFeatures", { chat: false, polls: false, quiz: false, pulse: false });
    await told;
    const refused: [ClientEvent, object][] = [
      ["chat:send", { text: "hi" }],
      ["chat:upvote", { id: "x", on: true }],
      ["poll:vote", { pollId: "x", optionId: "y" }],
      ["quiz:answer", { questionId: "x", text: "a" }],
      ["pulse:press", { kind: "lost" }],
    ];
    for (const [event, payload] of refused) {
      expect(await errorCode(socket, event, payload as never), event).toBe("FEATURE_DISABLED");
    }
    expect(await errorCode(hostSocket, "poll:create", { question: "?", options: ["a", "b"] })).toBe("FEATURE_DISABLED");
    expect(await errorCode(hostSocket, "quiz:start", { quizId: "x" })).toBe("FEATURE_DISABLED");
    expect((await snapshot(socket, code)).features).toEqual({ chat: false, polls: false, quiz: false, pulse: false });
  });

  it("start new rooms with the last choice", async () => {
    const { hostSocket } = await roomWithHost();
    await send(hostSocket, "room:setFeatures", { chat: false, polls: true, quiz: true, pulse: true });
    await send(hostSocket, "pulse:setKinds", { kinds: ["lost", "tooFast"] });
    const next = await roomWithHost();
    const state = await snapshot(next.hostSocket, next.code);
    expect(state.features).toEqual({ chat: false, polls: true, quiz: true, pulse: true });
    expect(state.pulse.kinds).toEqual(["tooFast", "lost"]);
    await send(next.hostSocket, "room:setFeatures", { chat: true });
    await send(next.hostSocket, "pulse:setKinds", { kinds: ["tooFast", "tooSlow", "example", "lost", "allGood"] });
  });

  it("keeps the quiz switched on while one is running", async () => {
    const { hostSocket } = await roomWithHost();
    await send(hostSocket, "quiz:startAdhoc", {
      title: "Spontaneous", question: { type: "open_text", content: "?", options: [], correctOptionIds: [] },
    });
    expect(await errorCode(hostSocket, "room:setFeatures", { quiz: false })).toBe("QUIZ_RUNNING");
    await send(hostSocket, "quiz:end", {});
    await send(hostSocket, "room:setFeatures", { quiz: false });
    await send(hostSocket, "room:setFeatures", { quiz: true });
  });
});

describe("mood buttons", () => {
  it("show live numbers by default including below five participants", async () => {
    const { code, hostSocket } = await roomWithHost();
    const people = [];
    for (let i = 0; i < 4; i++) people.push(await student(code));
    await send(people[0].socket, "pulse:press", { kind: "lost" });
    expect((await snapshot(hostSocket, code)).pulse.summary).toEqual({
      active: 4,
      counts: { tooFast: 0, tooSlow: 0, example: 0, lost: 1, allGood: 0 },
      minParticipants: 1,
    });

    people.push(await student(code));
    expect((await snapshot(hostSocket, code)).pulse.summary!.counts).toMatchObject({ lost: 1, tooFast: 0 });
  });

  it("count one press per person, replace the opposite and can be reset", async () => {
    const { code, hostSocket } = await roomWithHost();
    const people = [];
    for (let i = 0; i < 5; i++) people.push(await student(code));
    const [first] = people;
    for (const kind of ["tooFast", "tooFast", "tooSlow"] as const) await send(first.socket, "pulse:press", { kind });
    await send(first.socket, "pulse:press", { kind: "example" });

    const summary = await nextEvent<PulseSummary>(hostSocket, "pulse:state", 8000);
    expect(summary.counts).toMatchObject({ tooFast: 0, tooSlow: 1, example: 1 });
    expect(Object.keys((await first.snapshot()).pulse.mine).sort()).toEqual(["example", "tooSlow"]);

    // A press older than its time does not count.
    await redis.zadd(`room:${code}:pulse:example`, Date.now() - 1, "somebody");
    expect((await snapshot(hostSocket, code)).pulse.summary!.counts!.example).toBe(1);

    const cleared = nextEvent(first.socket, "pulse:cleared");
    await send(hostSocket, "pulse:reset", {});
    await cleared;
    expect((await first.snapshot()).pulse.mine).toEqual({});
    // Participants never get any numbers.
    expect(first.received.map(([event]) => event)).not.toContain("pulse:state");
    expect((await first.snapshot()).pulse.summary).toBeUndefined();
  }, 20_000);

  it("offers only the chosen buttons, to participants only", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { socket } = await student(code);
    await send(hostSocket, "pulse:setKinds", { kinds: ["lost"] });
    expect(await errorCode(socket, "pulse:press", { kind: "tooFast" })).toBe("FEATURE_DISABLED");
    expect(await errorCode(hostSocket, "pulse:press", { kind: "lost" })).toBe("FORBIDDEN");
    expect(await errorCode(socket, "pulse:reset", {})).toBe("UNAUTHORIZED");
    expect(await errorCode(socket, "pulse:setKinds", { kinds: ["lost"] })).toBe("UNAUTHORIZED");
    await send(hostSocket, "pulse:setKinds", { kinds: ["tooFast", "tooSlow", "example", "lost", "allGood"] });
  });
});

describe("upvotes", () => {
  it("counts one per participant, not for the own question or replies", async () => {
    const { code, hostSocket } = await roomWithHost();
    const author = await student(code);
    const voter = await student(code);
    const { id } = await send(author.socket, "chat:send", { text: "why?" });
    expect(await errorCode(author.socket, "chat:upvote", { id, on: true })).toBe("FORBIDDEN");
    expect(await errorCode(hostSocket, "chat:upvote", { id, on: true })).toBe("FORBIDDEN");

    const counts = nextEvent<{ counts: Record<string, number> }>(author.socket, "chat:upvotes");
    await send(voter.socket, "chat:upvote", { id, on: true });
    await send(voter.socket, "chat:upvote", { id, on: true });
    expect((await counts).counts).toEqual({ [id]: 1 });
    expect((await voter.snapshot()).chat[0]).toMatchObject({ upvotes: 1, upvoted: true });
    expect((await author.snapshot()).chat[0]).toMatchObject({ upvotes: 1, upvoted: false });

    const reply = await send(voter.socket, "chat:send", { text: "because", parentId: id });
    expect(await errorCode(author.socket, "chat:upvote", { id: reply.id, on: true })).toBe("MESSAGE_NOT_FOUND");
    await send(voter.socket, "chat:upvote", { id, on: false });
    expect((await voter.snapshot()).chat[0]).toMatchObject({ upvotes: 0, upvoted: false });

    // The votes go with the question.
    await send(voter.socket, "chat:upvote", { id, on: true });
    await send(hostSocket, "chat:delete", { id });
    expect(await redis.exists(`room:${code}:chat:votes:${id}`)).toBe(0);
  });
});

describe("approval", () => {
  async function moderated() {
    const room = await roomWithHost();
    await send(room.hostSocket, "chat:setOptions", { approval: true });
    return { ...room, author: await student(room.code), other: await student(room.code) };
  }

  it("never shows a waiting message to other participants, not even in the snapshot", async () => {
    const { code, hostSocket, author, other } = await moderated();
    const screen = await t.connect(host.cookie);
    const wall: unknown[] = [];
    screen.onAny((...args: unknown[]) => wall.push(args));
    wall.push(await send(screen, "room:join", { code, as: "presenter" }));

    const added = nextEvent<{ message: ChatMessage }>(hostSocket, "chat:added");
    const { id } = await send(author.socket, "chat:send", { text: "SECRET-QUESTION" });
    expect((await added).message).toMatchObject({ pending: true, isMine: false });
    expect((await author.snapshot()).chat[0]).toMatchObject({ pending: true, isMine: true });
    expect((await snapshot(hostSocket, code)).chat[0]).toMatchObject({ pending: true });
    expect(await other.snapshot()).toMatchObject({ chat: [] });
    wall.push(await send(screen, "room:join", { code, as: "presenter" }));
    expect(other.seen() + JSON.stringify(wall)).not.toContain("SECRET-QUESTION");

    // Nobody can answer, vote for or see it before the host does.
    expect(await errorCode(other.socket, "chat:send", { text: "r", parentId: id })).toBe("MESSAGE_NOT_FOUND");
    expect(await errorCode(other.socket, "chat:upvote", { id, on: true })).toBe("MESSAGE_NOT_FOUND");
    expect(await errorCode(other.socket, "chat:delete", { id })).toBe("FORBIDDEN");
    expect(await errorCode(author.socket, "chat:review", { id, approve: true })).toBe("UNAUTHORIZED");

    const published = nextEvent<{ message: ChatMessage }>(other.socket, "chat:added");
    await send(hostSocket, "chat:review", { id, approve: true });
    expect((await published).message).toMatchObject({ id, pending: false, isMine: false });
    expect(await errorCode(hostSocket, "chat:review", { id, approve: true })).toBe("MESSAGE_NOT_FOUND");
  });

  it("informs only the author of a rejection", async () => {
    const { hostSocket, author, other } = await moderated();
    const { id } = await send(author.socket, "chat:send", { text: "no" });
    const rejected = nextEvent(author.socket, "chat:rejected");
    await send(hostSocket, "chat:review", { id, approve: false });
    await rejected;
    await other.snapshot();
    expect(other.received.filter(([event]) => event.startsWith("chat:"))).toEqual([]);
    expect((await author.snapshot()).chat).toEqual([]);
  });

  it("asks what happens to waiting messages when switched off", async () => {
    const { code, hostSocket, author, other } = await moderated();
    await send(author.socket, "chat:send", { text: "one" });
    await send(author.socket, "chat:send", { text: "two" });
    expect(await errorCode(hostSocket, "chat:setOptions", { approval: false })).toBe("PENDING_QUESTIONS");
    await send(hostSocket, "chat:setOptions", { approval: false, pending: "publish" });
    const chat = (await other.snapshot()).chat;
    expect(chat.map((m) => [m.text, m.pending])).toEqual([["one", false], ["two", false]]);

    await send(hostSocket, "chat:setOptions", { approval: true });
    await send(author.socket, "chat:send", { text: "three" });
    await send(hostSocket, "chat:setOptions", { approval: false, pending: "discard" });
    expect((await snapshot(hostSocket, code)).chat).toHaveLength(2);
  });

  it("approves all at once, and lets the host write directly", async () => {
    const { hostSocket, author, other } = await moderated();
    await send(author.socket, "chat:send", { text: "one" });
    await send(hostSocket, "chat:send", { text: "from the host" });
    await send(hostSocket, "chat:approveAll", {});
    const chat = (await other.snapshot()).chat;
    expect(chat.map((m) => m.text)).toEqual(["from the host", "one"]);
  });
});

describe("question types", () => {
  const questions = [
    { type: "true_false", content: "TF", correctOptionIds: ["true"],
      options: [{ id: "true", text: "True" }, { id: "false", text: "False" }] },
    { type: "numeric", content: "N", options: [], correctOptionIds: [], numeric: { value: 3.5, tolerance: 0.5 } },
    { type: "scale", content: "S", options: [], correctOptionIds: [], scale: { max: 5, minLabel: "no", maxLabel: "yes" } },
    { type: "word_cloud", content: "W", options: [], correctOptionIds: [] },
  ];

  async function createQuiz() {
    const res = await t.app.inject({
      method: "POST", url: "/api/quizzes", headers: host.headers,
      payload: { title: "Types", tags: ["math", " math ", "exam"], questions },
    });
    expect(res.statusCode).toBe(201);
    return res.json<Quiz>();
  }

  it("keeps tags and settings through saving, copying and export", async () => {
    const quiz = await createQuiz();
    expect(quiz.tags).toEqual(["math", "exam"]);
    expect(quiz.questions[1].numeric).toEqual({ value: 3.5, tolerance: 0.5 });
    expect(quiz.questions[2].scale).toEqual({ max: 5, minLabel: "no", maxLabel: "yes" });
    const file = (await t.app.inject({ method: "GET", url: `/api/quizzes/${quiz.id}/export`, headers: host.headers })).json();
    expect(file).toMatchObject({ tags: ["math", "exam"], questions: [{}, { numeric: { value: 3.5 } }, {}, {}] });
    const copy = await t.app.inject({ method: "POST", url: `/api/quizzes/${quiz.id}/duplicate`, headers: host.headers });
    expect(copy.json<Quiz>()).toMatchObject({ tags: ["math", "exam"], questions: [{}, {}, { scale: { max: 5 } }, {}] });
  });

  it("checks and evaluates each answer", async () => {
    const quiz = await createQuiz();
    const [trueFalse, numeric, scale, cloud] = quiz.questions;
    const { code, hostSocket } = await roomWithHost();
    const asStudent = await student(code);
    const { socket } = asStudent;
    const state = async () => (await asStudent.snapshot()).quiz!;
    const step = (event: "quiz:reveal" | "quiz:next", expectedIndex: number) => send(hostSocket, event, { expectedIndex });
    await send(hostSocket, "quiz:start", { quizId: quiz.id });

    await send(socket, "quiz:answer", { questionId: trueFalse.id, optionIds: ["true"] });
    await step("quiz:reveal", 0);
    await step("quiz:next", 0);

    // Numbers only, and the right one stays secret.
    expect((await state()).question).not.toHaveProperty("numeric");
    expect(await errorCode(socket, "quiz:answer", { questionId: numeric.id, text: "3" })).toBe("INVALID_OPTION");
    await send(socket, "quiz:answer", { questionId: numeric.id, number: 4 });
    expect(await state()).toMatchObject({ solution: null, openAnswers: null });
    await step("quiz:reveal", 1);
    expect(await state()).toMatchObject({ solution: { numeric: { value: 3.5 } }, openAnswers: [{ text: "4" }] });
    await step("quiz:next", 1);

    expect((await state()).question!.scale).toMatchObject({ max: 5 });
    expect(await errorCode(socket, "quiz:answer", { questionId: scale.id, optionIds: ["6"] })).toBe("INVALID_OPTION");
    expect(await errorCode(socket, "quiz:answer", { questionId: scale.id, optionIds: ["1", "2"] })).toBe("INVALID_OPTION");
    await send(socket, "quiz:answer", { questionId: scale.id, optionIds: ["4"] });
    await step("quiz:reveal", 2);
    expect((await state()).counts).toEqual({ "4": 1 });
    await step("quiz:next", 2);

    expect(await errorCode(socket, "quiz:answer", { questionId: cloud.id, words: ["a", "b", "c", "d"] })).toBe("VALIDATION_FAILED");
    const heard = nextEvent(hostSocket, "quiz:openAnswer");
    await send(socket, "quiz:answer", { questionId: cloud.id, words: ["Redis", "redis", "SQL"] });
    await heard;
    expect(await errorCode(socket, "quiz:answer", { questionId: cloud.id, words: ["x"] })).toBe("ALREADY_ANSWERED");
    // The host hides a word before anyone else sees it.
    const mine = (await snapshot(hostSocket, code)).quiz!.openAnswers!;
    expect(mine.map((a) => a.text)).toEqual(["redis", "SQL"]);
    await send(hostSocket, "quiz:hideAnswer", { answerId: mine[1].id });
    await step("quiz:reveal", 3);
    expect((await state()).openAnswers!.map((a) => a.text)).toEqual(["redis"]);
    await step("quiz:next", 3);
    expect((await state()).summary!.map((q) => q.numeric)).toEqual([null, { value: 3.5, tolerance: 0.5 }, null, null]);

    const runs = (await t.app.inject({ method: "GET", url: `/api/runs?quizId=${quiz.id}`, headers: host.headers })).json<RunSummary[]>();
    const run = (await t.app.inject({ method: "GET", url: `/api/runs/${runs[0].id}`, headers: host.headers })).json<Run>();
    expect(run.questions.map((q) => q.results)).toMatchObject([
      { counts: { true: 1 }, correct: 1 },
      { answers: ["4"], correct: 1 },
      { counts: { "4": 1 }, correct: 0 },
      { answers: ["redis"] },
    ]);
    const csv = (await t.app.inject({ method: "GET", url: `/api/runs/${runs[0].id}/export?format=csv`, headers: host.headers })).body;
    expect(csv).toContain("2;N;numeric;4;1;1;1;100");
    expect(csv).toContain("3;S;scale;4;;1;1;100");
    expect(csv).toContain("4;W;word_cloud;redis;;1;1;100");
  });

  it("asks a single question, shuffled", async () => {
    const quiz = await createQuiz();
    const { code, hostSocket } = await roomWithHost();
    await send(hostSocket, "quiz:start", { quizId: quiz.id, questionId: quiz.questions[2].id, shuffle: true });
    const state = (await snapshot(hostSocket, code)).quiz as QuizState;
    expect(state).toMatchObject({ total: 1, shuffle: true, question: { content: "S" } });
    await send(hostSocket, "quiz:end", {});
    expect(await errorCode(hostSocket, "quiz:start", { quizId: quiz.id, questionId: "gone" })).toBe("QUIZ_CHANGED");
  });

  it("asks a spontaneous question and keeps its results", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { socket } = await student(code);
    const question = { type: "word_cloud" as const, content: "Now?", options: [], correctOptionIds: [] };
    expect(await errorCode(socket, "quiz:startAdhoc", { title: "x", question })).toBe("UNAUTHORIZED");
    expect(await errorCode(hostSocket, "quiz:startAdhoc", {
      title: "x", question: { ...question, mediaId: "0f9b7c9e-3f57-4a43-9b6d-2a3b2c1d0e0f" },
    })).toBe("MEDIA_NOT_FOUND");

    await send(hostSocket, "quiz:startAdhoc", { title: "Spontaneous question", question });
    const { id } = (await snapshot(socket, code)).quiz!.question!;
    await send(socket, "quiz:answer", { questionId: id, words: ["yes"] });
    await send(hostSocket, "quiz:end", {});
    const runs = (await t.app.inject({ method: "GET", url: "/api/runs", headers: host.headers })).json<RunSummary[]>();
    expect(runs[0]).toMatchObject({ title: "Spontaneous question", quizId: null, participantCount: 1 });
  });
});
