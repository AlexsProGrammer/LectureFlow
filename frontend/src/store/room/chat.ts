import type { ClientEvents } from '@lectureflow/shared/events'
import type { ChatMessage, ChatOptions } from '../../features/room/types'
import { emit, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'
import { useToastStore } from '../useToastStore'

export interface ChatSlice {
  messages: ChatMessage[]
  chatOptions: ChatOptions
  sendMessage: (text: string, parentId?: string) => Promise<boolean>
  deleteMessage: (id: string) => Promise<boolean>
  setAnswered: (id: string, answered: boolean) => Promise<boolean>
  blockAuthor: (messageId: string) => Promise<boolean>
  unblockAll: () => Promise<boolean>
  setChatOptions: (change: ClientEvents['chat:setOptions'][0]) => Promise<boolean>
  upvote: (id: string, on: boolean) => Promise<boolean>
  reviewMessage: (id: string, approve: boolean) => Promise<boolean>
  approveAll: () => Promise<boolean>
}

export const defaultChatOptions: ChatOptions = { paused: false, replies: 'everyone', approval: false }

export const createChatSlice: Slice<ChatSlice> = () => ({
  messages: [],
  chatOptions: defaultChatOptions,
  sendMessage: (text, parentId) => emit('chat:send', { text, parentId }),
  deleteMessage: (id) => emit('chat:delete', { id }),
  setAnswered: (id, answered) => emit('chat:setAnswered', { id, answered }),
  blockAuthor: (messageId) => emit('chat:block', { messageId }),
  unblockAll: () => emit('chat:unblockAll', {}),
  setChatOptions: (change) => emit('chat:setOptions', change),
  upvote: (id, on) => emit('chat:upvote', { id, on }),
  reviewMessage: (id, approve) => emit('chat:review', { id, approve }),
  approveAll: () => emit('chat:approveAll', {}),
})

/** Applied by ID, so an event that the snapshot already contains does no harm. */
export function listenToChat(socket: RoomSocket, set: SetRoom) {
  socket.on('chat:added', ({ message }) => {
    set(({ messages }) => {
      const known = messages.find((m) => m.id === message.id)
      // An approved message replaces its waiting version, at the end where it now belongs.
      if (known && !(known.pending && !message.pending)) return {}
      return { messages: [...messages.filter((m) => m.id !== message.id), message] }
    })
  })
  const patch = (id: string, change: Partial<ChatMessage>) =>
    set(({ messages }) => ({ messages: messages.map((m) => (m.id === id ? { ...m, ...change } : m)) }))
  socket.on('chat:upvoted', ({ id, on }) => patch(id, { upvoted: on }))
  socket.on('chat:upvotes', ({ counts }) => {
    set(({ messages }) => ({ messages: messages.map((m) => (m.id in counts ? { ...m, upvotes: counts[m.id] } : m)) }))
  })
  socket.on('chat:rejected', () => useToastStore.getState().showNotice('room.chatwall.rejected'))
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
