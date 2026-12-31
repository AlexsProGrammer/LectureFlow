import type { Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Poll, ShowResults } from "@lectureflow/shared";
import { LIMITS } from "@lectureflow/shared/limits";
import { redis } from "../src/plugins/redis.js";
import { addVote, createPoll, getCounts } from "../src/services/polls.js";
import { closeRoom, createRoom } from "../src/services/rooms.js";
import { errorCode, joinRoom, nextEvent, send, startTestApp, type TestApp } from "./helpers.js";

interface Results {
  pollId: string;
  counts: Record<string, number>;
  total: number;
}

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser("polls-host");
});
afterAll(() => t.close());
beforeEach(async () => {
  const counters = await redis.keys("rl:*");
  if (counters.length) await redis.del(...counters);
});

async function roomWithHost() {
  const { code } = await createRoom({ ownerId: host.id });
  const hostSocket = await t.connect(host.cookie);
  await joinRoom(hostSocket, code);
  return { code, hostSocket };
}

async function student(code: string, token?: string) {
  const socket = await t.connect();
  const joined = await joinRoom(socket, code, token);
  return { socket, token: joined.participantToken!, polls: joined.snapshot.polls };
}

async function startPoll(hostSocket: Socket, showResults?: ShowResults) {
  const created = nextEvent<Poll>(hostSocket, "poll:created");
  await send(hostSocket, "poll:create", { question: "Tea?", options: ["yes", "no"], showResults });
  const poll = await created;
  return { pollId: poll.id, yes: poll.options[0].id, no: poll.options[1].id };
}

/** Every result update a socket receives. */
function results(socket: Socket) {
  const received: Results[] = [];
  socket.on("poll:results", (update: Results) => received.push(update));
  return received;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 600));

describe("polls", () => {
  it("counts one vote per participant, and only for existing options of open polls", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { pollId, yes, no } = await startPoll(hostSocket);
    const { socket } = await student(code);

    expect(await errorCode(socket, "poll:vote", { pollId: "nope", optionId: yes })).toBe("POLL_NOT_FOUND");
    expect(await errorCode(socket, "poll:vote", { pollId, optionId: "nope" })).toBe("INVALID_OPTION");
    expect(await errorCode(hostSocket, "poll:vote", { pollId, optionId: yes })).toBe("FORBIDDEN");
    expect(await errorCode(socket, "poll:vote", { pollId, optionId: yes })).toBe("OK");
    expect(await errorCode(socket, "poll:vote", { pollId, optionId: no })).toBe("ALREADY_VOTED");

    await send(hostSocket, "poll:close", { pollId });
    const late = (await student(code)).socket;
    expect(await errorCode(late, "poll:vote", { pollId, optionId: no })).toBe("POLL_CLOSED");
    await send(hostSocket, "poll:reopen", { pollId });
    expect(await errorCode(late, "poll:vote", { pollId, optionId: no })).toBe("OK");

    expect(await getCounts(code, pollId)).toEqual({ counts: { [yes]: 1, [no]: 1 }, total: 2 });
    await send(hostSocket, "poll:delete", { pollId });
    expect((await joinRoom(hostSocket, code)).snapshot.polls).toEqual([]);
    expect(await errorCode(late, "poll:vote", { pollId, optionId: no })).toBe("POLL_NOT_FOUND");
  });

  it("counts 501 simultaneous votes of one participant once", async () => {
    const { code } = await createRoom({ ownerId: host.id });
    const poll = { id: "p", question: "?", options: [{ id: "a", text: "a" }], showResults: "live" as const };
    await createPoll(code, { ...poll, createdAt: 0 });
    const outcomes = await Promise.all(Array.from({ length: 501 }, () => addVote(code, "p", "a", "one")));
    expect(outcomes.filter((outcome) => outcome === "OK")).toHaveLength(1);
    expect(await getCounts(code, "p")).toEqual({ counts: { a: 1 }, total: 1 });
    await closeRoom(code);
  });

  it("rejects duplicate and empty options, and too many polls", async () => {
    const { hostSocket } = await roomWithHost();
    for (const options of [["Yes", " yes "], ["a", "  "], ["a"]]) {
      expect(await errorCode(hostSocket, "poll:create", { question: "?", options })).toBe("VALIDATION_FAILED");
    }
    for (let i = 0; i < LIMITS.pollsPerRoom; i++) {
      await redis.del(...(await redis.keys("rl:*")), "rl:none");
      await send(hostSocket, "poll:create", { question: `${i}`, options: ["a", "b"] });
    }
    await redis.del(...(await redis.keys("rl:*")));
    expect(await errorCode(hostSocket, "poll:create", { question: "?", options: ["a", "b"] })).toBe("POLL_LIMIT");
  });

  it("shows the numbers of an `afterVote` poll only to those who voted", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { pollId, yes } = await startPoll(hostSocket, "afterVote");
    const voter = await student(code);
    const tab = await student(code, voter.token);
    const watcher = await student(code);
    const logs = [hostSocket, voter.socket, tab.socket, watcher.socket].map(results);

    await send(voter.socket, "poll:vote", { pollId, optionId: yes });
    await settle();
    expect(logs.map((log) => log.length)).toEqual([1, 1, 1, 0]);
    expect((await student(code)).polls).toMatchObject([{ hasVoted: false, counts: null, total: null }]);
    expect((await student(code, voter.token)).polls).toMatchObject([{ hasVoted: true, counts: { [yes]: 1 } }]);

    // Nothing can be influenced once it is closed.
    await send(hostSocket, "poll:close", { pollId });
    await settle();
    expect(logs[3].at(-1)).toEqual({ pollId, counts: { [yes]: 1 }, total: 1 });
  });

  it("shows the numbers of an `afterClose` poll only once it is closed", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { pollId, yes } = await startPoll(hostSocket, "afterClose");
    const { socket, token } = await student(code);
    const log = results(socket);
    await send(socket, "poll:vote", { pollId, optionId: yes });
    await settle();
    expect(log).toEqual([]);
    expect((await student(code, token)).polls).toMatchObject([{ hasVoted: true, counts: null }]);
    await send(hostSocket, "poll:close", { pollId });
    await settle();
    expect(log).toEqual([{ pollId, counts: { [yes]: 1 }, total: 1 }]);
  });

  it("shows a late joiner the numbers of a `live` poll at once", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { pollId, yes } = await startPoll(hostSocket, "live");
    await send((await student(code)).socket, "poll:vote", { pollId, optionId: yes });
    expect((await student(code)).polls).toMatchObject([{ hasVoted: false, counts: { [yes]: 1 }, total: 1 }]);
  });

  it("bundles the updates when 200 participants vote at once", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { pollId, yes, no } = await startPoll(hostSocket, "live");
    const students = await Promise.all(Array.from({ length: 200 }, () => student(code)));
    const logs = [hostSocket, ...students.map((s) => s.socket)].map(results);

    const started = Date.now();
    await Promise.all(students.map(({ socket }, i) => send(socket, "poll:vote", { pollId, optionId: i % 4 ? yes : no })));
    expect(Date.now() - started).toBeLessThan(1000);
    await settle();

    for (const log of logs) {
      expect(log.length).toBeLessThanOrEqual(6);
      expect(log.at(-1)).toEqual({ pollId, counts: { [yes]: 150, [no]: 50 }, total: 200 });
    }
  });
});
