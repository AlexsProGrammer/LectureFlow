/**
 * The chat of a room. Nothing is read, changed and written back as a whole:
 * messages are written once, and every state of them has its own set.
 */
import type { ChatMessage, ChatOptions, Role } from "@lectureflow/shared";
import { LIMITS } from "@lectureflow/shared/limits";
import { redis } from "../plugins/redis.js";
import { registerKey } from "./rooms.js";

/** As stored, and never changed. The author stays on the server. */
export interface StoredMessage {
  id: string;
  participantId: string;
  role: Role;
  text: string;
  parentId: string | null;
  createdAt: number;
}

export interface Removal {
  mode: "gone" | "placeholder";
  /** Gone questions take their replies with them; only the question is listed. */
  ids: string[];
}

const key = (code: string, name: string) => `room:${code}:chat:${name}`;
const messagesKey = (code: string) => key(code, "messages");
const orderKey = (code: string) => key(code, "order");
const repliesPrefix = (code: string) => key(code, "replies:");
const answeredKey = (code: string) => key(code, "answered");
const removedKey = (code: string) => key(code, "removed");
const blockedKey = (code: string) => key(code, "blocked");
const optionsKey = (code: string) => key(code, "options");
const pendingKey = (code: string) => key(code, "pending");
const votesPrefix = (code: string) => key(code, "votes:");

/** The keys every script below gets, in this order. */
const chatKeys = (code: string) => [
  messagesKey(code),
  orderKey(code),
  answeredKey(code),
  removedKey(code),
  votesPrefix(code),
];

const DROP = `
local messages, order, answered, removed = KEYS[1], KEYS[2], KEYS[3], KEYS[4]
local function forget(id)
  redis.call('hdel', messages, id)
  redis.call('srem', answered, id)
  redis.call('srem', removed, id)
  redis.call('del', KEYS[5] .. id)
end
local function dropQuestion(id, prefix)
  for _, reply in ipairs(redis.call('zrange', prefix .. id, 0, -1)) do forget(reply) end
  redis.call('del', prefix .. id)
  redis.call('zrem', order, id)
  forget(id)
end`;

// ARGV: id, message, time, parent or '', replies prefix, most questions, most replies.
// Returns the IDs that had to make room, or nothing if the question is gone.
const ADD = `${DROP}
local id, parent, prefix = ARGV[1], ARGV[4], ARGV[5]
if parent ~= '' and not redis.call('zscore', order, parent) then return false end
redis.call('hset', messages, id, ARGV[2])
local list = parent == '' and order or prefix .. parent
redis.call('zadd', list, ARGV[3], id)
local excess = redis.call('zcard', list) - tonumber(parent == '' and ARGV[6] or ARGV[7])
if excess <= 0 then return {} end
local oldest = redis.call('zrange', list, 0, excess - 1)
for _, old in ipairs(oldest) do
  if parent == '' then
    dropQuestion(old, prefix)
  else
    redis.call('zrem', list, old)
    forget(old)
  end
end
return oldest`;

// ARGV: id, parent or '', replies prefix, '1' if the host deletes.
const REMOVE = `${DROP}
local id, parent, prefix = ARGV[1], ARGV[2], ARGV[3]
if redis.call('hexists', messages, id) == 0 then return false end
if parent ~= '' then
  redis.call('zrem', prefix .. parent, id)
  forget(id)
  -- A placeholder without replies holds nothing together any more.
  if redis.call('zcard', prefix .. parent) == 0 and redis.call('sismember', removed, parent) == 1 then
    dropQuestion(parent, prefix)
    return { 'gone', id, parent }
  end
  return { 'gone', id }
end
if ARGV[4] ~= '1' and redis.call('zcard', prefix .. id) > 0 then
  redis.call('sadd', removed, id)
  return { 'placeholder', id }
end
dropQuestion(id, prefix)
return { 'gone', id }`;

// ARGV: id, '1' or '0'. Only questions can be answered.
const SET_ANSWERED = `
if not redis.call('zscore', KEYS[2], ARGV[1]) then return 0 end
redis.call(ARGV[2] == '1' and 'sadd' or 'srem', KEYS[3], ARGV[1])
return 1`;

