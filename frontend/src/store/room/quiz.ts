import type { ClientEvents, QuizState } from '@lectureflow/shared/events'
import { useToastStore } from '../useToastStore'
import { connection, emit, EventError, send, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'

export interface Answer {
  optionIds?: string[]
  text?: string
  number?: number
  words?: string[]
}

/** The participant's own answers of one run, by question ID. The server does not keep who chose what. */
export type MyAnswers = Record<string, Answer>

export interface QuizView extends QuizState {
  /** Server time minus the clock of this device. */
  clockOffset: number
  myAnswers: MyAnswers
}

export interface QuizSlice {
  quiz: QuizView | null
  startQuiz: (quizId: string, options?: { questionId?: string; shuffle?: boolean }) => Promise<boolean>
  startAdhoc: (payload: ClientEvents['quiz:startAdhoc'][0]) => Promise<boolean>
  submitAnswer: (questionId: string, answer: Answer) => Promise<boolean>
  revealSolution: () => Promise<boolean>
  nextQuestion: () => Promise<boolean>
  startTimer: (seconds: number, autoReveal?: boolean) => Promise<boolean>
  addTime: () => Promise<boolean>
  stopTimer: () => Promise<boolean>
  hideAnswer: (answerId: string) => Promise<boolean>
  saveResults: () => Promise<boolean>
  endQuiz: () => Promise<boolean>
}

const prefix = (code: string) => `lf-quiz:${code}:`

function loadAnswers(code: string, runId: string): MyAnswers {
  try {
    return JSON.parse(localStorage.getItem(prefix(code) + runId) ?? '{}')
  } catch {
    return {} // storage is blocked: no verdict after a reload
  }
}

function storeAnswers(code: string, runId: string, answers: MyAnswers) {
  try {
    // Earlier runs of this room are not needed any more.
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix(code))) localStorage.removeItem(key)
    }
    localStorage.setItem(prefix(code) + runId, JSON.stringify(answers))
  } catch {
    // Kept in memory only.
  }
}

/** The new state of the quiz, keeping what only this device knows. */
export function quizFrom(code: string, state: QuizState | null, previous: QuizView | null): QuizView | null {
  if (!state) return null
  const same = previous?.runId === state.runId
  if (same && state.version < previous.version) return previous
  const sameQuestion = same && previous.question?.id === state.question?.id
  return {
    ...state,
    // Neither can be taken back, so a message that overtook another does not.
    hasAnswered: state.hasAnswered || (sameQuestion && previous.hasAnswered),
    answered: sameQuestion ? Math.max(state.answered, previous.answered) : state.answered,
    clockOffset: state.serverNow - Date.now(),
    myAnswers: { ...(same ? previous.myAnswers : {}), ...loadAnswers(code, state.runId) },
  }
}

export const createQuizSlice: Slice<QuizSlice> = (set, get) => {
  /** A step of the host, for the question they are looking at. */
  const step = (event: 'quiz:reveal' | 'quiz:next' | 'quiz:addTime' | 'quiz:stopTimer') =>
    emit(event, { expectedIndex: get().quiz?.index ?? 0 })

  const patch = (questionId: string, change: (quiz: QuizView) => Partial<QuizView>) =>
    set(({ quiz }) => (quiz?.question?.id === questionId ? { quiz: { ...quiz, ...change(quiz) } } : {}))

  return {
    quiz: null,
    startQuiz: (quizId, options) => emit('quiz:start', { quizId, ...options }),
    startAdhoc: (payload) => emit('quiz:startAdhoc', payload),
    submitAnswer: async (questionId, answer) => {
      const code = get().room?.code
      const payload = { questionId, ...answer } as ClientEvents['quiz:answer'][0]
      if (!code || !connection.socket || !connection.joined) return emit('quiz:answer', payload)
      try {
        await send(connection.socket, 'quiz:answer', payload)
      } catch (err) {
        const reason = err instanceof EventError ? err.code : 'INTERNAL'
        useToastStore.getState().showError(reason)
        // Answered in another tab, which has stored what was chosen there.
        if (reason === 'ALREADY_ANSWERED') {
          patch(questionId, (quiz) => ({
            hasAnswered: true,
            myAnswers: { ...quiz.myAnswers, ...loadAnswers(code, quiz.runId) },
          }))
        }
        return false
      }
      patch(questionId, (quiz) => {
        const myAnswers = { ...quiz.myAnswers, [questionId]: answer }
        storeAnswers(code, quiz.runId, myAnswers)
        return { hasAnswered: true, myAnswers }
      })
      return true
    },
    revealSolution: () => step('quiz:reveal'),
    nextQuestion: () => step('quiz:next'),
    startTimer: (seconds, autoReveal = true) =>
      emit('quiz:startTimer', { expectedIndex: get().quiz?.index ?? 0, seconds, autoReveal }),
    addTime: () => step('quiz:addTime'),
    stopTimer: () => step('quiz:stopTimer'),
    hideAnswer: (answerId) => emit('quiz:hideAnswer', { answerId }),
    saveResults: () => emit('quiz:save', {}),
    endQuiz: () => emit('quiz:end', {}),
  }
}

export function listenToQuiz(socket: RoomSocket, set: SetRoom) {
  socket.on('quiz:state', (state) => {
    set(({ quiz, room }) => ({ quiz: quizFrom(room?.code ?? '', state, quiz) }))
  })
  socket.on('quiz:progress', ({ runId, index, answered }) => {
    set(({ quiz }) =>
      quiz?.runId === runId && quiz.index === index ? { quiz: { ...quiz, answered: Math.max(answered, quiz.answered) } } : {},
    )
  })
  socket.on('quiz:results', ({ questionId, counts }) => {
    const votes = (c: Record<string, number>) => Object.values(c).reduce((sum, n) => sum + n, 0)
    set(({ quiz }) => {
      // Votes are only added, so fewer of them means an older event.
      if (quiz?.question?.id !== questionId || votes(counts) < votes(quiz.counts ?? {})) return {}
      return { quiz: { ...quiz, counts } }
    })
  })
  socket.on('quiz:openAnswer', ({ questionId, id, text }) => {
    set(({ quiz }) => {
      if (quiz?.question?.id !== questionId || quiz.openAnswers?.some((a) => a.id === id)) return {}
      return { quiz: { ...quiz, openAnswers: [...(quiz.openAnswers ?? []), { id, text }] } }
    })
  })
  socket.on('quiz:ended', () => set({ quiz: null }))
}
