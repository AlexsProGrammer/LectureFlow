/** What a client may send. The server rejects everything else. */
import { z } from 'zod'
import { LIMITS } from './limits.js'

const text = (max: number) => z.string().trim().min(1).max(max)
const id = z.string().min(1).max(64)
const nothing = z.strictObject({})

export const RoomJoinSchema = z.object({
  code: z.string().trim().toLowerCase().min(1).max(16),
  participantToken: z.string().max(512).optional(),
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
/** `answer` is the ID of an option, or the text of an open answer. */
export const QuizAnswerSchema = z.object({ questionId: id, answer: text(LIMITS.openAnswer) })
export const QuizControlSchema = nothing

export const RoomNameSchema = z.string().trim().max(LIMITS.roomName)
export const RoomCreateSchema = z.object({ name: RoomNameSchema.optional() })
export const RoomUpdateSchema = z.object({ name: RoomNameSchema })
export const RoomExtendSchema = z.object({ hours: z.number().int().min(1).max(LIMITS.roomExtendHoursMax) })
