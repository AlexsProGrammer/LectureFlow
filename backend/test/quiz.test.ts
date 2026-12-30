import type { Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionInput, Quiz, QuizState, Run } from "@lectureflow/shared";
import { db } from "../src/db/index.js";
import { redis } from "../src/plugins/redis.js";
import { deleteUnusedMedia } from "../src/services/media.js";
import { deleteOldRuns, storeRun } from "../src/services/quizRuns.js";
import { closeRoom, getRoom } from "../src/services/rooms.js";
import { saveEndingRuns } from "../src/services/liveQuiz.js";
import { choice, openText } from "./quizData.js";
import { errorCode, joinRoom, nextEvent, send, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;
let other: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser("live-host");
  other = await t.createUser("live-other");
});
afterAll(() => t.close());
beforeEach(async () => {
  const counters = [...(await redis.keys("rl:*")), ...(await redis.keys("fastify-rate-limit-*"))];
  if (counters.length) await redis.del(...counters);
});

const api = (method: "GET" | "POST" | "DELETE", url: string, payload?: object, headers = host.headers) =>
  t.app.inject({ method, url, headers, payload });

async function createQuiz(questions: QuestionInput[], title = "Live quiz") {
  const res = await api("POST", "/api/quizzes", { title, questions });
  return res.json<Quiz>();
}

/** A room with its host, and a started quiz. */
async function running(questions: QuestionInput[]) {
  const quiz = await createQuiz(questions);
  const { code } = (await api("POST", "/api/rooms", { name: "Lecture" })).json<{ code: string }>();
  const hostSocket = await t.connect(host.cookie);
  await joinRoom(hostSocket, code);
  await send(hostSocket, "quiz:start", { quizId: quiz.id });
  const ids = quiz.questions.map((q) => q.id);
  return { code, hostSocket, quiz, ids };
}

async function student(code: string, token?: string) {
  const socket = await t.connect();
  const joined = await joinRoom(socket, code, token);
  return { socket, token: joined.participantToken!, quiz: joined.snapshot.quiz! };
}

const students = async (code: string, n: number) =>
  Promise.all(Array.from({ length: n }, () => student(code).then((s) => s.socket)));

const stateOf = async (socket: Socket, code: string) => (await joinRoom(socket, code)).snapshot.quiz;

const runs = async (quizId: string, headers = host.headers) =>
  (await api("GET", `/api/runs?quizId=${quizId}`, undefined, headers)).json<{ id: string }[]>();

const runOf = async (runId: string) => (await api("GET", `/api/runs/${runId}`)).json<Run>();

const step = (socket: Socket, event: "quiz:next" | "quiz:reveal", expectedIndex: number) =>
  send(socket, event, { expectedIndex });

