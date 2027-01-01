import type { Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientEvent, JoinResult, PresentState, Quiz, QuizState } from "@lectureflow/shared";
import { redis } from "../src/plugins/redis.js";
import { choice, openText } from "./quizData.js";
import {
  errorCode, freshAddress, joinRoom, nextEvent, ORIGIN, send, startTestApp, type TestApp,
} from "./helpers.js";

await vi.hoisted(async () => {
  const { useSettings } = await import("./accessEnv.js");
  useSettings({ ROOM_CREATION: "guests" });
});

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;
let other: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser("present-host");
  other = await t.createUser("present-other");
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

const createQuiz = async () =>
  (
    await t.app.inject({
      method: "POST",
      url: "/api/quizzes",
      headers: host.headers,
      payload: { title: "Shown", questions: [choice("One", ["A", "B"], ["b"]), openText("Why?")] },
    })
  ).json<Quiz>();

const present = async (socket: Socket, code: string): Promise<JoinResult> =>
  send(socket, "room:join", { code, as: "presenter" });

/** A room with its host and a projector, and everything the projector receives. */
async function setup() {
  const code = await createRoom();
  const hostSocket = await t.connect(host.cookie);
  await joinRoom(hostSocket, code);
  const screen = await t.connect(host.cookie);
  const received: [string, unknown][] = [];
  screen.onAny((event: string, payload: unknown) => received.push([event, payload]));
  const joined = await present(screen, code);
  return { code, hostSocket, screen, joined, received };
}

const student = async (code: string) => {
  const socket = await t.connect();
  await joinRoom(socket, code);
  return socket;
};

