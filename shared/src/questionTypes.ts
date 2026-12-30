/**
 * Everything that differs between question types: how they are answered, when an
 * answer is right and how answers are summed up. A new type starts here.
 * Without zod, so that participants do not download the validation rules.
 */
export const QUESTION_TYPES = [
  'single_choice',
  'multiple_choice',
  'true_false',
  'numeric',
  'scale',
  'word_cloud',
  'open_text',
] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]

/** What a participant sends: chosen options, or something typed. */
export type AnswerKind = 'options' | 'text' | 'number' | 'words'

const KINDS: Record<QuestionType, AnswerKind> = {
  single_choice: 'options',
  multiple_choice: 'options',
  true_false: 'options',
  numeric: 'number',
  scale: 'options',
  word_cloud: 'words',
  open_text: 'text',
}
export const answerKind = (type: QuestionType) => KINDS[type]

/** Types whose options the author writes. A scale has its numbers instead. */
export const hasOptions = (type: QuestionType) => answerKind(type) === 'options' && type !== 'scale'

/** The right value of a numeric question. */
export interface NumericSettings {
  value: number
  tolerance: number
}

export interface ScaleSettings {
  max: 5 | 10
  minLabel: string
  maxLabel: string
}

export interface Gradable {
  type: QuestionType
  correctOptionIds: string[]
  numeric?: NumericSettings | null
}

export interface GivenAnswer {
  optionIds?: string[]
  text?: string
  number?: number
  words?: string[]
}

/** The keys of the counts of a scale: "1" to "5" or "10". */
export const scaleValues = (max: number) => Array.from({ length: max }, (_, i) => String(i + 1))

/** What can be chosen, as the option IDs an answer may name. */
export const choiceIds = (question: {
  type: QuestionType
  options: { id: string }[]
  scale?: ScaleSettings | null
}) => (question.type === 'scale' ? scaleValues(question.scale?.max ?? 5) : question.options.map((option) => option.id))

/** Surveys, scales, word clouds and open texts have no right answer. */
export const isGraded = ({ type, correctOptionIds, numeric }: Gradable) =>
  type === 'numeric' ? !!numeric : correctOptionIds.length > 0

/** Room for the rounding of binary fractions, such as 0.1 + 0.2. */
export const NUMBER_EPSILON = 1e-9

export const isNumberRight = (value: number, { value: target, tolerance }: NumericSettings) =>
  Math.abs(value - target) <= tolerance + NUMBER_EPSILON

/** Several correct answers count only if the selection matches exactly. */
export function isCorrect(question: Gradable, answer: GivenAnswer | undefined): boolean {
  if (!answer || !isGraded(question)) return false
  if (question.type === 'numeric') return answer.number !== undefined && isNumberRight(answer.number, question.numeric!)
  const chosen = answer.optionIds ?? []
  const correct = question.correctOptionIds
  return chosen.length === correct.length && correct.every((id) => chosen.includes(id))
}

/** A number as people type it, with a comma or a point. `null` for anything else. */
export function parseNumber(input: string): number | null {
  const text = input.trim().replace(',', '.')
  return /^[+-]?(\d{1,12}(\.\d{0,9})?|\.\d{1,9})$/.test(text) ? Number(text) : null
}

/** How many bars a distribution has at most. */
const BUCKETS = 8

export interface Bucket {
  from: number
  to: number
  count: number
}

/** Median and distribution. With few different values each one has its own bar. */
export function numericStats(values: number[]): { median: number; buckets: Bucket[] } | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2

  const counts = new Map<number, number>()
  for (const value of sorted) counts.set(value, (counts.get(value) ?? 0) + 1)
  if (counts.size <= BUCKETS) {
    return { median, buckets: [...counts].map(([value, count]) => ({ from: value, to: value, count })) }
  }

  const [low, high] = [sorted[0], sorted[sorted.length - 1]]
  const width = (high - low) / BUCKETS
  const buckets = Array.from({ length: BUCKETS }, (_, i) => ({
    from: low + i * width,
    to: i === BUCKETS - 1 ? high : low + (i + 1) * width,
    count: 0,
  }))
  for (const value of sorted) buckets[Math.min(BUCKETS - 1, Math.floor((value - low) / width))].count++
  return { median, buckets }
}

/** Of a scale, from the votes per value. `null` without votes. */
export function scaleAverage(counts: Record<string, number>): number | null {
  let votes = 0
  let sum = 0
  for (const [value, count] of Object.entries(counts)) {
    votes += count
    sum += Number(value) * count
  }
  return votes ? sum / votes : null
}
