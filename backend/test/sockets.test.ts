import type { Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  ChatMessage,
  ClientEvent,
  JoinResult,
  QuestionInput,
  Quiz,
  QuizAnswers,
  QuizRevealed,
} from "@lectureflow/shared";
import { redis } from "../src/plugins/redis.js";
import { createParticipantToken } from "../src/services/participants.js";
import { addressKey } from "../src/services/rateLimit.js";
import { choice, openText } from "./quizData.js";
import { errorCode, joinRoom, nextEvent, request, send, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;
let other: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser("socket-host");
  other = await t.createUser("socket-other");
});
afterAll(() => t.close());
// The host is the same person in every test, so its rate limits would add up.
beforeEach(async () => {
  const counters = await redis.keys("rl:*");
  if (counters.length) await redis.del(...counters);
});

async function createRoom(headers = host.headers) {
  const res = await t.app.inject({ method: "POST", url: "/api/rooms", headers });
  return res.json<{ code: string }>().code;
}

async function createQuiz(questions: QuestionInput[]) {
  const res = await t.app.inject({
    method: "POST",
    url: "/api/quizzes",
    headers: host.headers,
    payload: { title: "Socket quiz", questions },
  });
  const quiz = res.json<Quiz>();
  return { quizId: quiz.id, questionIds: quiz.questions.map((q) => q.id) };
}

async function roomWithHost() {
  const code = await createRoom();
  const hostSocket = await t.connect(host.cookie);
  await joinRoom(hostSocket, code);
  return { code, hostSocket };
}

async function student(code: string, token?: string) {
  const socket = await t.connect();
  const joined = await joinRoom(socket, code, token);
  return { socket, token: joined.participantToken!, joined };
}

/** Records every event a socket receives. */
function record(socket: Socket) {
  const received: unknown[] = [];
  socket.onAny((...args) => received.push(args));
  return received;
}

const participantOf = (token: string): string => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).p;

describe("room:join", () => {
  it("makes only the room owner a host", async () => {
    const code = await createRoom();
    const results: JoinResult[] = [];
    for (const cookie of [host.cookie, undefined, other.cookie]) {
      results.push(await joinRoom(await t.connect(cookie), code));
    }
    expect(results.map((r) => r.role)).toEqual(["host", "participant", "participant"]);
    expect(results.map((r) => typeof r.participantToken)).toEqual(["undefined", "string", "string"]);
  });

  it("lets a super admin host every room", async () => {
    const root = await t.createUser("socket-root", "superadmin");
    expect((await joinRoom(await t.connect(root.cookie), await createRoom())).role).toBe("host");
  });

  it("reports an unknown or malformed room code", async () => {
    const socket = await t.connect();
    for (const code of ["nosuch", "abcdef:keys", "*"]) {
      expect(await errorCode(socket, "room:join", { code }), code).toBe("ROOM_NOT_FOUND");
    }
  });

  it("stops an address after too many wrong codes", async () => {
    await redis.del(addressKey("join-failed", "127.0.0.1"));
    for (let i = 0; i < 6; i++) {
      const socket = await t.connect();
      for (let j = 0; j < 10; j++) await errorCode(socket, "room:join", { code: "zzzzzz" });
    }
    const answer = await request(await t.connect(), "room:join", { code: await createRoom() });
    expect(answer.ok || answer.error).toMatchObject({ code: "TOO_MANY_REQUESTS", retryAfter: expect.any(Number) });
    await redis.del(addressKey("join-failed", "127.0.0.1"));
  });

  it("keeps the identity with a token and ignores foreign ones", async () => {
    const { code, hostSocket } = await roomWithHost();
    const first = await student(code);
    await send(first.socket, "chat:send", { text: "mine" });

    const again = await student(code, first.token);
    expect(participantOf(again.token)).toBe(participantOf(first.token));
    expect(again.joined.snapshot.chat).toMatchObject([{ text: "mine", isMine: true }]);

    const otherCode = await createRoom();
    const [payload] = first.token.split(".");
    const forged = [
      // Another payload with the old signature, a broken signature, another room.
      `${Buffer.from(JSON.stringify({ r: "x", p: participantOf(first.token) })).toString("base64url")}.${first.token.split(".")[1]}`,
      `${payload}.AAAA`,
      createParticipantToken("another-room", participantOf(first.token)),
      (await student(otherCode)).token,
    ];
    for (const token of forged) {
      const intruder = await student(code, token);
      expect(participantOf(intruder.token)).not.toBe(participantOf(first.token));
      expect(intruder.joined.snapshot.chat[0].isMine).toBe(false);
    }
    hostSocket.disconnect();
  });
});

