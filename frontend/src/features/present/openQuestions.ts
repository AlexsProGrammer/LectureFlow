import type { ChatMessage } from '@lectureflow/shared/events'

/** Questions still waiting for an answer, newest first. */
export const openQuestions = (messages: ChatMessage[]) =>
  messages.filter((m) => !m.parentId && !m.answered && !m.removed && !m.isHost && !m.pending).reverse()
