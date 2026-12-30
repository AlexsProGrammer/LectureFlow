/** The quiz as it is being edited, and its way from and to the server. */
import {
  QuizSaveSchema,
  type Media,
  type QuestionType,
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
  /** Not editable yet, but kept. */
  timeLimitSeconds: number | null
  media: Media | null
}

export interface Draft {
  title: string
  questions: DraftQuestion[]
}

/** Field path such as `questions.0.content` to what is wrong there. */
export type Problems = Partial<Record<string, QuizProblem>>

// `crypto.randomUUID` is missing on plain HTTP, and these only need to differ within one quiz.
export const newId = () => Math.random().toString(36).slice(2, 10)

export const newOption = (): QuizOption => ({ id: newId(), text: '' })

export const newQuestion = (): DraftQuestion => ({
  key: newId(),
  type: 'single_choice',
  content: '',
  options: [newOption(), newOption()],
  correctOptionIds: [],
  explanation: '',
  timeLimitSeconds: null,
  media: null,
})

export const copyQuestion = ({ id: _, ...question }: DraftQuestion): DraftQuestion => ({ ...question, key: newId() })

/** `keys` keeps the cards of a saved quiz in place. */
export const toDraft = ({ title, questions }: Quiz, keys: string[] = []): Draft => ({
  title,
  questions: questions.map((question, i) => ({
    ...question,
    key: keys[i] ?? question.id,
    explanation: question.explanation ?? '',
  })),
})

export const toInput = ({ title, questions }: Draft): QuizSaveInput => ({
  title,
  questions: questions.map(({ key: _, media, explanation, ...question }) => ({
    ...question,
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
