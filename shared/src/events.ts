/** Types of everything that travels over the socket. Types only, no runtime code. */
import type { z } from 'zod'
import type { ErrorCode } from './errors.js'
import type { Feature, PRESENT_VIEWS, PulseKind } from './limits.js'
import type { NumericSettings, QuestionType, ScaleSettings } from './questionTypes.js'
import type { Media, QuizOption } from './quiz.js'
import type * as schemas from './schemas.js'

/** A presenter is the projector: it only watches. */
export type Role = 'host' | 'participant' | 'presenter'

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
  /** Questions only. */
  upvotes: number
  upvoted: boolean
  /** Waiting for the host's approval: only the author and the host have it. */
  pending: boolean
}

export interface ChatOptions {
  paused: boolean
  /** Who may reply to questions. */
  replies: 'everyone' | 'host'
  /** New messages of participants are published only once the host approves them. */
  approval: boolean
}

export type RoomFeatures = Record<Feature, boolean>

/** How the room feels, for the host. */
export interface PulseSummary {
  /** Participants connected now. */
  active: number
  /** Presses that still count, `null` with too few participants to stay anonymous. */
  counts: Record<PulseKind, number> | null
  /** Server-configured minimum participants before counts are shown. */
  minParticipants: number
}

/** Milliseconds until each of the receiver's own presses stops counting. */
export type PulseMine = Partial<Record<PulseKind, number>>

export interface PulseState {
  /** The buttons participants see. */
  kinds: PulseKind[]
  mine: PulseMine
  /** For the host only. */
  summary?: PulseSummary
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
  imageAlt: string | null
  scale: ScaleSettings | null
}

export interface QuizSolution {
  /** Empty for open text and survey questions. */
  correctOptionIds: string[]
  numeric: NumericSettings | null
  explanation: string | null
}

export type QuizPhase = 'question' | 'revealed' | 'finished'

export interface OpenAnswer {
  id: string
  text: string
}

/** The quiz of a room as one viewer may see it. */
export interface QuizState {
  /** New for every start, also of the same quiz. */
  runId: string
  /** Grows with every change, so that a late message cannot undo a newer one. */
  version: number
  title: string
  phase: QuizPhase
  /** Each participant sees the options in an own order. */
  shuffle: boolean
  index: number
  total: number
  /** `null` once the quiz is finished. */
  question: QuizQuestion | null
  /** When answers close, by the server's clock. `null` without a time limit. */
  deadline: number | null
  /** Total span of the current countdown in milliseconds, for progress bars. */
  timerDurationMs: number | null
  /** Whether the server automatically reveals answers when the deadline expires. */
  autoReveal: boolean
  serverNow: number
  /** Whether the receiver has answered the current question. */
  hasAnswered: boolean
  /** How many have answered the current question. */
  answered: number
  /** The host always sees these, participants only once revealed. */
  solution: QuizSolution | null
  counts: Record<string, number> | null
  openAnswers: OpenAnswer[] | null
  /** Once finished: the solution of every question that was asked. */
  summary:
    | { questionId: string; type: QuestionType; correctOptionIds: string[]; numeric: NumericSettings | null }[]
    | null
  /** Host only: whether the results of a finished quiz are stored. */
  saved?: boolean
}

export type PresentView = (typeof PRESENT_VIEWS)[number]

/** What the projector shows. Kept with the room. */
export interface PresentState {
  view: PresentView
  /** The newest questions next to the other views. */
  showChat: boolean
  zoom: number
  auto: boolean
  messageId: string | null
  pollId: string | null
  /** Open answers the host released for the projector. */
  answerIds: string[]
  /** Whether the projector shows poll vote counts while voting is still open. */
  showPollResults: boolean
  /** How many projectors are connected. */
  screens: number
}

export interface Snapshot {
  room: RoomInfo & { participants?: number }
  features: RoomFeatures
  pulse: PulseState
  chat: ChatMessage[]
  chatOptions: ChatOptions
  polls: Poll[]
  quiz: QuizState | null
  /** For the host and the projector only. */
  present?: PresentState
}

