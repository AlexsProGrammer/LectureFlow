import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ChatMessage, JoinResult } from "@lectureflow/shared";
import { LIMITS } from "@lectureflow/shared/limits";
import { redis } from "../src/plugins/redis.js";
import { addMessage, getMessages, type StoredMessage } from "../src/services/chat.js";
import { closeRoom, createRoom } from "../src/services/rooms.js";
import { errorCode, joinRoom, nextEvent, send, startTestApp, type TestApp } from "./helpers.js";

let t: TestApp;
let host: Awaited<ReturnType<TestApp["createUser"]>>;

beforeAll(async () => {
  t = await startTestApp();
  host = await t.createUser("chat-host");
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

async function student(code: string) {
  const socket = await t.connect();
  const joined = await joinRoom(socket, code);
  return { socket, joined };
}

/** What somebody who joins now gets to see. */
const chatOf = async (code: string) => (await student(code)).joined.snapshot.chat;
const texts = (messages: ChatMessage[]) => messages.map((m) => m.text);

describe("chat", () => {
  // Regression: marking and writing used to rewrite the whole list and lose changes.
  it("loses nothing when marks and new messages arrive together", async () => {
    const { code, hostSocket } = await roomWithHost();
    const writers = await Promise.all(Array.from({ length: 6 }, () => student(code)));
    const old: string[] = [];
    for (let i = 0; i < 30; i++) {
      old.push((await send(writers[i % 6].socket, "chat:send", { text: `old ${i}` })).id);
    }
    const counters = await redis.keys("rl:*");
    await redis.del(...counters);

    await Promise.all([
      ...old.map((id) => send(hostSocket, "chat:setAnswered", { id, answered: true })),
      ...old.map((_, i) => send(writers[i % 6].socket, "chat:send", { text: `new ${i}` })),
    ]);

    const chat = await chatOf(code);
    expect(chat).toHaveLength(60);
    expect(new Set(chat.map((m) => m.id)).size).toBe(60);
    expect(chat.filter((m) => m.answered).map((m) => m.id).sort()).toEqual([...old].sort());

    await send(hostSocket, "chat:setAnswered", { id: old[0], answered: false });
    expect((await chatOf(code)).find((m) => m.id === old[0])!.answered).toBe(false);
    await closeRoom(code);
  });

  it("keeps replies one level deep and marks the host", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { socket } = await student(code);
    const question = await send(socket, "chat:send", { text: "question" });
    const reply = await send(hostSocket, "chat:send", { text: "answer", parentId: question.id });
    await send(socket, "chat:send", { text: "thanks", parentId: reply.id });
    await send(socket, "chat:send", { text: "another question" });

    const chat = await chatOf(code);
    expect(chat.map((m) => [m.text, m.parentId, m.isHost])).toEqual([
      ["question", null, false],
      ["answer", question.id, true],
      ["thanks", question.id, false],
      ["another question", null, false],
    ]);
    expect(await errorCode(socket, "chat:send", { text: "?", parentId: "nope" })).toBe("MESSAGE_NOT_FOUND");
    expect(await errorCode(hostSocket, "chat:setAnswered", { id: reply.id, answered: true })).toBe("MESSAGE_NOT_FOUND");
  });

  it("replaces a removed question that has replies, until the last one is gone", async () => {
    const { code } = await roomWithHost();
    const author = await student(code);
    const other = await student(code);
    const question = await send(author.socket, "chat:send", { text: "secret" });
    const reply = await send(other.socket, "chat:send", { text: "reply", parentId: question.id });

    const removed = nextEvent(other.socket, "chat:removed");
    await send(author.socket, "chat:delete", { id: question.id });
    expect(await removed).toEqual({ id: question.id, mode: "placeholder" });
    const chat = await chatOf(code);
    expect(chat.map((m) => [m.text, m.removed])).toEqual([["", true], ["reply", false]]);
    expect(JSON.stringify(chat)).not.toContain("secret");

    await send(other.socket, "chat:delete", { id: reply.id });
    expect(await chatOf(code)).toEqual([]);
  });

  it("removes a question with its replies when the host deletes it", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { socket } = await student(code);
    const question = await send(socket, "chat:send", { text: "question" });
    await send(socket, "chat:send", { text: "reply", parentId: question.id });
    await send(hostSocket, "chat:delete", { id: question.id });
    expect(await chatOf(code)).toEqual([]);
  });

  it("blocks the author of a message from writing, but not from voting", async () => {
    const { code, hostSocket } = await roomWithHost();
    const troll = await student(code);
    const bystander = await student(code);
    const { id } = await send(troll.socket, "chat:send", { text: "spam" });
    await send(hostSocket, "chat:block", { messageId: id });

    expect(await errorCode(troll.socket, "chat:send", { text: "more" })).toBe("CHAT_BLOCKED");
    expect(await errorCode(bystander.socket, "chat:send", { text: "fine" })).toBe("OK");
    const poll = await send(hostSocket, "poll:create", { question: "?", options: ["a", "b"] });
    const [{ options }] = (await joinRoom(hostSocket, code)).snapshot.polls;
    expect(await errorCode(troll.socket, "poll:vote", { pollId: poll.id, optionId: options[0].id })).toBe("OK");

    await send(hostSocket, "chat:unblockAll", {});
    expect(await errorCode(troll.socket, "chat:send", { text: "sorry" })).toBe("OK");

    const own = await send(hostSocket, "chat:send", { text: "host" });
    expect(await errorCode(hostSocket, "chat:block", { messageId: own.id })).toBe("FORBIDDEN");
  });

  it("enforces pause and reply rules, but not for the host", async () => {
    const { code, hostSocket } = await roomWithHost();
    const { socket } = await student(code);
    const { id } = await send(socket, "chat:send", { text: "question" });

    const changed = nextEvent(socket, "chat:options");
    await send(hostSocket, "chat:setOptions", { replies: "host" });
    expect(await changed).toEqual({ paused: false, replies: "host", approval: false });
    expect(await errorCode(socket, "chat:send", { text: "r", parentId: id })).toBe("CHAT_REPLIES_HOST_ONLY");
    expect(await errorCode(hostSocket, "chat:send", { text: "r", parentId: id })).toBe("OK");

    await send(hostSocket, "chat:setOptions", { paused: true });
    expect(await errorCode(socket, "chat:send", { text: "q" })).toBe("CHAT_PAUSED");
    expect(await errorCode(hostSocket, "chat:send", { text: "q" })).toBe("OK");
    const late: JoinResult = (await student(code)).joined;
    expect(late.snapshot.chatOptions).toEqual({ paused: true, replies: "host", approval: false });
  });

  it("lets participants change nothing that is the host's", async () => {
    const { code } = await roomWithHost();
    const { socket } = await student(code);
    const { id } = await send(socket, "chat:send", { text: "question" });
    for (const [event, payload] of [
      ["chat:setAnswered", { id, answered: true }],
      ["chat:block", { messageId: id }],
      ["chat:unblockAll", {}],
      ["chat:setOptions", { paused: true }],
      ["poll:close", { pollId: "p" }],
      ["poll:reopen", { pollId: "p" }],
      ["poll:delete", { pollId: "p" }],
    ] as const) {
      expect(await errorCode(socket, event, payload), event).toBe("UNAUTHORIZED");
    }
  });

  it("drops the oldest question with its replies when the chat is full", async () => {
    const { code } = await createRoom({ ownerId: host.id });
    const message = (id: string, createdAt: number, parentId: string | null = null): StoredMessage => ({
      id,
      participantId: "p",
      role: "participant",
      text: id,
      parentId,
      createdAt,
    });
    await addMessage(code, message("q0", 0));
    await addMessage(code, message("q0r", 1, "q0"));
    for (let i = 1; i < LIMITS.chatQuestions; i++) await addMessage(code, message(`q${i}`, i + 1));
    expect(await addMessage(code, message("last", 10_000))).toEqual(["q0"]);

    const stored = await getMessages(code, "p", false);
    expect(stored).toHaveLength(LIMITS.chatQuestions);
    expect(texts(stored)).not.toContain("q0r");

    for (let i = 0; i < LIMITS.chatRepliesPerQuestion; i++) await addMessage(code, message(`r${i}`, i, "last"));
    expect(await addMessage(code, message("newest", 99_999, "last"))).toEqual(["r0"]);
    expect(await addMessage(code, message("orphan", 1, "q0"))).toBeNull();
    await closeRoom(code);
  });
});
