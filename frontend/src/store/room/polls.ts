import type { Poll, ShowResults } from '../../features/room/types'
import { connection, emit, EventError, send, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'
import { useToastStore } from '../useToastStore'

export interface PollSlice {
  polls: Poll[]
  createPoll: (question: string, options: string[], showResults: ShowResults) => Promise<boolean>
  votePoll: (pollId: string, optionId: string) => Promise<boolean>
  closePoll: (pollId: string) => Promise<boolean>
  reopenPoll: (pollId: string) => Promise<boolean>
  deletePoll: (pollId: string) => Promise<boolean>
}

export const createPollSlice: Slice<PollSlice> = (set) => {
  const patch = (pollId: string, change: Partial<Poll>) =>
    set(({ polls }) => ({ polls: polls.map((p) => (p.id === pollId ? { ...p, ...change } : p)) }))

  return {
    polls: [],
    createPoll: (question, options, showResults) => emit('poll:create', { question, options, showResults }),
    votePoll: async (pollId, optionId) => {
      if (!connection.socket || !connection.joined) return emit('poll:vote', { pollId, optionId })
      try {
        await send(connection.socket, 'poll:vote', { pollId, optionId })
      } catch (err) {
        const code = err instanceof EventError ? err.code : 'INTERNAL'
        useToastStore.getState().showError(code)
        // Voted in another tab.
        if (code === 'ALREADY_VOTED') patch(pollId, { hasVoted: true })
        return false
      }
      patch(pollId, { hasVoted: true })
      return true
    },
    closePoll: (pollId) => emit('poll:close', { pollId }),
    reopenPoll: (pollId) => emit('poll:reopen', { pollId }),
    deletePoll: (pollId) => emit('poll:delete', { pollId }),
  }
}

export function listenToPolls(socket: RoomSocket, set: SetRoom) {
  const patch = (
    pollId: string,
    change: (poll: Poll, isHost: boolean, showPollResults: boolean) => Partial<Poll>,
  ) =>
    set(({ polls, isHost, present }) => ({
      polls: polls.map((p) => (p.id === pollId ? { ...p, ...change(p, isHost, !!present?.showPollResults) } : p)),
    }))

  socket.on('poll:created', (poll) => {
    set(({ polls }) => (polls.some((p) => p.id === poll.id) ? {} : { polls: [...polls, poll] }))
  })
  socket.on('poll:closed', ({ pollId }) => patch(pollId, () => ({ closed: true })))
  socket.on('poll:reopened', ({ pollId }) => {
    patch(pollId, (poll, isHost, showPollResults) => {
      // The numbers were visible because it was closed; some lose them again.
      const visible =
        isHost || showPollResults || poll.showResults === 'live' || (poll.showResults === 'afterVote' && poll.hasVoted)
      return visible ? { closed: false } : { closed: false, counts: null, total: null }
    })
  })
  socket.on('poll:deleted', ({ pollId }) => {
    set(({ polls }) => ({ polls: polls.filter((p) => p.id !== pollId) }))
  })
  socket.on('poll:results', ({ pollId, counts, total }) => {
    // Votes are only added, so fewer votes means an older event.
    patch(pollId, (poll) => (total >= (poll.total ?? 0) ? { counts, total } : {}))
  })
}
