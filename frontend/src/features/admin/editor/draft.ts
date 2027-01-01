/** The quiz as it is being edited, and its way from and to the server. */
// First: it has to run before any schema is built.
import '../../../lib/zodSetup'
import { parseNumber, type NumericSettings, type QuestionType, type ScaleSettings } from '@lectureflow/shared/questionTypes'
import {
  QuizSaveSchema,
  type Media,
  type Quiz,
  type QuizOption,
  type QuizProblem,
  type QuizSaveInput,
} from '@lectureflow/shared/quiz'

export interface DraftQuestion {
  /** Identifies the card while the page is open. */
  key: string
  /** Absent until first saved. */
  id?: string
  type: QuestionType
  content: string
  options: QuizOption[]
  correctOptionIds: string[]
  explanation: string
  /** Seconds before voting closes and auto-reveals, or `null` for no limit. */
  timeLimitSeconds: number | null
  media: Media | null
  /** Description of the image, for those who cannot see it. */
  imageAlt: string
  /** As typed, so that half a number does not jump around. */
  numeric: { value: string; tolerance: string }
  scale: ScaleSettings
}

export interface Draft {
  title: string
  /** Separated by commas, as typed. */
  tags: string
  questions: DraftQuestion[]
}

/** Field path such as `questions.0.content` to what is wrong there. */
export type Problems = Partial<Record<string, QuizProblem>>

// `crypto.randomUUID` is missing on plain HTTP, and these only need to differ within one quiz.
export const newId = () => Math.random().toString(36).slice(2, 10)

export const newOption = (): QuizOption => ({ id: newId(), text: '' })

const noNumber = () => ({ value: '', tolerance: '' })
const fivePoints = (): ScaleSettings => ({ max: 5, minLabel: '', maxLabel: '' })
const typedNumber = (numeric: NumericSettings | null) =>
  numeric ? { value: String(numeric.value), tolerance: String(numeric.tolerance || '') } : noNumber()

export const newQuestion = (): DraftQuestion => ({
  key: newId(),
  type: 'single_choice',
  content: '',
  options: [newOption(), newOption()],
  correctOptionIds: [],
  explanation: '',
  timeLimitSeconds: null,
  media: null,
  imageAlt: '',
  numeric: noNumber(),
  scale: fivePoints(),
})

export const copyQuestion = ({ id: _, ...question }: DraftQuestion): DraftQuestion => ({ ...question, key: newId() })

/** `keys` keeps the cards of a saved quiz in place. */
export const toDraft = ({ title, tags, questions }: Quiz, keys: string[] = []): Draft => ({
  title,
  tags: tags.join(', '),
  questions: questions.map((question, i) => ({
    ...question,
    key: keys[i] ?? question.id,
    explanation: question.explanation ?? '',
    imageAlt: question.imageAlt ?? '',
    numeric: typedNumber(question.numeric),
    scale: question.scale ?? fivePoints(),
  })),
})

/** Something that is not a number fails the check of the schema. */
const toNumber = (input: string) => parseNumber(input) ?? NaN

export const toInput = ({ title, tags, questions }: Draft): QuizSaveInput => ({
  title,
  tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
  questions: questions.map(({ key: _, media, imageAlt, explanation, numeric, scale, ...question }) => ({
    ...question,
    numeric:
      question.type === 'numeric' && numeric.value.trim()
        ? { value: toNumber(numeric.value), tolerance: numeric.tolerance.trim() ? toNumber(numeric.tolerance) : 0 }
        : null,
    scale: question.type === 'scale' ? scale : null,
    // Without an image there is nothing to describe.
    imageAlt: media && imageAlt.trim() ? imageAlt.trim() : null,
    explanation: explanation.trim() ? explanation : null,
    mediaId: media?.id ?? null,
  })),
})

/** The same rules the server applies. */
export function problemsOf(draft: Draft): Problems {
  const result = QuizSaveSchema.safeParse(toInput(draft))
  if (result.success) return {}
  const problems: Problems = {}
  for (const issue of result.error.issues) {
    problems[issue.path.join('.')] ??= issue.message as QuizProblem
  }
  return problems
}
