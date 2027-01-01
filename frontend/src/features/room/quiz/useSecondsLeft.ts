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

/** Smooth remaining seconds and 0..1 progress fraction for countdown bars. */
export function useCountdownProgress(quiz: Pick<QuizView, 'deadline' | 'timerDurationMs' | 'clockOffset'>) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (quiz.deadline === null) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [quiz.deadline])
  if (quiz.deadline === null) return { seconds: null, progress: null }
  const remainingMs = Math.max(0, quiz.deadline - now - quiz.clockOffset)
  const seconds = Math.ceil(remainingMs / 1000)
  const totalMs = quiz.timerDurationMs && quiz.timerDurationMs > 0 ? quiz.timerDurationMs : null
  const progress = totalMs ? Math.max(0, Math.min(1, remainingMs / totalMs)) : null
  return { seconds, progress }
}
