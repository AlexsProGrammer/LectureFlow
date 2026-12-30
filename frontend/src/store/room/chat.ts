import type { ChatMessage, ChatOptions } from '../../features/room/types'
import { emit, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'

export interface ChatSlice {
  messages: ChatMessage[]
  chatOptions: ChatOptions
  sendMessage: (text: string, parentId?: string) => Promise<boolean>
  deleteMessage: (id: string) => Promise<boolean>
  setAnswered: (id: string, answered: boolean) => Promise<boolean>
  blockAuthor: (messageId: string) => Promise<boolean>
  unblockAll: () => Promise<boolean>
  setChatOptions: (change: Partial<ChatOptions>) => Promise<boolean>
}

export const defaultChatOptions: ChatOptions = { paused: false, replies: 'everyone' }

export const createChatSlice: Slice<ChatSlice> = () => ({
  messages: [],
  chatOptions: defaultChatOptions,
  sendMessage: (text, parentId) => emit('chat:send', { text, parentId }),
  deleteMessage: (id) => emit('chat:delete', { id }),
  setAnswered: (id, answered) => emit('chat:setAnswered', { id, answered }),
  blockAuthor: (messageId) => emit('chat:block', { messageId }),
  unblockAll: () => emit('chat:unblockAll', {}),
  setChatOptions: (change) => emit('chat:setOptions', change),
})

/** Applied by ID, so an event that the snapshot already contains does no harm. */
export function listenToChat(socket: RoomSocket, set: SetRoom) {
  socket.on('chat:added', ({ message }) => {
    set(({ messages }) => (messages.some((m) => m.id === message.id) ? {} : { messages: [...messages, message] }))
  })
  socket.on('chat:removed', ({ id, mode }) => {
    set(({ messages }) => ({
      messages:
        mode === 'gone'
          ? messages.filter((m) => m.id !== id && m.parentId !== id)
          : messages.map((m) => (m.id === id ? { ...m, text: '', removed: true } : m)),
    }))
  })
  socket.on('chat:answered', ({ id, answered }) => {
    set(({ messages }) => ({ messages: messages.map((m) => (m.id === id ? { ...m, answered } : m)) }))
  })
  socket.on('chat:options', (chatOptions) => set({ chatOptions }))
}
