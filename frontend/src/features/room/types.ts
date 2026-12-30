import type { QuizQuestion as PublicQuestion } from '@lectureflow/shared/events'

export type { ChatMessage, ChatOptions, Poll, RoomInfo, ShowResults } from '@lectureflow/shared/events'

export interface QuizQuestion extends PublicQuestion {
  /** Known once the solution is revealed. */
  correctAnswer: string | null
}

export interface QuizState {
  quizId: string
  title: string
  currentQuestion: QuizQuestion | null
  currentQuestionIndex: number
  totalQuestions: number
  myAnswer: string | null
  solutionRevealed: boolean
  quizEnded: boolean
  mcResults: Record<string, number> | null
  openTextAnswers: string[]
}