// ARGV: id, participant, '1' to add or '0' to take back.
// Returns the votes afterwards, or why there is no vote.
const UPVOTE = `
local id = ARGV[1]
if not redis.call('zscore', KEYS[2], id) or redis.call('sismember', KEYS[4], id) == 1 then return 'MESSAGE_NOT_FOUND' end
if cjson.decode(redis.call('hget', KEYS[1], id)).participantId == ARGV[2] then return 'FORBIDDEN' end
redis.call(ARGV[3] == '1' and 'sadd' or 'srem', KEYS[5] .. id, ARGV[2])
return redis.call('scard', KEYS[5] .. id)`;

// ARGV: id, message, most waiting messages.
const ADD_PENDING = `
if redis.call('hlen', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
redis.call('hset', KEYS[1], ARGV[1], ARGV[2])
return 1`;

// Read and removed in one step, so that a message is approved only once.
const TAKE_PENDING = `
local raw = redis.call('hget', KEYS[1], ARGV[1])
if raw then redis.call('hdel', KEYS[1], ARGV[1]) end
return raw`;

const run = (script: string, code: string, ...args: (string | number)[]) =>
  redis.eval(script, 5, ...chatKeys(code), ...args);

export const toChatMessage = (
  { participantId, role, ...message }: StoredMessage,
  viewerId: string,
  state: { answered?: boolean; removed?: boolean; pending?: boolean; upvotes?: number; upvoted?: boolean } = {},
): ChatMessage => ({
  ...message,
  text: state.removed ? "" : message.text,
  isHost: role === "host",
  isMine: participantId === viewerId,
  answered: state.answered ?? false,
  removed: state.removed ?? false,
  pending: state.pending ?? false,
  upvotes: state.upvotes ?? 0,
  upvoted: state.upvoted ?? false,
});

export async function getMessage(code: string, id: string): Promise<StoredMessage | null> {
  const raw = await redis.hget(messagesKey(code), id);
  return raw ? JSON.parse(raw) : null;
}

/** Returns the IDs that were dropped for the new one, or `null` if the question is gone. */
export async function addMessage(code: string, message: StoredMessage): Promise<string[] | null> {
  const dropped = (await run(
    ADD,
    code,
    message.id,
    JSON.stringify(message),
    message.createdAt,
    message.parentId ?? "",
    repliesPrefix(code),
    LIMITS.chatQuestions,
    LIMITS.chatRepliesPerQuestion,
  )) as string[] | null;
  const list = message.parentId ? repliesPrefix(code) + message.parentId : orderKey(code);
  await registerKey(code, messagesKey(code), list);
  return dropped;
}

export async function removeMessage(code: string, message: StoredMessage, byHost: boolean): Promise<Removal | null> {
  const result = (await run(
    REMOVE,
    code,
    message.id,
    message.parentId ?? "",
    repliesPrefix(code),
    byHost ? "1" : "0",
  )) as [Removal["mode"], ...string[]] | null;
  if (!result) return null;
  await registerKey(code, removedKey(code));
  const [mode, ...ids] = result;
  return { mode, ids };
}

export async function setAnswered(code: string, id: string, answered: boolean): Promise<boolean> {
  const found = await run(SET_ANSWERED, code, id, answered ? "1" : "0");
  await registerKey(code, answeredKey(code));
  return found === 1;
}

