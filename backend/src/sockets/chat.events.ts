import { nanoid } from "nanoid";
import {
  ChatBlockSchema,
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
  block,
  getMessage,
  getMessages,
  getOptions,
  isBlocked,
  removeMessage,
  setAnswered,
  setOptions,
  toChatMessage,
  unblockAll,
  type StoredMessage,
} from "../services/chat.js";
import type { Room } from "../services/rooms.js";
import { handle, stillHost } from "./handler.js";
import type { Viewer } from "./snapshot.js";
import { channels, type AppSocket } from "./types.js";

export async function chatSnapshot(room: Room, viewer: Viewer): Promise<{ chat: ChatMessage[]; chatOptions: ChatOptions }> {
  const [chat, chatOptions] = await Promise.all([getMessages(room.code, viewer.participantId), getOptions(room.code)]);
  return { chat, chatOptions };
}

const notFound = () => new AppError("MESSAGE_NOT_FOUND", 404);

export function registerChatEvents(socket: AppSocket) {
  handle(
    socket,
    "chat:send",
    { schema: ChatSendSchema, role: "participant", limit: { max: 5, seconds: 10 } },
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
      const dropped = await addMessage(room.code, message);
      if (!dropped) throw notFound();

      for (const id of dropped) io.to(channels.all(room.code)).emit("chat:removed", { id, mode: "gone" });
      // The author's tabs learn that it is theirs, nobody learns who wrote it.
      const author = channels.participant(room.code, participantId);
      io.to(channels.all(room.code)).except(author).emit("chat:added", { message: toChatMessage(message, "") });
      io.to(author).emit("chat:added", { message: toChatMessage(message, participantId) });
      return { id: message.id };
    },
  );

  handle(
    socket,
    "chat:delete",
    { schema: ChatMessageIdSchema, role: "participant", limit: { max: 10, seconds: 10 } },
    async ({ io, room, participantId }, { id }) => {
      const message = await getMessage(room.code, id);
      if (!message) throw notFound();
      const isHost = await stillHost(socket, room);
      if (!isHost && message.participantId !== participantId) throw new AppError("FORBIDDEN", 403);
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
    { schema: ChatSetAnsweredSchema, role: "host" },
    async ({ io, room }, { id, answered }) => {
      if (!(await setAnswered(room.code, id, answered))) throw notFound();
      io.to(channels.all(room.code)).emit("chat:answered", { id, answered });
      return {};
    },
  );

  handle(socket, "chat:block", { schema: ChatBlockSchema, role: "host" }, async ({ room }, { messageId }) => {
    // Looked up here: the host never learns who it is.
    const message = await getMessage(room.code, messageId);
    if (!message) throw notFound();
    if (message.role === "host") throw new AppError("FORBIDDEN", 403);
    await block(room.code, message.participantId);
    return {};
  });

  handle(socket, "chat:unblockAll", { schema: ChatUnblockAllSchema, role: "host" }, async ({ room }) => {
    await unblockAll(room.code);
    return {};
  });

  handle(socket, "chat:setOptions", { schema: ChatSetOptionsSchema, role: "host" }, async ({ io, room }, change) => {
    const options = await setOptions(room.code, change);
    io.to(channels.all(room.code)).emit("chat:options", options);
    return {};
  });
}
