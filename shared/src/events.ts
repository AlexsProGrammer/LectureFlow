/** Types of everything that travels over the socket. Types only, no runtime code. */
import type { z } from 'zod'
import type { ErrorCode } from './errors.js'
import type * as schemas from './schemas.js'

export type Role = 'host' | 'participant'

export type Ack<T = Record<string, never>> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; retryAfter?: number } }

export interface RoomInfo {
  code: string
  name: string
  /** Milliseconds since 1970. */
  expiresAt: number
}

export interface ChatMessage {
  id: string
  content: string
  isAnswered: boolean
  timestamp: number
  /** Written by the receiver. Authors are never named. */
  own: boolean
}

export interface Poll {
  id: string
  question: string
  options: string[]
  /** Votes per option ID, `<pollId>-<index>`. */
  results: Record<string, number>
}

export interface QuizQuestion {
  id: string
  type: 'multiple_choice' | 'open_text'
  content: string
  options: string[] | null
  media: { id: string; file_path: string; type: string } | null
}

export interface QuizSnapshot {
  quizId: string
  title: string
  question: QuizQuestion
  currentQuestionIndex: number
  totalQuestions: number
  finished: boolean
  /** Present once the host has revealed the solution. */
  solution: { correctAnswer: string | null } | null
  /** The receiver's own answer to the current question. */
  myAnswer: string | null
  /** Hosts always see these, participants only after the solution was revealed. */
  mcResults: Record<string, number> | null
  openTextAnswers: string[]
}

export interface Snapshot {
  room: RoomInfo & { participants?: number }
  chat: ChatMessage[]
  polls: Poll[]
  quiz: QuizSnapshot | null
}

export interface JoinResult {
  role: Role
  /** For participants only. Keep it to stay the same person after a reload. */
  participantToken?: string
  snapshot: Snapshot
}

export type QuizStarted = Pick<QuizSnapshot, 'quizId' | 'title' | 'question' | 'totalQuestions' | 'currentQuestionIndex'>

export type QuizQuestionChanged =
  | { finished: true; totalQuestions: number }
  | { finished?: false; question: QuizQuestion; currentQuestionIndex: number; totalQuestions: number }

export type QuizAnswers =
  | { questionId: string; type: 'multiple_choice'; results: Record<string, number> }
  | { questionId: string; type: 'open_text'; answers: string[] }

export type QuizRevealed = { questionId: string; correctAnswer: string | null } & (
  | { type: 'multiple_choice'; results: Record<string, number> }
  | { type: 'open_text'; results: string[] }
)

/** Payload and answer of each event a client may send. */
export interface ClientEvents {
  'room:join': [z.input<typeof schemas.RoomJoinSchema>, JoinResult]
  'room:leave': [Record<string, never>, Record<string, never>]
  'chat:send': [z.input<typeof schemas.ChatSendSchema>, { id: string }]
  'chat:delete': [z.input<typeof schemas.ChatMessageIdSchema>, Record<string, never>]
  'chat:answer': [z.input<typeof schemas.ChatMessageIdSchema>, Record<string, never>]
  'poll:create': [z.input<typeof schemas.PollCreateSchema>, { id: string }]
  'poll:vote': [z.input<typeof schemas.PollVoteSchema>, Record<string, never>]
  'quiz:start': [z.input<typeof schemas.QuizStartSchema>, Record<string, never>]
  'quiz:answer': [z.input<typeof schemas.QuizAnswerSchema>, Record<string, never>]
  'quiz:next': [Record<string, never>, Record<string, never>]
  'quiz:reveal': [Record<string, never>, Record<string, never>]
  'quiz:end': [Record<string, never>, Record<string, never>]
}

export type ClientEvent = keyof ClientEvents

export type ClientToServerEvents = {
  [E in ClientEvent]: (payload: ClientEvents[E][0], ack: (answer: Ack<ClientEvents[E][1]>) => void) => void
}

export interface ServerToClientEvents {
  'room:closed': (payload: { reason: 'closed' | 'expired' }) => void
  'room:updated': (payload: { name: string; expiresAt: number }) => void
  /** Host only. */
  'room:participants': (payload: { count: number }) => void
  'chat:message': (message: ChatMessage) => void
  'chat:deleted': (payload: { messageId: string }) => void
  'chat:answered': (payload: { messageId: string }) => void
  'poll:created': (poll: Poll) => void
  'poll:updated': (payload: { pollId: string; results: Record<string, number> }) => void
  'quiz:started': (payload: QuizStarted) => void
  'quiz:question': (payload: QuizQuestionChanged) => void
  /** Host only. */
  'quiz:answers': (payload: QuizAnswers) => void
  'quiz:revealed': (payload: QuizRevealed) => void
  'quiz:ended': (payload: { quizId: string }) => void
}
