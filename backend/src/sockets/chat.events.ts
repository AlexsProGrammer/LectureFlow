import { nanoid } from "nanoid";
import {
  ChatApproveAllSchema,
  ChatBlockSchema,
  ChatReviewSchema,
  ChatUpvoteSchema,
  ChatMessageIdSchema,
  ChatSendSchema,
  ChatSetAnsweredSchema,
  ChatSetOptionsSchema,
  ChatUnblockAllSchema,
  type ChatMessage,
  type ChatOptions,
} from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import {
  addMessage,
  addPending,
  block,
  getMessage,
  getMessages,
  getOptions,
  getPending,
  getPendingMessage,
  takePending,
  upvote,
  upvoteCounts,
  isBlocked,
  removeMessage,
  setAnswered,
  setOptions,
  toChatMessage,
  unblockAll,
  type StoredMessage,
} from "../services/chat.js";
import { onRoomClose, type Room } from "../services/rooms.js";
import { throttleRoom } from "../services/throttle.js";
import { handle, stillHost } from "./handler.js";
import type { Viewer } from "./snapshot.js";
import { channels, type AppServer, type AppSocket } from "./types.js";

const VOTES_INTERVAL_MS = 250;
const REVIEW_LIMIT = { max: 60, seconds: 10 };

/** Questions whose votes changed and have not been announced, by room. */
const changedVotes = new Map<string, Set<string>>();
onRoomClose(async (room) => void changedVotes.delete(room.code));

export async function chatSnapshot(room: Room, viewer: Viewer): Promise<{ chat: ChatMessage[]; chatOptions: ChatOptions }> {
  const [chat, chatOptions] = await Promise.all([
    getMessages(room.code, viewer.participantId, viewer.role === "host"),
    getOptions(room.code),
  ]);
  return { chat, chatOptions };
}

const notFound = () => new AppError("MESSAGE_NOT_FOUND", 404);

/** Sends a published message to everyone. */
function announceMessage(io: AppServer, code: string, message: StoredMessage) {
  // The author's tabs learn that it is theirs, nobody learns who wrote it.
  const author = channels.participant(code, message.participantId);
  io.to(channels.all(code)).except(author).emit("chat:added", { message: toChatMessage(message, "") });
  io.to(author).emit("chat:added", { message: toChatMessage(message, message.participantId) });
}

/** Adds a message to the chat. `false` if its question is gone. */
async function publish(io: AppServer, code: string, message: StoredMessage): Promise<boolean> {
  const dropped = await addMessage(code, message);
  if (!dropped) return false;
  for (const id of dropped) io.to(channels.all(code)).emit("chat:removed", { id, mode: "gone" });
  announceMessage(io, code, message);
  return true;
}

/** Those who have a waiting message. */
const waitingAudience = (code: string, message: StoredMessage) => [
  channels.host(code),
  channels.participant(code, message.participantId),
];

/** Approves or rejects a waiting message. */
async function review(io: AppServer, code: string, id: string, approve: boolean): Promise<void> {
  const message = await takePending(code, id);
  if (!message) throw notFound();
  // Sorted by the time it appeared, not by the time it was written.
  if (approve && (await publish(io, code, { ...message, createdAt: Date.now() }))) return;
  io.to(waitingAudience(code, message)).emit("chat:removed", { id, mode: "gone" });
  io.to(channels.participant(code, message.participantId)).emit("chat:rejected", { id });
  // The question it replied to was deleted in the meantime.
  if (approve) throw notFound();
}

async function reviewAll(io: AppServer, code: string, approve: boolean): Promise<void> {
  for (const { id } of await getPending(code)) {
    // Gone already, or its question is: the others still count.
    await review(io, code, id, approve).catch((err: unknown) => {
      if (!(err instanceof AppError)) throw err;
    });
  }
}

/** Bundled, as a popular question gets its votes in a burst. */
function announceVotes(io: AppServer, code: string, id: string) {
  const changed = changedVotes.get(code) ?? new Set<string>();
  changedVotes.set(code, changed.add(id));
  throttleRoom(code, "chat:votes", VOTES_INTERVAL_MS, async () => {
    const ids = [...(changedVotes.get(code) ?? [])];
    changedVotes.delete(code);
    if (ids.length) io.to(channels.all(code)).emit("chat:upvotes", { counts: await upvoteCounts(code, ids) });
  });
}

