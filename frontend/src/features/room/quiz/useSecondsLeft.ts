import { useEffect, useState } from 'react'
import type { QuizView } from '../../../store/room/quiz'

/** Seconds until answers close, by the server's clock. `null` without a time limit. */
export function useSecondsLeft(quiz: Pick<QuizView, 'deadline' | 'clockOffset'>) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (quiz.deadline === null) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [quiz.deadline])
  if (quiz.deadline === null) return null
  return Math.max(0, Math.ceil((quiz.deadline - now - quiz.clockOffset) / 1000))
}