describe("anonymity", () => {
  it("never tells anybody who did what, not even the host", async () => {
    t.logs.length = 0;
    const { code, hostSocket } = await roomWithHost();
    const { quizId, questionIds } = await createQuiz([openText("Why?")]);
    const author = await student(code);
    const hostLog = record(hostSocket);
    const watcher = await t.connect();
    const watcherLog = record(watcher);
    const joined = await joinRoom(watcher, code);

    const { id } = await send(author.socket, "chat:send", { text: "question" });
    await send(hostSocket, "chat:setAnswered", { id, answered: true });
    await send(author.socket, "chat:send", { text: "a reply", parentId: id });
    const poll = await send(hostSocket, "poll:create", { question: "?", options: ["a", "b"] });
    const [{ options }] = (await joinRoom(hostSocket, code)).snapshot.polls;
    await send(author.socket, "poll:vote", { pollId: poll.id, optionId: options[0].id });
    await send(hostSocket, "quiz:start", { quizId });
    await send(author.socket, "quiz:answer", { questionId: questionIds[0], answer: "because" });
    await send(hostSocket, "quiz:reveal", {});
    await send(hostSocket, "chat:block", { messageId: id });
    await send(author.socket, "chat:delete", { id });
    const again = await joinRoom(hostSocket, code);

    const secrets = [participantOf(author.token), author.token];
    const seen = JSON.stringify([hostLog, watcherLog, joined.snapshot, again]);
    expect(seen).toContain("because");
    for (const secret of secrets) {
      expect(seen).not.toContain(secret);
      expect(t.logs.join("")).not.toContain(secret);
    }
  });
});

describe("chat and polls", () => {
  it("marks a message as the author's only for the author's tabs", async () => {
    const { code, hostSocket } = await roomWithHost();
    const author = await student(code);
    const secondTab = await student(code, author.token);
    const received = [author.socket, secondTab.socket, hostSocket].map((s) =>
      nextEvent<{ message: ChatMessage }>(s, "chat:added"),
    );
    await send(author.socket, "chat:send", { text: "  Hello  " });
    const messages = (await Promise.all(received)).map((event) => event.message);
    expect(messages.map((m) => [m.text, m.isMine])).toEqual([["Hello", true], ["Hello", true], ["Hello", false]]);
  });

  it("lets only the author and the host delete a message", async () => {
    const { code, hostSocket } = await roomWithHost();
    const author = await student(code);
    const first = await send(author.socket, "chat:send", { text: "one" });
    const second = await send(author.socket, "chat:send", { text: "two" });
    expect(await errorCode((await student(code)).socket, "chat:delete", { id: first.id })).toBe("FORBIDDEN");
    expect(await errorCode(author.socket, "chat:delete", { id: first.id })).toBe("OK");
    expect(await errorCode(hostSocket, "chat:delete", { id: second.id })).toBe("OK");
    expect((await joinRoom(hostSocket, code)).snapshot.chat).toEqual([]);
  });

  it("limits how fast one participant writes", async () => {
    const { code } = await roomWithHost();
    const { socket } = await student(code);
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push(await errorCode(socket, "chat:send", { text: `${i}` }));
    expect(answers).toEqual(["OK", "OK", "OK", "OK", "OK", "TOO_MANY_REQUESTS"]);
  });

  it("tells the host how many people are there", async () => {
    const code = await createRoom();
    const hostSocket = await t.connect(host.cookie);
    expect((await joinRoom(hostSocket, code)).snapshot.room.participants).toBe(0);
    const count = nextEvent<{ count: number }>(hostSocket, "room:participants");
    const first = await student(code);
    expect((await count).count).toBe(1);
    // A second tab is the same person.
    const next = nextEvent<{ count: number }>(hostSocket, "room:participants", 4000);
    await student(code, first.token);
    expect((await next).count).toBe(1);
  });
});

