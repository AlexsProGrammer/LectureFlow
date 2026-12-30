import type { Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { joinRoom, nextEvent, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;
let other: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser("socket-host");
  other = await t.createUser("socket-other");
});
afterAll(() => t.close());

async function createRoom() {
  const res = await t.app.inject({ method: "POST", url: "/api/rooms", headers: host.headers });
  return res.json<{ code: string }>().code;
}

async function createQuiz(questions: object[]) {
  const quiz = await t.app.inject({
    method: "POST",
    url: "/api/quizzes",
    headers: host.headers,
    payload: { title: "Socket quiz" },
  });
  const { id } = quiz.json<{ id: string }>();
  const ids: string[] = [];
  for (const payload of questions) {
    const res = await t.app.inject({
      method: "POST",
      url: `/api/quizzes/${id}/questions`,
      headers: host.headers,
      payload,
    });
    ids.push(res.json<{ id: string }>().id);
  }
  return { quizId: id, questionIds: ids };
}

async function roomWithHost() {
  const code = await createRoom();
  const hostSocket = await t.connect(host.cookie);
  await joinRoom(hostSocket, code);
  return { code, hostSocket };
}

const errorOf = (socket: Socket) => nextEvent<{ message: string }>(socket, "error");

describe("join_room", () => {
  it("marks only the room owner as host", async () => {
    const code = await createRoom();
    const flags = [];
    for (const cookie of [host.cookie, undefined, other.cookie]) {
      flags.push((await joinRoom(await t.connect(cookie), code)).isHost);
    }
    expect(flags).toEqual([true, false, false]);
  });

  it("reports an unknown room", async () => {
    const socket = await t.connect();
    const error = errorOf(socket);
    socket.emit("join_room", { code: "nosuch" });
    expect((await error).message).toBe("Room not found or expired");
  });
});

describe("live room", () => {
  it("delivers a chat message to a second client", async () => {
    const { code, hostSocket } = await roomWithHost();
    const student = await t.connect();
    await joinRoom(student, code);

    const received = nextEvent<{ content: string }>(hostSocket, "new_message");
    student.emit("send_chat", { roomId: code, content: "Hello" });
    expect((await received).content).toBe("Hello");
  });

  it("counts a poll vote as a number", async () => {
    const { code, hostSocket } = await roomWithHost();
    const created = nextEvent<{ id: string }>(hostSocket, "poll_created");
    hostSocket.emit("create_poll", { roomId: code, question: "Tea?", options: ["yes", "no"] });
    const poll = await created;

    const updated = nextEvent<{ results: Record<string, number> }>(hostSocket, "poll_update");
    hostSocket.emit("submit_poll", { roomId: code, questionId: poll.id, optionId: `${poll.id}-0` });
    expect((await updated).results).toEqual({ [`${poll.id}-0`]: 1 });
  });
});

describe("invalid payloads", () => {
  const events = [
    "join_room",
    "send_chat",
    "delete_chat",
    "mark_answered",
    "create_poll",
    "submit_poll",
    "start_quiz",
    "submit_answer",
    "next_question",
    "reveal_solution",
    "end_quiz",
  ];
  const payloads: [string, unknown[]][] = [
    ["no argument", []],
    ["undefined", [undefined]],
    ["null", [null]],
    ["a string", ["x"]],
    ["a number", [7]],
  ];

  it.each(events)("%s survives them", async (event) => {
    const socket = await t.connect();
    for (const [label, args] of payloads) {
      const error = errorOf(socket);
      socket.emit(event, ...args);
      expect((await error).message, label).toBe("Invalid payload");
    }
    await joinRoom(socket, await createRoom());
  });

  it("survives a client event named \"error\"", async () => {
    const socket = await t.connect();
    socket.emit("error", { message: "boom" });
    await joinRoom(socket, await createRoom());
  });
});

describe("quiz", () => {
  it("refuses to start a quiz without questions", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { quizId } = await createQuiz([]);
    const error = errorOf(hostSocket);
    hostSocket.emit("start_quiz", { roomCode: code, quizId });
    expect((await error).message).toBe("Quiz has no questions");
  });

  it("refuses to start a foreign quiz", async () => {
    const { quizId } = await createQuiz([{ content: "Secret", options: ["A"] }]);
    const room = await t.app.inject({ method: "POST", url: "/api/rooms", headers: other.headers });
    const socket = await t.connect(other.cookie);
    await joinRoom(socket, room.json<{ code: string }>().code);
    const error = errorOf(socket);
    socket.emit("start_quiz", { roomCode: room.json<{ code: string }>().code, quizId });
    expect((await error).message).toBe("You do not own this quiz");
  });

  it("rejects an answer when no quiz is active", async () => {
    const { code, hostSocket } = await roomWithHost();
    const error = errorOf(hostSocket);
    hostSocket.emit("submit_answer", { roomCode: code, questionId: "q", answer: "a" });
    expect((await error).message).toBe("No active quiz in this room");
  });

  it("reveals vote counts as numbers", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { quizId, questionIds } = await createQuiz([
      { content: "Pick", options: ["A", "B"], correct_answer: "A" },
    ]);
    const students = await Promise.all(Array.from({ length: 6 }, () => t.connect()));
    for (const student of students) await joinRoom(student, code);

    const started = nextEvent(students[5], "quiz_started");
    hostSocket.emit("start_quiz", { roomCode: code, quizId });
    await started;

    for (const [i, student] of students.entries()) {
      const counted = nextEvent(hostSocket, "quiz_answer_update");
      student.emit("submit_answer", { roomCode: code, questionId: questionIds[0], answer: i < 5 ? "A" : "B" });
      await counted;
    }

    const revealed = nextEvent<{ results: unknown }>(students[0], "quiz_solution_revealed");
    hostSocket.emit("reveal_solution", { roomCode: code });
    expect((await revealed).results).toEqual({ A: 5, B: 1 });
  });
});