/** Every question, oldest first, each followed by its replies. */
async function published(code: string, viewerId: string): Promise<ChatMessage[]> {
  const questions = await redis.zrange(orderKey(code), 0, -1);
  if (questions.length === 0) return [];

  const pipeline = redis.pipeline();
  for (const id of questions) {
    pipeline.zrange(repliesPrefix(code) + id, 0, -1);
    pipeline.scard(votesPrefix(code) + id);
    pipeline.sismember(votesPrefix(code) + id, viewerId);
  }
  const results = (await pipeline.exec())!.map(([, result]) => result);
  const replies = questions.map((_, i) => results[i * 3] as string[]);
  const votes = new Map(
    questions.map((id, i) => [id, { upvotes: results[i * 3 + 1] as number, upvoted: results[i * 3 + 2] === 1 }]),
  );
  const ids = questions.flatMap((id, i) => [id, ...replies[i]]);

  const [raw, answered, removed] = await Promise.all([
    redis.hmget(messagesKey(code), ...ids),
    redis.smembers(answeredKey(code)).then((members) => new Set(members)),
    redis.smembers(removedKey(code)).then((members) => new Set(members)),
  ]);
  return raw.flatMap((entry) => {
    // Deleted between the two reads.
    if (!entry) return [];
    const message: StoredMessage = JSON.parse(entry);
    const state = { answered: answered.has(message.id), removed: removed.has(message.id), ...votes.get(message.id) };
    return [toChatMessage(message, viewerId, state)];
  });
}

/** Waiting messages, oldest first. */
export async function getPending(code: string): Promise<StoredMessage[]> {
  const raw = await redis.hvals(pendingKey(code));
  return raw.map((entry) => JSON.parse(entry) as StoredMessage).sort((a, b) => a.createdAt - b.createdAt);
}

/** What this viewer may see: waiting messages reach only their author and the host. */
export async function getMessages(code: string, viewerId: string, isHost: boolean): Promise<ChatMessage[]> {
  const [messages, pending] = await Promise.all([published(code, viewerId), getPending(code)]);
  const waiting = pending
    .filter((message) => isHost || message.participantId === viewerId)
    .map((message) => toChatMessage(message, viewerId, { pending: true }));
  return [...messages, ...waiting];
}

/** `false` if too many messages are waiting already. */
export async function addPending(code: string, message: StoredMessage): Promise<boolean> {
  const added = await redis.eval(
    ADD_PENDING, 1, pendingKey(code), message.id, JSON.stringify(message), LIMITS.chatPending,
  );
  await registerKey(code, pendingKey(code));
  return added === 1;
}

export async function getPendingMessage(code: string, id: string): Promise<StoredMessage | null> {
  const raw = await redis.hget(pendingKey(code), id);
  return raw ? JSON.parse(raw) : null;
}

/** Removes a waiting message and returns it. */
export async function takePending(code: string, id: string): Promise<StoredMessage | null> {
  const raw = (await redis.eval(TAKE_PENDING, 1, pendingKey(code), id)) as string | null;
  return raw ? JSON.parse(raw) : null;
}

export async function upvote(code: string, id: string, participantId: string, on: boolean) {
  const outcome = (await run(UPVOTE, code, id, participantId, on ? "1" : "0")) as
    | number | "MESSAGE_NOT_FOUND" | "FORBIDDEN";
  if (typeof outcome === "number") await registerKey(code, votesPrefix(code) + id);
  return outcome;
}

/** The current votes of these questions. */
export async function upvoteCounts(code: string, ids: string[]): Promise<Record<string, number>> {
  const entries = await Promise.all(ids.map(async (id) => [id, await redis.scard(votesPrefix(code) + id)] as const));
  return Object.fromEntries(entries);
}

export async function block(code: string, participantId: string): Promise<void> {
  await redis.sadd(blockedKey(code), participantId);
  await registerKey(code, blockedKey(code));
}

export const unblockAll = (code: string) => redis.del(blockedKey(code));

export const isBlocked = async (code: string, participantId: string) =>
  (await redis.sismember(blockedKey(code), participantId)) === 1;

export async function getOptions(code: string): Promise<ChatOptions> {
  const raw = await redis.hgetall(optionsKey(code));
  return {
    paused: raw.paused === "1",
    replies: raw.replies === "host" ? "host" : "everyone",
    approval: raw.approval === "1",
  };
}

export async function setOptions(
  code: string,
  { paused, replies, approval }: Partial<ChatOptions>,
): Promise<ChatOptions> {
  const fields: Record<string, string> = {};
  if (paused !== undefined) fields.paused = paused ? "1" : "0";
  if (replies !== undefined) fields.replies = replies;
  if (approval !== undefined) fields.approval = approval ? "1" : "0";
  await redis.hset(optionsKey(code), fields);
  await registerKey(code, optionsKey(code));
  return getOptions(code);
}
