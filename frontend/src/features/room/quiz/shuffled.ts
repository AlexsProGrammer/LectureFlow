/** An own order of the options per device, the same again after a reload. */
import { storage } from '../../../lib/storage'
import type { QuizView } from '../../../store/room/quiz'

let device: string | undefined

function deviceSeed() {
  const key = 'lf-shuffle'
  device ??= storage(() => localStorage.getItem(key)) ?? Math.random().toString(36).slice(2)
  storage(() => localStorage.setItem(key, device!))
  return device
}

/** FNV-1a with a final mix, or similar texts would keep their order. */
function hash(text: string) {
  let value = 0x811c9dc5
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193)
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b)
  return (value ^ (value >>> 13)) >>> 0
}

export function shuffled<T extends { id: string }>(items: T[], seed: string): T[] {
  const own = deviceSeed() + seed
  return [...items].sort((a, b) => hash(own + a.id) - hash(own + b.id))
}

/** The options in the order this participant sees them. True/false keeps its own. */
export function ownOrder(quiz: QuizView) {
  const { id, type, options } = quiz.question!
  return quiz.shuffle && type !== 'true_false' ? shuffled(options, `${quiz.runId}:${id}`) : options
}
