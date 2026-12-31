/** The quiz chosen when a room was created, so that it is one click away. */
import { storage } from './storage'

export interface ReadyQuiz {
  id: string
  title: string
}

const key = (code: string) => `lf-ready-quiz:${code}`

export const saveReadyQuiz = (code: string, quiz: ReadyQuiz) =>
  storage(() => localStorage.setItem(key(code), JSON.stringify(quiz)))
export const readReadyQuiz = (code: string) =>
  storage(() => JSON.parse(localStorage.getItem(key(code)) ?? 'null') as ReadyQuiz | null) ?? null
export const forgetReadyQuiz = (code: string) => storage(() => localStorage.removeItem(key(code)))