export interface JoinResult {
  role: Role
  /** For participants only. Keep it to stay the same person after a reload. */
  participantToken?: string
  snapshot: Snapshot
}

/** Payload and answer of each event a client may send. */
export interface ClientEvents {
  'room:join': [z.input<typeof schemas.RoomJoinSchema>, JoinResult]
  'room:leave': [Record<string, never>, Record<string, never>]
  'room:setFeatures': [z.input<typeof schemas.RoomSetFeaturesSchema>, Record<string, never>]
  'pulse:press': [z.input<typeof schemas.PulsePressSchema>, Record<string, never>]
  'pulse:setKinds': [z.input<typeof schemas.PulseSetKindsSchema>, Record<string, never>]
  'pulse:reset': [Record<string, never>, Record<string, never>]
  'chat:upvote': [z.input<typeof schemas.ChatUpvoteSchema>, Record<string, never>]
  'chat:review': [z.input<typeof schemas.ChatReviewSchema>, Record<string, never>]
  'chat:approveAll': [Record<string, never>, Record<string, never>]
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
  'quiz:startAdhoc': [z.input<typeof schemas.QuizStartAdhocSchema>, Record<string, never>]
  'quiz:answer': [z.input<typeof schemas.QuizAnswerSchema>, Record<string, never>]
  'quiz:reveal': [z.input<typeof schemas.QuizStepSchema>, Record<string, never>]
  'quiz:next': [z.input<typeof schemas.QuizStepSchema>, Record<string, never>]
  'quiz:startTimer': [z.input<typeof schemas.QuizStartTimerSchema>, Record<string, never>]
  'quiz:addTime': [z.input<typeof schemas.QuizStepSchema>, Record<string, never>]
  'quiz:stopTimer': [z.input<typeof schemas.QuizStepSchema>, Record<string, never>]
  'quiz:hideAnswer': [z.input<typeof schemas.QuizHideAnswerSchema>, Record<string, never>]
  /** Stores a finished quiz again after it failed. */
  'quiz:save': [Record<string, never>, Record<string, never>]
  'quiz:end': [Record<string, never>, Record<string, never>]
  'present:set': [z.input<typeof schemas.PresentSetSchema>, Record<string, never>]
}

export type ClientEvent = keyof ClientEvents

export type ClientToServerEvents = {
  [E in ClientEvent]: (payload: ClientEvents[E][0], ack: (answer: Ack<ClientEvents[E][1]>) => void) => void
}

export interface ServerToClientEvents {
  'room:closed': (payload: { reason: 'closed' | 'expired' }) => void
  'room:updated': (payload: { name: string; expiresAt: number }) => void
  /** Host and presenter only. */
  'room:participants': (payload: { count: number }) => void
  'room:features': (payload: { features: RoomFeatures; pulseKinds: PulseKind[] }) => void
  /** Host only, at most every three seconds. */
  'pulse:state': (summary: PulseSummary) => void
  /** To every tab of the participant who pressed. */
  'pulse:mine': (payload: { mine: PulseMine }) => void
  /** The host has reset the buttons. */
  'pulse:cleared': (payload: Record<string, never>) => void
  /** Also replaces the waiting version of a message. */
  'chat:added': (payload: { message: ChatMessage }) => void
  'chat:upvotes': (payload: { counts: Record<string, number> }) => void
  /** To every tab of the participant who voted. */
  'chat:upvoted': (payload: { id: string; on: boolean }) => void
  /** To the author only: the host did not approve the message. */
  'chat:rejected': (payload: { id: string }) => void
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
  'quiz:state': (state: QuizState) => void
  'quiz:progress': (payload: { runId: string; index: number; answered: number; participants: number }) => void
  /** Host only. */
  'quiz:results': (payload: { questionId: string; counts: Record<string, number> }) => void
  /** Host only, one new answer. */
  'quiz:openAnswer': (payload: { questionId: string } & OpenAnswer) => void
  'quiz:ended': (payload: Record<string, never>) => void
  /** Host and presenter only. */
  'present:state': (state: PresentState) => void
}
