/** Types of everything that travels over the socket. Types only, no runtime code. */
import type { z } from 'zod'
import type { ErrorCode } from './errors.js'
import type { Media, QuestionType, QuizOption } from './quiz.js'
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
  /** Empty if the author removed it while others had already replied. */
  text: string
  removed: boolean
  /** The question this is a reply to, `null` for a question. */
  parentId: string | null
  createdAt: number
  /** Written by the host of the room. */
  isHost: boolean
  /** Written by the receiver. Authors are never named. */
  isMine: boolean
  answered: boolean
}

export interface ChatOptions {
  paused: boolean
  /** Who may reply to questions. */
  replies: 'everyone' | 'host'
}

export type ShowResults = 'live' | 'afterVote' | 'afterClose'

export interface Poll {
  id: string
  question: string
  options: { id: string; text: string }[]
  showResults: ShowResults
  createdAt: number
  closed: boolean
  /** Whether the receiver has voted. */
  hasVoted: boolean
  /** Votes per option ID, `null` while the receiver may not see them. */
  counts: Record<string, number> | null
  total: number | null
}

/** What participants may know about a question. */
export interface QuizQuestion {
  id: string
  type: QuestionType
  content: string
  options: QuizOption[]
  media: Pick<Media, 'url' | 'width' | 'height'> | null
}

export interface QuizSolution {
  /** Empty for open text and survey questions. */
  correctOptionIds: string[]
  explanation: string | null
}

export interface QuizSnapshot {
  quizId: string
  title: string
  question: QuizQuestion
  currentQuestionIndex: number
  totalQuestions: number
  finished: boolean
  /** Present once the host has revealed the solution. */
  solution: QuizSolution | null
  /** The receiver's own answer to the current question: an option ID or the text. */
  myAnswer: string | null
  /** Hosts always see these, participants only after the solution was revealed. */
  mcResults: Record<string, number> | null
  openTextAnswers: string[]
}

export interface Snapshot {
  room: RoomInfo & { participants?: number }
  chat: ChatMessage[]
  chatOptions: ChatOptions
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
  | { questionId: string; type: 'choice'; results: Record<string, number> }
  | { questionId: string; type: 'open_text'; answers: string[] }

export type QuizRevealed = { questionId: string } & QuizSolution & (
  | { type: 'choice'; results: Record<string, number> }
  | { type: 'open_text'; results: string[] }
)

/** Payload and answer of each event a client may send. */
export interface ClientEvents {
  'room:join': [z.input<typeof schemas.RoomJoinSchema>, JoinResult]
  'room:leave': [Record<string, never>, Record<string, never>]
  'chat:send': [z.input<typeof schemas.ChatSendSchema>, { id: string }]
  'chat:delete': [z.input<typeof schemas.ChatMessageIdSchema>, Record<string, never>]
  'chat:setAnswered': [z.input<typeof schemas.ChatSetAnsweredSchema>, Record<string, never>]
  'chat:block': [z.input<typeof schemas.ChatBlockSchema>, Record<string, never>]
  'chat:unblockAll': [Record<string, never>, Record<string, never>]
  'chat:setOptions': [z.input<typeof schemas.ChatSetOptionsSchema>, Record<string, never>]
  'poll:create': [z.input<typeof schemas.PollCreateSchema>, { id: string }]
  'poll:vote': [z.input<typeof schemas.PollVoteSchema>, Record<string, never>]
  'poll:close': [z.input<typeof schemas.PollIdSchema>, Record<string, never>]
  'poll:reopen': [z.input<typeof schemas.PollIdSchema>, Record<string, never>]
  'poll:delete': [z.input<typeof schemas.PollIdSchema>, Record<string, never>]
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
  'chat:added': (payload: { message: ChatMessage }) => void
  /** `gone` also takes the replies of a question with it. */
  'chat:removed': (payload: { id: string; mode: 'gone' | 'placeholder' }) => void
  'chat:answered': (payload: { id: string; answered: boolean }) => void
  'chat:options': (payload: ChatOptions) => void
  'poll:created': (poll: Poll) => void
  'poll:closed': (payload: { pollId: string }) => void
  'poll:reopened': (payload: { pollId: string }) => void
  'poll:deleted': (payload: { pollId: string }) => void
  /** Only sent to those who may see the numbers. */
  'poll:results': (payload: { pollId: string; counts: Record<string, number>; total: number }) => void
  'quiz:started': (payload: QuizStarted) => void
  'quiz:question': (payload: QuizQuestionChanged) => void
  /** Host only. */
  'quiz:answers': (payload: QuizAnswers) => void
  'quiz:revealed': (payload: QuizRevealed) => void
  'quiz:ended': (payload: { quizId: string }) => void
}