describe("presenter role", () => {
  it("needs the rights of the host", async () => {
    const code = await createRoom();
    const anonymous = await t.connect();
    expect(await errorCode(anonymous, "room:join", { code, as: "presenter" })).toBe("UNAUTHORIZED");
    const stranger = await t.connect(other.cookie);
    expect(await errorCode(stranger, "room:join", { code, as: "presenter" })).toBe("FORBIDDEN");
  });

  it("opens with the key of a guest room", async () => {
    const res = await t.app.inject({
      method: "POST", url: "/api/rooms", headers: { origin: ORIGIN }, remoteAddress: freshAddress(), payload: {},
    });
    const { code, hostKey } = res.json<{ code: string; hostKey: string }>();
    const screen = await t.connect();
    expect((await send(screen, "room:join", { code, hostKey, as: "presenter" })).role).toBe("presenter");
    expect(await errorCode(screen, "room:join", { code, hostKey: "wrong", as: "presenter" })).toBe("UNAUTHORIZED");
  });

  it("may only send allowed presenter control events", async () => {
    const { screen } = await setup();
    const id = "x";
    const forbiddenEvents: [ClientEvent, object][] = [
      ["chat:send", { text: "hi" }],
      ["chat:delete", { id }],
      ["chat:upvote", { id, on: true }],
      ["chat:review", { id, approve: true }],
      ["room:setFeatures", { chat: false }],
      ["pulse:press", { kind: "lost" }],
      ["pulse:reset", {}],
      ["chat:setAnswered", { id, answered: true }],
      ["chat:block", { messageId: id }],
      ["chat:unblockAll", {}],
      ["chat:setOptions", { paused: true }],
      ["poll:vote", { pollId: id, optionId: id }],
      ["quiz:answer", { questionId: id, optionIds: [id] }],
      ["quiz:hideAnswer", { answerId: id }],
      ["quiz:save", {}],
    ];
    for (const [event, payload] of forbiddenEvents) {
      expect(await errorCode(screen, event, payload as never), event).toBe("FORBIDDEN");
    }
    expect(await errorCode(screen, "present:set", { view: "blank" })).toBe("OK");
    expect(await errorCode(screen, "room:leave", {})).toBe("OK");
  });

  it("can toggle showPollResults on the projector without leaking to non-voters", async () => {
    const { code, hostSocket, screen } = await setup();
    const { id: pollId } = await send(screen, "poll:create", {
      question: "Live toggle?",
      options: ["Yes", "No"],
      showResults: "afterVote",
    });
    const anna = await student(code);
    const watcher = await student(code);
    const optionId = (await joinRoom(anna, code)).snapshot.polls[0].options[0].id;

    const watcherResults: unknown[] = [];
    watcher.on("poll:results", (p) => watcherResults.push(p));

    await send(anna, "poll:vote", { pollId, optionId });
    await new Promise((resolve) => setTimeout(resolve, 400));

    // Hidden on presenter until showPollResults is enabled.
    expect((await present(screen, code)).snapshot.polls[0]).toMatchObject({ counts: null, total: null });
    expect(watcherResults).toEqual([]);

    const revealed = nextEvent<{ pollId: string; counts: Record<string, number>; total: number }>(screen, "poll:results");
    await send(screen, "present:set", { showPollResults: true });
    expect(await revealed).toEqual({ pollId, counts: { [optionId]: 1 }, total: 1 });
    expect(watcherResults).toEqual([]);

    // Creating a new poll resets showPollResults to false.
    await send(hostSocket, "poll:create", { question: "Next?", options: ["A", "B"], showResults: "afterClose" });
    expect((await present(screen, code)).snapshot.present!.showPollResults).toBe(false);
  });

  it("is not a participant, and the host sees that it is connected", async () => {
    const code = await createRoom();
    const hostSocket = await t.connect(host.cookie);
    expect((await joinRoom(hostSocket, code)).snapshot.present).toMatchObject({ view: "join", screens: 0 });

    const screen = await t.connect(host.cookie);
    const connected = nextEvent<PresentState>(hostSocket, "present:state");
    const joined = await present(screen, code);
    expect((await connected).screens).toBe(1);
    expect(joined.role).toBe("presenter");
    expect(joined.participantToken).toBeUndefined();
    expect(joined.snapshot.room.participants).toBe(0);

    const counted = nextEvent<{ count: number }>(screen, "room:participants");
    const anna = await t.connect();
    expect((await joinRoom(anna, code)).snapshot.present).toBeUndefined();
    expect((await counted).count).toBe(1);

    const gone = nextEvent<PresentState>(hostSocket, "present:state");
    screen.disconnect();
    expect((await gone).screens).toBe(0);
  });

  it("receives no solution and no counts before the reveal", async () => {
    const { code, hostSocket, screen, received } = await setup();
    const quiz = await createQuiz();
    await send(hostSocket, "poll:create", { question: "Later?", options: ["a", "b"], showResults: "afterVote" });
    const anna = await student(code);
    await send(hostSocket, "quiz:start", { quizId: quiz.id });
    const { id } = quiz.questions[0];
    await send(anna, "quiz:answer", { questionId: id, optionIds: ["a"] });
    const pollId = (await joinRoom(anna, code)).snapshot.polls[0].id;
    const optionId = (await joinRoom(anna, code)).snapshot.polls[0].options[0].id;
    await send(anna, "poll:vote", { pollId, optionId });
    const snapshot = (await present(screen, code)).snapshot;
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(snapshot.quiz).toMatchObject({ solution: null, counts: null, openAnswers: null, answered: 1 });
    expect(snapshot.polls[0]).toMatchObject({ counts: null, total: null });
    const names = received.map(([event]) => event);
    expect(names).toContain("quiz:state");
    expect(names).toContain("quiz:progress");
    expect(names.filter((event) => ["quiz:results", "quiz:openAnswer", "poll:results"].includes(event))).toEqual([]);
    const sent = JSON.stringify([snapshot, received]);
    expect(sent).not.toContain("correctOptionIds");
    expect(sent).not.toMatch(/"counts":\{/);

    const revealed = nextEvent<QuizState>(screen, "quiz:state");
    await send(hostSocket, "quiz:reveal", { expectedIndex: 0 });
    expect(await revealed).toMatchObject({ solution: { correctOptionIds: ["b"] }, counts: { a: 1 } });
  });

  it("shows only the open answers the host released", async () => {
    const { code, hostSocket, screen } = await setup();
    const quiz = await createQuiz();
    await send(hostSocket, "quiz:start", { quizId: quiz.id });
    await send(hostSocket, "quiz:reveal", { expectedIndex: 0 });
    await send(hostSocket, "quiz:next", { expectedIndex: 0 });
    const questionId = quiz.questions[1].id;
    const [anna, ben] = [await student(code), await student(code)];
    const incoming = nextEvent<{ id: string }>(hostSocket, "quiz:openAnswer");
    await send(anna, "quiz:answer", { questionId, text: "Because" });
    const { id } = await incoming;
    await send(ben, "quiz:answer", { questionId, text: "Secret" });

    const released = nextEvent<QuizState>(screen, "quiz:state");
    await send(hostSocket, "present:set", { answer: { id, shown: true } });
    expect((await released).openAnswers).toEqual([{ id, text: "Because" }]);

    // Still only that one once everybody else may read them all.
    await send(hostSocket, "quiz:reveal", { expectedIndex: 1 });
    expect((await present(screen, code)).snapshot.quiz!.openAnswers).toEqual([{ id, text: "Because" }]);
    await send(hostSocket, "present:set", { answer: { id, shown: false } });
    const { snapshot } = await present(screen, code);
    expect(snapshot.quiz!.openAnswers).toEqual([]);
    expect(snapshot.present!.answerIds).toEqual([]);
  });

  it("keeps what is shown over a reload, and follows what the host starts", async () => {
    const { code, hostSocket, screen } = await setup();
    for (const view of ["join", "quiz", "poll", "chat", "blank"] as const) {
      await send(hostSocket, "present:set", { view, zoom: 2 });
      expect((await present(screen, code)).snapshot.present).toMatchObject({ view, zoom: 2 });
    }
    const quiz = await createQuiz();
    await send(hostSocket, "quiz:start", { quizId: quiz.id });
    expect((await present(screen, code)).snapshot.present!.view).toBe("quiz");
    await send(hostSocket, "poll:create", { question: "?", options: ["a", "b"] });
    expect((await present(screen, code)).snapshot.present!.view).toBe("poll");

    await send(hostSocket, "present:set", { auto: false, view: "blank" });
    await send(hostSocket, "poll:create", { question: "??", options: ["a", "b"] });
    expect((await present(screen, code)).snapshot.present!.view).toBe("blank");
    expect(await errorCode(hostSocket, "present:set", {})).toBe("VALIDATION_FAILED");
    expect(await errorCode(hostSocket, "present:set", { zoom: 4 })).toBe("VALIDATION_FAILED");
  });
});

describe("room lookup", () => {
  it("names the rooms that still exist", async () => {
    const code = await createRoom();
    const res = await t.app.inject({
      method: "POST", url: "/api/rooms/lookup", headers: { origin: ORIGIN },
      remoteAddress: freshAddress(), payload: { codes: [code, "zzzzzz", "nonsense"] },
    });
    expect(res.json()).toEqual({ codes: [code] });
  });
});
