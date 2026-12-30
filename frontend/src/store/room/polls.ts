import type { Poll } from '../../features/room/types'
import { emit, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'

export interface PollSlice {
  polls: Poll[]
  votedPolls: string[]
  createPoll: (question: string, options: string[]) => Promise<boolean>
  votePoll: (pollId: string, optionId: string) => Promise<boolean>
}

const VOTED_KEY = 'lectureflow-voted-polls'

function readVoted(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(VOTED_KEY) ?? '[]')
  } catch {
    return []
  }
}

export const votes = (results: Record<string, number>) => Object.values(results).reduce((sum, v) => sum + v, 0)

export const createPollSlice: Slice<PollSlice> = (set, get) => ({
  polls: [],
  votedPolls: readVoted(),
  createPoll: (question, options) => emit('poll:create', { question, options }),
  votePoll: async (pollId, optionId) => {
    const sent = await emit('poll:vote', { pollId, optionId })
    if (sent && !get().votedPolls.includes(pollId)) {
      const votedPolls = [...get().votedPolls, pollId]
      set({ votedPolls })
      sessionStorage.setItem(VOTED_KEY, JSON.stringify(votedPolls))
    }
    return sent
  },
})

export function listenToPolls(socket: RoomSocket, set: SetRoom) {
  socket.on('poll:created', (poll) => {
    set(({ polls }) => (polls.some((p) => p.id === poll.id) ? {} : { polls: [...polls, poll] }))
  })
  socket.on('poll:updated', ({ pollId, results }) => {
    set(({ polls }) => ({
      // Votes are only added, so fewer votes means an older event.
      polls: polls.map((p) => (p.id === pollId && votes(results) >= votes(p.results) ? { ...p, results } : p)),
    }))
  })
}
