/** What a client may send. The server rejects everything else. */
import { z } from 'zod'
import { LIMITS, PRESENT_VIEWS, PRESENT_ZOOM_MAX } from './limits.js'

const text = (max: number) => z.string().trim().min(1).max(max)
const id = z.string().min(1).max(64)
const nothing = z.strictObject({})

export const RoomJoinSchema = z.object({
  code: z.string().trim().toLowerCase().min(1).max(16),
  participantToken: z.string().max(512).optional(),
  /** Proves that a guest created this room. */
  hostKey: z.string().max(64).optional(),
  /** For the projector: only watches, and needs the rights of the host. */
  as: z.literal('presenter').optional(),
})
export const RoomLeaveSchema = nothing

export const ChatSendSchema = z.object({ text: text(LIMITS.chatMessage), parentId: id.optional() })
export const ChatMessageIdSchema = z.object({ id })
export const ChatSetAnsweredSchema = z.object({ id, answered: z.boolean() })
export const ChatBlockSchema = z.object({ messageId: id })
export const ChatUnblockAllSchema = nothing
export const ChatSetOptionsSchema = z
  .strictObject({ paused: z.boolean().optional(), replies: z.enum(['everyone', 'host']).optional() })
  .refine((options) => options.paused !== undefined || options.replies !== undefined)

export const PollCreateSchema = z.object({
  question: text(LIMITS.pollQuestion),
  options: z
    .array(text(LIMITS.pollOption))
    .min(2)
    .max(LIMITS.pollOptionsMax)
    .refine((options) => new Set(options.map((o) => o.toLowerCase())).size === options.length),
  showResults: z.enum(['live', 'afterVote', 'afterClose']).default('afterVote'),
})
export const PollVoteSchema = z.object({ pollId: id, optionId: id })
export const PollIdSchema = z.object({ pollId: id })

export const QuizStartSchema = z.object({ quizId: id })
/** Chosen options, or the text of an open answer. */
export const QuizAnswerSchema = z.union([
  z.strictObject({ questionId: id, optionIds: z.array(id).min(1).max(LIMITS.quizOptionsMax) }),
  z.strictObject({ questionId: id, text: text(LIMITS.openAnswer) }),
])
/** Names the question the host saw, so that a double click does nothing twice. */
export const QuizStepSchema = z.strictObject({ expectedIndex: z.number().int().min(0) })
export const QuizHideAnswerSchema = z.strictObject({ answerId: id })
export const QuizControlSchema = nothing

export const PresentSetSchema = z
  .strictObject({
    view: z.enum(PRESENT_VIEWS).optional(),
    showChat: z.boolean().optional(),
    zoom: z.number().int().min(-PRESENT_ZOOM_MAX).max(PRESENT_ZOOM_MAX).optional(),
    /** Whether starting a quiz or a poll switches the view. */
    auto: z.boolean().optional(),
    /** The one question of the chat to show, `null` for the newest ones. */
    messageId: id.nullable().optional(),
    /** The poll to show, `null` for the newest open one. */
    pollId: id.nullable().optional(),
    /** Releases one open answer for the projector, or takes it back. */
    answer: z.strictObject({ id, shown: z.boolean() }).optional(),
  })
  .refine((change) => Object.values(change).some((value) => value !== undefined))

export const RoomLookupSchema = z.object({ codes: z.array(z.string().max(16)).min(1).max(5) })

export const RoomNameSchema = z.string().trim().max(LIMITS.roomName)
export const RoomCreateSchema = z.object({ name: RoomNameSchema.optional() })
export const RoomUpdateSchema = z.object({ name: RoomNameSchema })
export const RoomExtendSchema = z.object({ hours: z.number().int().min(1).max(LIMITS.roomExtendHoursMax) })
