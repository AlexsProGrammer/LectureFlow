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

export const ChatSendSchema = z.object({ content: text(LIMITS.chatMessage) })
export const ChatMessageIdSchema = z.object({ messageId: id })

export const PollCreateSchema = z.object({
  question: text(LIMITS.pollQuestion),
  options: z.array(text(LIMITS.pollOption)).min(2).max(LIMITS.pollOptionsMax),
})
export const PollVoteSchema = z.object({ pollId: id, optionId: z.string().min(1).max(80) })

export const QuizStartSchema = z.object({ quizId: id })
export const QuizAnswerSchema = z.object({ questionId: id, answer: text(LIMITS.openAnswer) })
export const QuizControlSchema = nothing

export const RoomNameSchema = z.string().trim().max(LIMITS.roomName)
export const RoomCreateSchema = z.object({ name: RoomNameSchema.optional() })
export const RoomUpdateSchema = z.object({ name: RoomNameSchema })
export const RoomExtendSchema = z.object({ hours: z.number().int().min(1).max(LIMITS.roomExtendHoursMax) })