export function registerChatEvents(socket: AppSocket) {
  handle(
    socket,
    "chat:send",
    { schema: ChatSendSchema, role: "participant", feature: "chat", limit: { max: 5, seconds: 10 } },
    async ({ io, room, participantId }, { text, parentId }) => {
      const isHost = await stillHost(socket, room);
      const options = await getOptions(room.code);
      if (!isHost) {
        if (await isBlocked(room.code, participantId)) throw new AppError("CHAT_BLOCKED", 403);
        if (options.paused) throw new AppError("CHAT_PAUSED", 409);
        if (parentId && options.replies === "host") throw new AppError("CHAT_REPLIES_HOST_ONLY", 403);
      }

      let question: string | null = null;
      if (parentId) {
        const parent = await getMessage(room.code, parentId);
        if (!parent) throw notFound();
        // One level only: a reply to a reply belongs to the same question.
        question = parent.parentId ?? parent.id;
      }
      const message: StoredMessage = {
        id: nanoid(),
        participantId,
        role: isHost ? "host" : "participant",
        text,
        parentId: question,
        createdAt: Date.now(),
      };
      if (options.approval && !isHost) {
        if (!(await addPending(room.code, message))) throw new AppError("CHAT_QUEUE_FULL", 409);
        const waiting = { pending: true };
        const author = channels.participant(room.code, participantId);
        io.to(channels.host(room.code)).emit("chat:added", { message: toChatMessage(message, "", waiting) });
        io.to(author).emit("chat:added", { message: toChatMessage(message, participantId, waiting) });
      } else if (!(await publish(io, room.code, message))) {
        throw notFound();
      }
      return { id: message.id };
    },
  );

  handle(
    socket,
    "chat:delete",
    { schema: ChatMessageIdSchema, role: "participant", feature: "chat", limit: { max: 10, seconds: 10 } },
    async ({ io, room, participantId }, { id }) => {
      const published = await getMessage(room.code, id);
      const message = published ?? (await getPendingMessage(room.code, id));
      if (!message) throw notFound();
      const isHost = await stillHost(socket, room);
      if (!isHost && message.participantId !== participantId) throw new AppError("FORBIDDEN", 403);
      if (!published) {
        if (!(await takePending(room.code, id))) throw notFound();
        io.to(waitingAudience(room.code, message)).emit("chat:removed", { id, mode: "gone" });
        return {};
      }
      const removal = await removeMessage(room.code, message, isHost);
      if (!removal) throw notFound();
      for (const gone of removal.ids) {
        io.to(channels.all(room.code)).emit("chat:removed", { id: gone, mode: removal.mode });
      }
      return {};
    },
  );

  handle(
    socket,
    "chat:setAnswered",
    { schema: ChatSetAnsweredSchema, role: "host", feature: "chat" },
    async ({ io, room }, { id, answered }) => {
      if (!(await setAnswered(room.code, id, answered))) throw notFound();
      io.to(channels.all(room.code)).emit("chat:answered", { id, answered });
      return {};
    },
  );

  handle(socket, "chat:block", { schema: ChatBlockSchema, role: "host", feature: "chat" }, async ({ room }, { messageId }) => {
    // Looked up here: the host never learns who it is.
    const message = (await getMessage(room.code, messageId)) ?? (await getPendingMessage(room.code, messageId));
    if (!message) throw notFound();
    if (message.role === "host") throw new AppError("FORBIDDEN", 403);
    await block(room.code, message.participantId);
    return {};
  });

  handle(socket, "chat:unblockAll", { schema: ChatUnblockAllSchema, role: "host", feature: "chat" }, async ({ room }) => {
    await unblockAll(room.code);
    return {};
  });

  handle(
    socket,
    "chat:setOptions",
    { schema: ChatSetOptionsSchema, role: "host", feature: "chat" },
    async ({ io, room }, { pending, ...change }) => {
      const switchedOff = change.approval === false;
      // The host has to say what happens to what is waiting.
      if (switchedOff && !pending && (await getPending(room.code)).length) {
        throw new AppError("PENDING_QUESTIONS", 409);
      }
      const options = await setOptions(room.code, change);
      io.to(channels.all(room.code)).emit("chat:options", options);
      if (switchedOff && pending) await reviewAll(io, room.code, pending === "publish");
      return {};
    },
  );

  handle(
    socket,
    "chat:review",
    { schema: ChatReviewSchema, role: "host", feature: "chat", limit: REVIEW_LIMIT },
    async ({ io, room }, { id, approve }) => {
      await review(io, room.code, id, approve);
      return {};
    },
  );

  handle(
    socket,
    "chat:approveAll",
    { schema: ChatApproveAllSchema, role: "host", feature: "chat", limit: { max: 10, seconds: 10 } },
    async ({ io, room }) => {
      await reviewAll(io, room.code, true);
      return {};
    },
  );

  handle(
    socket,
    "chat:upvote",
    { schema: ChatUpvoteSchema, role: "participant", feature: "chat", limit: { max: 20, seconds: 10 } },
    async ({ io, room, role, participantId }, { id, on }) => {
      if (role === "host") throw new AppError("FORBIDDEN", 403);
      const outcome = await upvote(room.code, id, participantId, on);
      if (typeof outcome !== "number") throw new AppError(outcome, outcome === "FORBIDDEN" ? 403 : 404);
      io.to(channels.participant(room.code, participantId)).emit("chat:upvoted", { id, on });
      announceVotes(io, room.code, id);
      return {};
    },
  );
}
