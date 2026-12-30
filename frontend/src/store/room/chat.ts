import type { ChatMessage } from '../../features/room/types'
import { emit, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'

export interface ChatSlice {
  messages: ChatMessage[]
  sendMessage: (content: string) => Promise<boolean>
  deleteMessage: (messageId: string) => Promise<boolean>
  markAnswered: (messageId: string) => Promise<boolean>
}

export const createChatSlice: Slice<ChatSlice> = () => ({
  messages: [],
  sendMessage: (content) => emit('chat:send', { content }),
  deleteMessage: (messageId) => emit('chat:delete', { messageId }),
  markAnswered: (messageId) => emit('chat:answer', { messageId }),
})

/** Applied by ID, so an event that the snapshot already contains does no harm. */
export function listenToChat(socket: RoomSocket, set: SetRoom) {
  socket.on('chat:message', (message) => {
    set(({ messages }) => ({
      messages: messages.some((m) => m.id === message.id)
        ? messages.map((m) => (m.id === message.id ? message : m))
        : [...messages, message],
    }))
  })
  socket.on('chat:deleted', ({ messageId }) => {
    set(({ messages }) => ({ messages: messages.filter((m) => m.id !== messageId) }))
  })
  socket.on('chat:answered', ({ messageId }) => {
    set(({ messages }) => ({
      messages: messages.map((m) => (m.id === messageId ? { ...m, isAnswered: true } : m)),
    }))
  })
}
