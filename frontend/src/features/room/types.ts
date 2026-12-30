import type { QuizQuestion, QuizSolution } from '@lectureflow/shared/events'

export type { ChatMessage, ChatOptions, Poll, QuizQuestion, RoomInfo, ShowResults } from '@lectureflow/shared/events'

export interface QuizState {
  quizId: string
  title: string
  currentQuestion: QuizQuestion | null
  currentQuestionIndex: number
  totalQuestions: number
  myAnswer: string | null
  /** Known once the host has revealed it. */
  solution: QuizSolution | null
  quizEnded: boolean
  mcResults: Record<string, number> | null
  openTextAnswers: string[]
}
