/**
 * A complete quiz, as it is saved, exported and imported. The server validates
 * with these schemas; the editor uses the same ones to mark the wrong fields.
 */
import { z } from 'zod'
import { LIMITS } from './limits.js'
import { QUESTION_TYPES, hasOptions, type NumericSettings, type QuestionType, type ScaleSettings } from './questionTypes.js'

export const QUIZ_EXPORT_VERSION = 1

/** Why a field was rejected. Each one has a text in both translation files. */
export const QUIZ_PROBLEMS = [
  'REQUIRED',
  'TOO_LONG',
  'TOO_MANY_QUESTIONS',
  'TOO_FEW_OPTIONS',
  'TOO_MANY_OPTIONS',
  'DUPLICATE_OPTION',
  'TOO_MANY_CORRECT',
  'UNKNOWN_CORRECT',
  'OPEN_TEXT_OPTIONS',
  'TIME_LIMIT',
  'NUMBER',
  'TRUE_FALSE_OPTIONS',
  'TOO_MANY_TAGS',
] as const
export type QuizProblem = (typeof QUIZ_PROBLEMS)[number]

const problem = (code: QuizProblem) => ({ error: code })

/** Markdown keeps its indentation, so only the check looks at the trimmed text. */
const markdown = (max: number) =>
  z
    .string()
    .max(max, problem('TOO_LONG'))
    .refine((value) => value.trim().length > 0, problem('REQUIRED'))

/** Option IDs become keys of objects and Redis hashes, hence the narrow alphabet. */
const optionId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/)

export const QuizTitleSchema = z
  .string()
  .trim()
  .min(1, problem('REQUIRED'))
  .max(LIMITS.quizTitle, problem('TOO_LONG'))

const scaleLabel = z.string().max(LIMITS.scaleLabel, problem('TOO_LONG')).default('')

export const QuizTagsSchema = z
  .array(z.string().trim().min(1, problem('REQUIRED')).max(LIMITS.quizTag, problem('TOO_LONG')))
  .max(LIMITS.quizTags, problem('TOO_MANY_TAGS'))
  .transform((tags) => [...new Set(tags)])
  .default([])

const questionFields = {
  type: z.enum(QUESTION_TYPES),
  content: markdown(LIMITS.questionContent),
  options: z
    .array(z.object({ id: optionId, text: markdown(LIMITS.quizOption) }))
    .max(LIMITS.quizOptionsMax, problem('TOO_MANY_OPTIONS')),
  /** Empty for a survey question without a right answer. */
  correctOptionIds: z.array(optionId).max(LIMITS.quizOptionsMax),
  explanation: z.string().max(LIMITS.explanation, problem('TOO_LONG')).nullable().default(null),
  timeLimitSeconds: z
    .number()
    .int(problem('TIME_LIMIT'))
    .min(LIMITS.timeLimitMin, problem('TIME_LIMIT'))
    .max(LIMITS.timeLimitMax, problem('TIME_LIMIT'))
    .nullable()
    .default(null),
  /** Describes the image. Part of the exported file, which may carry it without the image. */
  imageAlt: z.string().max(LIMITS.imageAlt, problem('TOO_LONG')).nullable().default(null),
  /** Numeric questions only; `null` asks for a number without a right one. */
  numeric: z
    .object({ value: z.number(problem('NUMBER')), tolerance: z.number(problem('NUMBER')).min(0, problem('NUMBER')) })
    .nullable()
    .default(null),
  scale: z
    .object({ max: z.union([z.literal(5), z.literal(10)]), minLabel: scaleLabel, maxLabel: scaleLabel })
    .nullable()
    .default(null),
}

type QuestionRules = {
  type: QuestionType
  options: { id: string; text: string }[]
  correctOptionIds: string[]
  scale: unknown
}

