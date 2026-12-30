import type { QuizQuestion as PublicQuestion, QuizSnapshot } from '@lectureflow/shared/events'
import type { QuizState } from '../../features/room/types'
import { emit, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'

export interface QuizSlice {
  quiz: QuizState | null
  startQuiz: (quizId: string) => Promise<boolean>
  submitAnswer: (questionId: string, answer: string) => Promise<boolean>
  nextQuestion: () => Promise<boolean>
  revealSolution: () => Promise<boolean>
  endQuiz: () => Promise<boolean>
}

const votes = (results: Record<string, number>) => Object.values(results).reduce((sum, v) => sum + v, 0)

export const createQuizSlice: Slice<QuizSlice> = (set, get) => ({
  quiz: null,
  startQuiz: (quizId) => emit('quiz:start', { quizId }),
  submitAnswer: async (questionId, answer) => {
    const mark = (myAnswer: string | null) =>
      set(({ quiz }) => (quiz?.currentQuestion?.id === questionId ? { quiz: { ...quiz, myAnswer } } : {}))
    // Marked at once so that a second click cannot send again.
    const before = get().quiz?.myAnswer ?? null
    mark(answer)
    const sent = await emit('quiz:answer', { questionId, answer })
    if (!sent) mark(before)
    return sent
  },
  nextQuestion: () => emit('quiz:next', {}),
  revealSolution: () => emit('quiz:reveal', {}),
  endQuiz: () => emit('quiz:end', {}),
})

const unanswered = (question: PublicQuestion) => ({
  currentQuestion: { ...question, correctAnswer: null },
  myAnswer: null,
  solutionRevealed: false,
  quizEnded: false,
  mcResults: null,
  openTextAnswers: [],
})

export function quizFromSnapshot(snapshot: QuizSnapshot | null): QuizState | null {
  if (!snapshot) return null
  const { question, solution, finished, ...rest } = snapshot
  return {
    ...rest,
    currentQuestion: finished ? null : { ...question, correctAnswer: solution?.correctAnswer ?? null },
    solutionRevealed: solution !== null,
    quizEnded: finished,
  }
}

export function listenToQuiz(socket: RoomSocket, set: SetRoom) {
  socket.on('quiz:started', ({ question, ...started }) => {
    set(({ quiz }) => {
      // Already part of the snapshot: keep the answer.
      if (quiz?.quizId === started.quizId && quiz.currentQuestion?.id === question.id && !quiz.solutionRevealed) {
        return {}
      }
      return { quiz: { ...started, ...unanswered(question) } }
    })
  })
  socket.on('quiz:question', (change) => {
    set(({ quiz }) => {
      if (!quiz) return {}
      if (change.finished) return { quiz: { ...quiz, currentQuestion: null, quizEnded: true } }
      const { question, currentQuestionIndex, totalQuestions } = change
      if (quiz.currentQuestion?.id === question.id) return {}
      return { quiz: { ...quiz, ...unanswered(question), currentQuestionIndex, totalQuestions } }
    })
  })
  socket.on('quiz:answers', (update) => {
    set(({ quiz }) => {
      if (quiz?.currentQuestion?.id !== update.questionId) return {}
      // Answers are only added, so fewer of them means an older event.
      if (update.type === 'multiple_choice') {
        return votes(update.results) >= votes(quiz.mcResults ?? {}) ? { quiz: { ...quiz, mcResults: update.results } } : {}
      }
      return update.answers.length >= quiz.openTextAnswers.length
        ? { quiz: { ...quiz, openTextAnswers: update.answers } }
        : {}
    })
  })
  socket.on('quiz:revealed', (revealed) => {
    set(({ quiz }) => {
      if (quiz?.currentQuestion?.id !== revealed.questionId) return {}
      return {
        quiz: {
          ...quiz,
          solutionRevealed: true,
          currentQuestion: { ...quiz.currentQuestion, correctAnswer: revealed.correctAnswer },
          mcResults: revealed.type === 'multiple_choice' ? revealed.results : null,
          openTextAnswers: revealed.type === 'open_text' ? revealed.results : [],
        },
      }
    })
  })
  socket.on('quiz:ended', () => set({ quiz: null }))
}
