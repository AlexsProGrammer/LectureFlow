import { nanoid } from "nanoid";
import { ChatMessageIdSchema, ChatSendSchema, type ChatMessage } from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import { addMessage, getMessages, markAnswered, removeMessage, toChatMessage } from "../services/chat.js";
import type { Room } from "../services/rooms.js";
import { handle } from "./handler.js";
import type { Viewer } from "./snapshot.js";
import { channels, type AppSocket } from "./types.js";

export async function chatSnapshot(room: Room, viewer: Viewer): Promise<ChatMessage[]> {
  return (await getMessages(room.code)).map((message) => toChatMessage(message, viewer.participantId));
}

export function registerChatEvents(socket: AppSocket) {
  handle(
    socket,
    "chat:send",
    { schema: ChatSendSchema, role: "participant", limit: { max: 5, seconds: 10 } },
    async ({ io, room, participantId }, { content }) => {
      const message = { id: nanoid(), authorId: participantId, content, isAnswered: false, timestamp: Date.now() };
      await addMessage(room.code, message);
      // The author's tabs learn that it is theirs, nobody learns who wrote it.
      const author = channels.participant(room.code, participantId);
      io.to(channels.all(room.code)).except(author).emit("chat:message", toChatMessage(message, ""));
      io.to(author).emit("chat:message", toChatMessage(message, participantId));
      return { id: message.id };
    },
  );

  handle(
    socket,
    "chat:delete",
    { schema: ChatMessageIdSchema, role: "participant", limit: { max: 10, seconds: 10 } },
    async ({ io, room, participantId }, { messageId }) => {
      const target = (await getMessages(room.code)).find((m) => m.id === messageId);
      if (!target) throw new AppError("MESSAGE_NOT_FOUND", 404);
      if (target.authorId !== participantId) throw new AppError("FORBIDDEN", 403);
      await removeMessage(room.code, messageId);
      io.to(channels.all(room.code)).emit("chat:deleted", { messageId });
      return {};
    },
  );

  handle(
    socket,
    "chat:answer",
    { schema: ChatMessageIdSchema, role: "host", limit: { max: 30, seconds: 10 } },
    async ({ io, room }, { messageId }) => {
      if (!(await markAnswered(room.code, messageId))) throw new AppError("MESSAGE_NOT_FOUND", 404);
      io.to(channels.all(room.code)).emit("chat:answered", { messageId });
      return {};
    },
  );
}
