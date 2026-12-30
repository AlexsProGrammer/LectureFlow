import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOM_CODE_PATTERN } from "@lectureflow/shared/limits";
import { redis } from "../src/plugins/redis.js";
import { closeExpiredRooms, closeRoom, createRoom, getRoom, onRoomClose } from "../src/services/rooms.js";
import { joinRoom, nextEvent, send, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let owner: Awaited<ReturnType<TestApp["createUser"]>>;
let other: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  owner = await t.createUser("rooms-owner");
  other = await t.createUser("rooms-other");
});
afterAll(() => t.close());

async function keysOf(code: string) {
  const found: string[] = [];
  let cursor = "0";
  do {
    const [next, keys] = await redis.scan(cursor, "MATCH", `*${code}*`, "COUNT", 1000);
    found.push(...keys);
    cursor = next;
  } while (cursor !== "0");
  return found;
}

/** A room that has one key of every kind. */
async function busyRoom(lifetimeMs?: number) {
  const { code } = await createRoom({ ownerId: owner.id, lifetimeMs });
  const hostSocket = await t.connect(owner.cookie);
  await joinRoom(hostSocket, code);
  const student = await t.connect();
  await joinRoom(student, code);
  await send(student, "chat:send", { text: "hi" });
  const poll = await send(hostSocket, "poll:create", { question: "?", options: ["a", "b"] });
  const [created] = (await joinRoom(hostSocket, code)).snapshot.polls;
  await send(student, "poll:vote", { pollId: poll.id, optionId: created.options[0].id });
  // One key of every other kind of the chat and the polls.
  const { id: messageId } = await send(student, "chat:send", { text: "question" });
  await send(student, "chat:send", { text: "reply", parentId: messageId });
  await send(student, "chat:send", { text: "bye", parentId: messageId });
  await send(student, "chat:delete", { id: messageId });
  await send(hostSocket, "chat:setAnswered", { id: messageId, answered: true });
  await send(hostSocket, "chat:block", { messageId });
  await send(hostSocket, "chat:unblockAll", {});
  await send(hostSocket, "chat:block", { messageId });
  await send(hostSocket, "chat:setOptions", { replies: "host" });
  await send(hostSocket, "poll:close", { pollId: poll.id });

  const headers = owner.headers;
  const quiz = await t.app.inject({ method: "POST", url: "/api/quizzes", headers, payload: { title: "Q" } });
  const { id } = quiz.json<{ id: string }>();
  const question = await t.app.inject({
    method: "POST",
    url: `/api/quizzes/${id}/questions`,
    headers,
    payload: { content: "?", options: ["A"] },
  });
  await send(hostSocket, "quiz:start", { quizId: id });
  await send(student, "quiz:answer", { questionId: question.json<{ id: string }>().id, answer: "A" });
  return { code, hostSocket, student };
}

const api = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object, headers = owner.headers) =>
  t.app.inject({ method, url, headers, payload });

describe("room service", () => {
  it("creates different rooms in parallel, with readable codes", async () => {
    const rooms = await Promise.all(Array.from({ length: 200 }, () => createRoom({ ownerId: owner.id })));
    const codes = rooms.map((room) => room.code);
    expect(new Set(codes).size).toBe(200);
    for (const code of codes) expect(code).toMatch(ROOM_CODE_PATTERN);
    await Promise.all(codes.map((code) => closeRoom(code)));
  });

  it("gives every key of a room the room's expiry", async () => {
    const { code } = await busyRoom();
    const keys = await keysOf(code);
    expect(keys.length).toBeGreaterThanOrEqual(8);
    const expiries = await Promise.all(keys.map((key) => redis.call("PEXPIRETIME", key)));
    expect(new Set(expiries).size).toBe(1);
    await closeRoom(code);
  });

  it("leaves no key behind when a room is closed", async () => {
    const closed: string[] = [];
    onRoomClose(async (room) => void closed.push(room.code));
    const { code, student } = await busyRoom();
    const event = nextEvent<{ reason: string }>(student, "room:closed");
    await closeRoom(code);
    expect((await event).reason).toBe("closed");
    expect(closed).toContain(code);
    expect(await keysOf(code)).toEqual([]);
    expect(await redis.zscore("rooms:active", code)).toBeNull();
    expect(await redis.sismember(`rooms:owner:${owner.id}`, code)).toBe(0);
    expect(await send(student, "room:leave", {}).catch((err: Error) => err.message)).toContain("ROOM_NOT_FOUND");
  });

  it("announces and removes expired rooms", async () => {
    const { code, student } = await busyRoom(1500);
    await new Promise((resolve) => setTimeout(resolve, 1600));
    expect(await getRoom(code)).toBeNull();
    const event = nextEvent<{ reason: string }>(student, "room:closed");
    await closeExpiredRooms();
    expect((await event).reason).toBe("expired");
    expect(await keysOf(code)).toEqual([]);
    expect(await redis.zscore("rooms:active", code)).toBeNull();
  });
});

describe("room routes", () => {
  it("names, extends, lists and closes a room", async () => {
    const created = await api("POST", "/api/rooms", { name: "  Algebra  " });
    expect(created.statusCode).toBe(201);
    const room = created.json<{ code: string; name: string; expiresAt: number }>();
    expect(room.name).toBe("Algebra");

    const socket = await t.connect();
    await joinRoom(socket, room.code);
    const updated = nextEvent<{ name: string }>(socket, "room:updated");
    expect((await api("PATCH", `/api/rooms/${room.code}`, { name: "Analysis" })).json().name).toBe("Analysis");
    expect((await updated).name).toBe("Analysis");

    const longer = (await api("POST", `/api/rooms/${room.code}/extend`, { hours: 24 })).json<{ expiresAt: number }>();
    expect(longer.expiresAt - room.expiresAt).toBe(24 * 3600_000);
    const capped = (await api("POST", `/api/rooms/${room.code}/extend`, { hours: 168 })).json<{ expiresAt: number }>();
    expect(capped.expiresAt).toBeLessThanOrEqual(Date.now() + 7 * 24 * 3600_000);
    expect((await api("POST", `/api/rooms/${room.code}/extend`, { hours: 1000 })).statusCode).toBe(400);

    const list = (await api("GET", "/api/rooms")).json<{ code: string }[]>();
    expect(list.map((r) => r.code)).toContain(room.code);

    expect((await api("DELETE", `/api/rooms/${room.code}`)).statusCode).toBe(204);
    expect((await api("GET", `/api/rooms/${room.code}`)).json()).toEqual({ error: { code: "ROOM_NOT_FOUND" } });
  });

  it("keeps other admins out, but not the super admin", async () => {
    const { code } = (await api("POST", "/api/rooms")).json<{ code: string }>();
    for (const [method, url, payload] of [
      ["GET", `/api/rooms/${code}`],
      ["PATCH", `/api/rooms/${code}`, { name: "x" }],
      ["POST", `/api/rooms/${code}/extend`, { hours: 1 }],
      ["DELETE", `/api/rooms/${code}`],
    ] as const) {
      expect((await api(method, url, payload, other.headers)).statusCode, `${method} ${url}`).toBe(403);
    }
    expect((await api("GET", "/api/rooms", undefined, other.headers)).json()).toEqual([]);
    const root = await t.createUser("rooms-root", "superadmin");
    const list = (await api("GET", "/api/rooms", undefined, root.headers)).json<{ code: string }[]>();
    expect(list.map((r) => r.code)).toContain(code);
    expect((await api("DELETE", `/api/rooms/${code}`, undefined, root.headers)).statusCode).toBe(204);
  });
});