describe("hostile input", () => {
  const events: ClientEvent[] = [
    "room:join", "room:leave", "chat:send", "chat:delete", "chat:setAnswered", "chat:block", "chat:unblockAll",
    "chat:setOptions", "poll:create", "poll:vote", "poll:close", "poll:reopen", "poll:delete", "quiz:start", "quiz:answer", "quiz:next", "quiz:reveal", "quiz:end",
  ];
  const deep = JSON.parse(`${"[".repeat(2000)}${"]".repeat(2000)}`);
  const payloads: unknown[] = [undefined, null, 7, "x", [], [1, 2], { code: deep, content: deep }, { code: 7 }];
  /** Events whose payload is an empty object accept nothing else either. */
  const emit = (socket: Socket, event: string, payload: unknown) =>
    socket.timeout(3000).emitWithAck(event, payload) as Promise<{ ok: boolean }>;

  it.each(events)("%s survives it", async (event) => {
    const { code, hostSocket } = await roomWithHost();
    const visitor = await t.connect();
    for (const payload of payloads) {
      for (const socket of [visitor, hostSocket]) {
        expect((await emit(socket, event, payload)).ok, JSON.stringify(payload)?.slice(0, 80)).toBe(false);
      }
      // Without a callback, the event is processed and nothing happens.
      hostSocket.emit(event, payload);
    }
    visitor.emit(event);
    expect((await joinRoom(visitor, code)).role).toBe("participant");
  });

  it("refuses everything before joining", async () => {
    const socket = await t.connect();
    expect(await errorCode(socket, "chat:send", { text: "hi" })).toBe("NOT_JOINED");
    expect(await errorCode(socket, "quiz:end", {})).toBe("NOT_JOINED");
  });

  it("keeps participants away from host events", async () => {
    const { code } = await roomWithHost();
    const { socket } = await student(code);
    expect(await errorCode(socket, "poll:create", { question: "?", options: ["a", "b"] })).toBe("UNAUTHORIZED");
    const stranger = await t.connect(other.cookie);
    await joinRoom(stranger, code);
    expect(await errorCode(stranger, "quiz:reveal", {})).toBe("FORBIDDEN");
  });

  it("disconnects only the sender of a message that is too large", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { socket } = await student(code);
    const gone = nextEvent(socket, "disconnect");
    socket.emit("chat:send", { text: "x".repeat(1_000_000) });
    await gone;
    expect(hostSocket.connected).toBe(true);
    expect(await errorCode(hostSocket, "chat:send", { text: "still here" })).toBe("OK");
  });

  it('survives a client event named "error"', async () => {
    const socket = await t.connect();
    socket.emit("error", { message: "boom" });
    await joinRoom(socket, await createRoom());
  });
});

describe("quiz", () => {
  it("refuses to start a quiz without questions, or a foreign one", async () => {
    const { hostSocket } = await roomWithHost();
    const empty = await createQuiz([]);
    expect(await errorCode(hostSocket, "quiz:start", { quizId: empty.quizId })).toBe("QUIZ_EMPTY");

    const { quizId } = await createQuiz([choice("Secret")]);
    const socket = await t.connect(other.cookie);
    await joinRoom(socket, await createRoom(other.headers));
    expect(await errorCode(socket, "quiz:start", { quizId })).toBe("QUIZ_NOT_FOUND");
    expect(await errorCode(socket, "quiz:start", { quizId: "not-a-uuid" })).toBe("QUIZ_NOT_FOUND");
  });

  it("rejects an answer when no quiz is active", async () => {
    const { hostSocket } = await roomWithHost();
    expect(await errorCode(hostSocket, "quiz:answer", { questionId: "q", answer: "a" })).toBe("QUIZ_NOT_ACTIVE");
  });

  it("counts answers and restores the state for everyone who reloads", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { quizId, questionIds } = await createQuiz([{ ...choice("Pick", ["Yes", "No"], ["a"]), explanation: "Why it is so" }]);
    const students = await Promise.all(Array.from({ length: 6 }, () => student(code)));
    await send(hostSocket, "quiz:start", { quizId });

    for (const [i, { socket }] of students.entries()) {
      const counted = nextEvent<QuizAnswers>(hostSocket, "quiz:answers");
      await send(socket, "quiz:answer", { questionId: questionIds[0], answer: i < 5 ? "a" : "b" });
      await counted;
    }

    // Before the solution: the host sees results, a participant only their own answer.
    const hidden = (await student(code, students[5].token)).joined.snapshot.quiz!;
    expect(hidden).toMatchObject({ myAnswer: "b", solution: null, mcResults: null });
    expect(JSON.stringify(hidden)).not.toMatch(/correct|Why it is so/);
    expect(await errorCode(students[0].socket, "quiz:answer", { questionId: questionIds[0], answer: "Yes" })).toBe(
      "INVALID_OPTION",
    );
    expect((await joinRoom(hostSocket, code)).snapshot.quiz!.mcResults).toEqual({ a: 5, b: 1 });

    const revealed = nextEvent<QuizRevealed>(students[0].socket, "quiz:revealed");
    await send(hostSocket, "quiz:reveal", {});
    expect(await revealed).toMatchObject({
      correctOptionIds: ["a"],
      explanation: "Why it is so",
      results: { a: 5, b: 1 },
    });
    expect((await student(code, students[5].token)).joined.snapshot.quiz).toMatchObject({
      solution: { correctOptionIds: ["a"] },
      mcResults: { a: 5, b: 1 },
    });

    await send(hostSocket, "quiz:next", {});
    expect((await joinRoom(hostSocket, code)).snapshot.quiz!.finished).toBe(true);
    await send(hostSocket, "quiz:end", {});
    expect((await joinRoom(hostSocket, code)).snapshot.quiz).toBeNull();
  });
});
