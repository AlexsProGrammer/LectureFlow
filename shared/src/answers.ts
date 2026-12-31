/** Apart from `quiz.ts`, so that a participant does not download the validation rules. */

/** Identical open answers as one, ignoring case and spaces. */
export function groupAnswers<T>(answers: T[], textOf: (answer: T) => string) {
  const groups = new Map<string, { first: T; text: string; count: number }>()
  for (const answer of answers) {
    const text = textOf(answer)
    const key = answerKey(text)
    const group = groups.get(key)
    if (group) group.count++
    else groups.set(key, { first: answer, text, count: 1 })
  }
  return [...groups.values()]
}

export const answerKey = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase()