/** The rules that involve more than one field. */
function checkQuestion({ type, options, correctOptionIds, scale }: QuestionRules, ctx: z.RefinementCtx) {
  const fail = (path: string, code: QuizProblem) => ctx.addIssue({ code: 'custom', path: [path], message: code })
  if (type === 'scale' && !scale) fail('scale', 'REQUIRED')
  if (!hasOptions(type)) {
    if (options.length || correctOptionIds.length) fail('options', 'OPEN_TEXT_OPTIONS')
    return
  }
  if (type === 'true_false' && options.length !== 2) fail('options', 'TRUE_FALSE_OPTIONS')
  if (options.length < 2) fail('options', 'TOO_FEW_OPTIONS')
  const ids = new Set(options.map((option) => option.id))
  const texts = new Set(options.map((option) => option.text.trim()))
  if (ids.size < options.length || texts.size < options.length) fail('options', 'DUPLICATE_OPTION')
  if (correctOptionIds.some((id) => !ids.has(id)) || new Set(correctOptionIds).size < correctOptionIds.length) {
    fail('correctOptionIds', 'UNKNOWN_CORRECT')
  }
  if (type !== 'multiple_choice' && correctOptionIds.length > 1) fail('correctOptionIds', 'TOO_MANY_CORRECT')
}

/** A question of a saved quiz. `id` is absent for a new one. */
export const QuestionSchema = z
  .object({ id: z.string().max(64).optional(), ...questionFields, mediaId: z.uuid().nullable().default(null) })
  .superRefine(checkQuestion)

const questionList = <T extends z.ZodType>(question: T) =>
  z.array(question).max(LIMITS.quizQuestions, problem('TOO_MANY_QUESTIONS'))

export const QuizSaveSchema = z.object({
  title: QuizTitleSchema,
  tags: QuizTagsSchema,
  questions: questionList(QuestionSchema),
})

export const QuizUpdateSchema = QuizSaveSchema.extend({
  /** The value the quiz was loaded with. Saving fails if somebody else saved since. */
  updatedAt: z.iso.datetime(),
})

/** The exported file. Images are not part of it. */
export const QuizFileSchema = z.object({
  version: z.literal(QUIZ_EXPORT_VERSION),
  title: QuizTitleSchema,
  tags: QuizTagsSchema,
  questions: questionList(z.object(questionFields).superRefine(checkQuestion)),
})

export type QuestionInput = z.input<typeof QuestionSchema>
export type QuizSaveInput = z.input<typeof QuizSaveSchema>
export type QuizFile = z.output<typeof QuizFileSchema>

export interface QuizOption {
  id: string
  text: string
}

/** An uploaded image. */
export interface Media {
  id: string
  url: string
  width: number
  height: number
}

export interface Question {
  id: string
  type: QuestionType
  content: string
  options: QuizOption[]
  correctOptionIds: string[]
  explanation: string | null
  timeLimitSeconds: number | null
  media: Media | null
  imageAlt: string | null
  numeric: NumericSettings | null
  scale: ScaleSettings | null
}

export interface Quiz {
  id: string
  title: string
  tags: string[]
  ownerId: string
  createdAt: string
  updatedAt: string
  questions: Question[]
}

export type QuizSummary = Omit<Quiz, 'questions'> & { questionCount: number }

/** A question as a finished run keeps it. */
export interface RunQuestion extends Omit<Question, 'media' | 'timeLimitSeconds'> {
  media: Pick<Media, 'url' | 'width' | 'height'> | null
}

export interface QuestionResults {
  answered: number
  /** Votes per option ID. */
  counts: Record<string, number>
  /** How many chose exactly the correct options. */
  correct: number
  /** What was typed: open answers, numbers or words. */
  answers: string[]
}

export interface RunSummary {
  id: string
  quizId: string | null
  title: string
  roomName: string
  startedAt: string
  endedAt: string
  participantCount: number
}

export interface Run extends RunSummary {
  questions: { question: RunQuestion; results: QuestionResults }[]
}