describe("phases", () => {
  const all = async (hostSocket: Socket) => {
    const codes = [];
    for (const event of ["quiz:reveal", "quiz:next", "quiz:addTime", "quiz:stopTimer"] as const) {
      codes.push(await errorCode(hostSocket, event, { expectedIndex: 0 }));
    }
    return codes;
  };

  it("allows only the changes that fit the phase", async () => {
    const { code, hostSocket, ids, quiz } = await running([choice("One"), choice("Two")]);
    const [anna] = await students(code, 1);
    // Without a time limit there is nothing to add to.
    expect(await errorCode(hostSocket, "quiz:addTime", { expectedIndex: 0 })).toBe("STALE_ACTION");
    expect(await errorCode(hostSocket, "quiz:save", {})).toBe("STALE_ACTION");
    expect(await errorCode(hostSocket, "quiz:start", { quizId: quiz.id })).toBe("QUIZ_RUNNING");
    expect(await errorCode(hostSocket, "quiz:next", { expectedIndex: 1 })).toBe("STALE_ACTION");

    await step(hostSocket, "quiz:reveal", 0);
    expect(await errorCode(anna, "quiz:answer", { questionId: ids[0], optionIds: ["a"] })).toBe("QUESTION_NOT_ACTIVE");
    expect(await errorCode(hostSocket, "quiz:reveal", { expectedIndex: 0 })).toBe("STALE_ACTION");
    expect(await errorCode(hostSocket, "quiz:stopTimer", { expectedIndex: 0 })).toBe("STALE_ACTION");

    await step(hostSocket, "quiz:next", 0);
    expect(await errorCode(anna, "quiz:answer", { questionId: ids[0], optionIds: ["a"] })).toBe("QUESTION_NOT_ACTIVE");
    // The next step may also skip revealing.
    await step(hostSocket, "quiz:next", 1);
    expect((await stateOf(hostSocket, code))!.phase).toBe("finished");
    for (const [i, answer] of (await all(hostSocket)).entries()) expect(answer, `${i}`).toBe("STALE_ACTION");

    await send(hostSocket, "quiz:end", {});
    expect(await stateOf(hostSocket, code)).toBeNull();
    expect(await all(hostSocket)).toEqual(Array(4).fill("QUIZ_NOT_ACTIVE"));
    expect(await errorCode(hostSocket, "quiz:end", {})).toBe("QUIZ_NOT_ACTIVE");
  });

  it("advances by one question when the button is clicked twice", async () => {
    const { code, hostSocket } = await running([choice("One"), choice("Two"), choice("Three")]);
    const answers = await Promise.all([1, 2].map(() => errorCode(hostSocket, "quiz:next", { expectedIndex: 0 })));
    expect(answers.sort()).toEqual(["OK", "STALE_ACTION"]);
    expect((await stateOf(hostSocket, code))!.index).toBe(1);
  });
});

describe("answers", () => {
  it("counts one answer per participant and scores exact selections", async () => {
    const { code, hostSocket, ids, quiz } = await running([
      choice("One", ["A", "B", "C"], ["a"]),
      choice("Several", ["A", "B", "C"], ["a", "c"]),
    ]);
    const [anna, ben, cleo] = await students(code, 3);
    const answer = (socket: Socket, i: number, optionIds: string[]) =>
      errorCode(socket, "quiz:answer", { questionId: ids[i], optionIds });

    expect(await answer(anna, 0, ["a", "b"])).toBe("INVALID_OPTION");
    expect(await answer(anna, 0, ["z"])).toBe("INVALID_OPTION");
    expect(await errorCode(anna, "quiz:answer", { questionId: ids[0], text: "a" })).toBe("INVALID_OPTION");
    expect(await errorCode(hostSocket, "quiz:answer", { questionId: ids[0], optionIds: ["a"] })).toBe("FORBIDDEN");
    expect(await answer(anna, 0, ["a"])).toBe("OK");
    expect(await answer(anna, 0, ["b"])).toBe("ALREADY_ANSWERED");
    expect(await answer(ben, 0, ["b"])).toBe("OK");
    await step(hostSocket, "quiz:next", 0);

    expect(await answer(anna, 1, ["a", "a"])).toBe("INVALID_OPTION");
    expect(await answer(anna, 1, ["c", "a"])).toBe("OK");
    expect(await answer(ben, 1, ["a"])).toBe("OK");
    expect(await answer(cleo, 1, ["a", "b", "c"])).toBe("OK");
    await step(hostSocket, "quiz:next", 1);

    const [{ id }] = await runs(quiz.id);
    const run = await runOf(id);
    expect(run).toMatchObject({ participantCount: 3, roomName: "Lecture", title: "Live quiz" });
    expect(run.questions.map((q) => q.results)).toEqual([
      { answered: 2, correct: 1, counts: { a: 1, b: 1 }, answers: [] },
      { answered: 3, correct: 1, counts: { a: 3, b: 1, c: 2 }, answers: [] },
    ]);
  });

  it("counts 300 answers at the same time exactly once", async () => {
    const { code, hostSocket, ids } = await running([choice("Rush")]);
    const sockets = await students(code, 300);
    const outcomes = await Promise.all(
      [...sockets, ...sockets.slice(0, 50)].map((socket) =>
        errorCode(socket, "quiz:answer", { questionId: ids[0], optionIds: ["a"] }),
      ),
    );
    expect(outcomes.filter((code) => code === "OK")).toHaveLength(300);
    expect(outcomes.filter((code) => code === "ALREADY_ANSWERED")).toHaveLength(50);
    const state = (await stateOf(hostSocket, code))!;
    expect(state).toMatchObject({ answered: 300, counts: { a: 300 } });
  }, 60_000);

  it("rejects answers after the deadline, and takes them again with more time", async () => {
    const { code, hostSocket, ids } = await running([{ ...choice("Quick"), timeLimitSeconds: 30 }, choice("Slow")]);
    const [anna] = await students(code, 1);
    const first = (await stateOf(hostSocket, code))!;
    expect(first.deadline! - first.serverNow).toBeGreaterThan(25_000);

    await redis.hset(`room:${code}:quiz`, "deadline", Date.now() - 2000);
    const late = () => errorCode(anna, "quiz:answer", { questionId: ids[0], optionIds: ["a"] });
    expect(await late()).toBe("QUESTION_NOT_ACTIVE");
    await send(hostSocket, "quiz:addTime", { expectedIndex: 0 });
    const more = (await stateOf(hostSocket, code))!;
    expect(more.deadline! - more.serverNow).toBeGreaterThan(25_000);
    expect(await late()).toBe("OK");
    await send(hostSocket, "quiz:stopTimer", { expectedIndex: 0 });
    expect((await stateOf(hostSocket, code))!.deadline).toBeNull();
    await step(hostSocket, "quiz:next", 0);
    expect((await stateOf(hostSocket, code))!.deadline).toBeNull();
  });

  it("shows open answers to the host one by one, and hides them with their twins", async () => {
    const { code, hostSocket, ids, quiz } = await running([openText("Why?")]);
    const [anna, ben, cleo] = await students(code, 3);
    const first = nextEvent<{ id: string; text: string }>(hostSocket, "quiz:openAnswer");
    await send(anna, "quiz:answer", { questionId: ids[0], text: "Rude  word" });
    const { id, text } = await first;
    expect(text).toBe("Rude  word");
    await send(ben, "quiz:answer", { questionId: ids[0], text: "rude word" });
    await send(cleo, "quiz:answer", { questionId: ids[0], text: "Fine" });

    await send(hostSocket, "quiz:hideAnswer", { answerId: id });
    expect((await stateOf(hostSocket, code))!.openAnswers!.map((a) => a.text)).toEqual(["Fine"]);
    await send(hostSocket, "quiz:end", {});
    const [run] = await runs(quiz.id);
    expect((await runOf(run.id)).questions[0].results).toMatchObject({ answered: 3, answers: ["Fine"] });
  });
});

