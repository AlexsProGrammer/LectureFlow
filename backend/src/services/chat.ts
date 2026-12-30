import type { ChatMessage } from "@lectureflow/shared";
import { redis } from "../plugins/redis.js";
import { registerKey } from "./rooms.js";

/** As stored. The author stays on the server. */
export interface StoredMessage {
  id: string;
  authorId: string;
  content: string;
  isAnswered: boolean;
  timestamp: number;
}

const HISTORY = 200;
const chatKey = (code: string) => `chat:${code}`;

export const toChatMessage = ({ authorId, ...message }: StoredMessage, viewerId: string): ChatMessage => ({
  ...message,
  own: authorId === viewerId,
});

export async function addMessage(code: string, message: StoredMessage): Promise<void> {
  await redis.multi().rpush(chatKey(code), JSON.stringify(message)).ltrim(chatKey(code), -HISTORY, -1).exec();
  await registerKey(code, chatKey(code));
}

export async function getMessages(code: string): Promise<StoredMessage[]> {
  return (await redis.lrange(chatKey(code), 0, -1)).map((entry) => JSON.parse(entry));
}

async function replaceMessages(code: string, messages: StoredMessage[]) {
  const transaction = redis.multi().del(chatKey(code));
  if (messages.length > 0) transaction.rpush(chatKey(code), ...messages.map((m) => JSON.stringify(m)));
  await transaction.exec();
  await registerKey(code, chatKey(code));
}

export async function removeMessage(code: string, messageId: string): Promise<void> {
  const messages = await getMessages(code);
  await replaceMessages(code, messages.filter((m) => m.id !== messageId));
}

export async function markAnswered(code: string, messageId: string): Promise<boolean> {
  const messages = await getMessages(code);
  const target = messages.find((m) => m.id === messageId);
  if (!target) return false;
  target.isAnswered = true;
  await replaceMessages(code, messages);
  return true;
}