describe("secrecy and state", () => {
  it("tells students nothing about the solution before it is revealed", async () => {
    const questions: QuestionInput[] = [
      { ...choice("Pick", ["Yes", "No"], ["b"]), explanation: "Because of the secret" },
      openText("Why?"),
    ];
    const { code, hostSocket, ids } = await running(questions);
    const watcher = await t.connect();
    const received: unknown[] = [];
    watcher.onAny((...args) => received.push(args));
    const joined = await joinRoom(watcher, code);
    const [anna] = await students(code, 1);

    const results = nextEvent<{ counts: object }>(hostSocket, "quiz:results");
    await send(anna, "quiz:answer", { questionId: ids[0], optionIds: ["a"] });
    expect((await results).counts).toEqual({ a: 1 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    let seen = JSON.stringify([joined.snapshot, received]);
    expect(seen).toContain("quiz:progress");
    expect(seen).not.toMatch(/correctOptionIds|secret|quiz:results|quiz:openAnswer|"a":1/);
    expect(joined.snapshot.quiz).toMatchObject({ solution: null, counts: null, openAnswers: null, summary: null });

    const revealed = nextEvent<QuizState>(watcher, "quiz:state");
    await step(hostSocket, "quiz:reveal", 0);
    expect(await revealed).toMatchObject({
      phase: "revealed",
      solution: { correctOptionIds: ["b"], explanation: "Because of the secret" },
      counts: { a: 1 },
    });

    await step(hostSocket, "quiz:next", 0);
    received.length = 0;
    const openAnswer = nextEvent(hostSocket, "quiz:openAnswer");
    await send(anna, "quiz:answer", { questionId: ids[1], text: "my private thought" });
    await openAnswer;
    await new Promise((resolve) => setTimeout(resolve, 300));
    seen = JSON.stringify([received, await stateOf(watcher, code)]);
    expect(seen).not.toContain("private thought");
  });

  it("restores who has answered after a reload, and lets late joiners only watch", async () => {
    const { code, hostSocket, ids } = await running([choice("Pick")]);
    const anna = await student(code);
    const state = nextEvent<QuizState>(anna.socket, "quiz:state");
    await send(anna.socket, "quiz:answer", { questionId: ids[0], optionIds: ["a"] });
    expect((await student(code, anna.token)).quiz.hasAnswered).toBe(true);
    await step(hostSocket, "quiz:reveal", 0);
    expect((await state).hasAnswered).toBe(true);

    const late = await student(code);
    expect(late.quiz).toMatchObject({ phase: "revealed", hasAnswered: false, counts: { a: 1 } });
    expect(await errorCode(late.socket, "quiz:answer", { questionId: ids[0], optionIds: ["a"] })).toBe(
      "QUESTION_NOT_ACTIVE",
    );
  });
});

describe("saved results", () => {
  it("saves once on the last question, and keeps runs apart", async () => {
    const { code, hostSocket, ids, quiz } = await running([choice("Only")]);
    const [anna] = await students(code, 1);
    await send(anna, "quiz:answer", { questionId: ids[0], optionIds: ["a"] });
    await step(hostSocket, "quiz:next", 0);
    expect((await stateOf(hostSocket, code))!.saved).toBe(true);
    expect(await runs(quiz.id)).toHaveLength(1);

    // A stored, finished quiz may be replaced; the second run starts at zero.
    await send(hostSocket, "quiz:start", { quizId: quiz.id });
    expect((await stateOf(hostSocket, code))!).toMatchObject({ answered: 0, counts: {}, phase: "question" });
    await send(hostSocket, "quiz:end", {});
    const both = await runs(quiz.id);
    expect(both).toHaveLength(2);
    const answered = await Promise.all(both.map(async (run) => (await runOf(run.id)).questions[0].results.answered));
    expect(answered).toEqual([0, 1]);
  });

  it("does not create a second run for quiz:end after finishing", async () => {
    const { hostSocket, quiz } = await running([choice("Only")]);
    await step(hostSocket, "quiz:next", 0);
    await send(hostSocket, "quiz:end", {});
    expect(await runs(quiz.id)).toHaveLength(1);
  });

  it("keeps everything while the database is down, and stores it on a new try", async () => {
    const { code, hostSocket, ids, quiz } = await running([choice("Only")]);
    const [anna] = await students(code, 1);
    await send(anna, "quiz:answer", { questionId: ids[0], optionIds: ["a"] });

    const down = vi.spyOn(db, "transaction").mockRejectedValue(new Error("database is down"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await errorCode(hostSocket, "quiz:next", { expectedIndex: 0 })).toBe("SAVE_FAILED");
    expect((await stateOf(hostSocket, code))!).toMatchObject({ phase: "finished", saved: false });
    expect(await errorCode(hostSocket, "quiz:end", {})).toBe("SAVE_FAILED");
    expect(await errorCode(hostSocket, "quiz:start", { quizId: quiz.id })).toBe("QUIZ_RUNNING");
    expect((await api("DELETE", `/api/rooms/${code}`)).json()).toEqual({ error: { code: "SAVE_FAILED" } });
    expect(await getRoom(code)).not.toBeNull();
    down.mockRestore();
    quiet.mockRestore();

    await send(hostSocket, "quiz:save", {});
    expect((await stateOf(hostSocket, code))!.saved).toBe(true);
    const [run] = await runs(quiz.id);
    expect((await runOf(run.id)).questions[0].results.counts).toEqual({ a: 1 });
  });

  it("saves when the room is closed or about to end, and updates that run", async () => {
    const closed = await running([choice("Only")]);
    await closeRoom(closed.code);
    expect(await runs(closed.quiz.id)).toHaveLength(1);

    const ending = await running([choice("Only")]);
    await redis.zadd("rooms:active", Date.now() + 60_000, ending.code);
    await saveEndingRuns();
    const [before] = await runs(ending.quiz.id);
    const [anna] = await students(ending.code, 1);
    await send(anna, "quiz:answer", { questionId: ending.ids[0], optionIds: ["a"] });
    await send(ending.hostSocket, "quiz:end", {});
    const after = await runs(ending.quiz.id);
    expect(after.map((r) => r.id)).toEqual([before.id]);
    expect((await runOf(before.id)).questions[0].results.answered).toBe(1);
  });

  it("belongs to the teacher alone", async () => {
    const { hostSocket, quiz } = await running([choice("Only")]);
    await send(hostSocket, "quiz:end", {});
    const [{ id }] = await runs(quiz.id);
    expect(await runs(quiz.id, other.headers)).toEqual([]);
    for (const [method, url] of [
      ["GET", `/api/runs/${id}`],
      ["GET", `/api/runs/${id}/export?format=csv`],
      ["DELETE", `/api/runs/${id}`],
    ] as const) {
      expect((await api(method, url, undefined, other.headers)).json(), url).toEqual({ error: { code: "RUN_NOT_FOUND" } });
    }
    expect((await t.app.inject({ method: "GET", url: `/api/runs/${id}` })).statusCode).toBe(401);
    expect((await api("DELETE", `/api/runs/${id}`)).statusCode).toBe(204);
    expect(await runs(quiz.id)).toEqual([]);
  });

  it("outlives its quiz, image included, and exports safe CSV", async () => {
    const [{ id: ownerId }] = (await db.query.users.findMany({ where: (u, { eq }) => eq(u.username, "live-host") }));
    const { media } = await import("../src/db/schema.js");
    const [image] = await db
      .insert(media)
      .values({ ownerId, filename: "kept.webp", sizeBytes: 1, width: 1, height: 1, createdAt: new Date(0) })
      .returning();
    const { hostSocket, code, ids, quiz } = await running([
      { ...choice("=HYPERLINK(1); \"x\"", ["+1", "B"], ["a"]), mediaId: image.id },
      openText("Why?"),
    ]);
    const [anna] = await students(code, 1);
    await send(anna, "quiz:answer", { questionId: ids[0], optionIds: ["a"] });
    await step(hostSocket, "quiz:next", 0);
    await send(anna, "quiz:answer", { questionId: ids[1], text: "@SUM(A1)" });
    await send(hostSocket, "quiz:end", {});
    expect((await api("DELETE", `/api/quizzes/${quiz.id}`)).statusCode).toBe(204);
    await deleteUnusedMedia();
    expect(await db.query.media.findFirst({ where: (m, { eq }) => eq(m.id, image.id) })).toBeDefined();

    const all = (await api("GET", "/api/runs")).json<{ id: string; quizId: string | null; title: string }[]>();
    const run = all.find((r) => r.quizId === null)!;
    const res = await api("GET", `/api/runs/${run.id}/export?format=csv`);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.body.startsWith("\uFEFFquestion_number;")).toBe(true);
    expect(res.body).toContain(`1;"'=HYPERLINK(1); ""x""";single_choice;'+1;1;1;1;100\r\n`);
    expect(res.body).toContain("2;Why?;open_text;'@SUM(A1);;1;1;100\r\n");
  });

  it("deletes old results only", async () => {
    const [{ id: ownerId }] = (await db.query.users.findMany({ where: (u, { eq }) => eq(u.username, "live-host") }));
    const old = new Date(Date.now() - 400 * 24 * 3600_000);
    const id = crypto.randomUUID();
    await storeRun({
      id, quizId: crypto.randomUUID(), ownerId, roomName: "", title: "Old", startedAt: old, endedAt: old,
      participantCount: 0, questions: [],
    });
    expect(await deleteOldRuns()).toBe(1);
    expect((await api("GET", `/api/runs/${id}`)).statusCode).toBe(404);
  });
});
