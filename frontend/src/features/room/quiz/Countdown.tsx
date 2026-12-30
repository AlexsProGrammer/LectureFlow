import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Clock } from 'lucide-react'

/** Says 30, 10 and 0 seconds, and nothing in between. */
function useAnnouncement(seconds: number | null) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const before = useRef(seconds)

  useEffect(() => {
    const last = before.current
    before.current = seconds
    if (seconds === null || last === null || seconds > last) return setText('')
    const passed = [0, 10, 30].find((mark) => seconds <= mark && last > mark)
    if (passed === undefined) return
    setText(passed ? t('room.quiz.secondsLeft', { count: passed }) : t('room.quiz.timeUp'))
  }, [seconds, t])

  return text
}

export function Countdown({ seconds }: { seconds: number | null }) {
  const { t } = useTranslation()
  const announcement = useAnnouncement(seconds)
  if (seconds === null) return null
  return (
    <>
      <span
        role="timer"
        aria-label={t('room.quiz.timeLeft')}
        className={`flex items-center gap-1 text-sm font-semibold tabular-nums ${seconds <= 10 ? 'text-danger' : 'text-fg-soft'}`}
      >
        <Clock aria-hidden className="h-4 w-4" />
        {Math.floor(seconds / 60)}
        {':'}
        {String(seconds % 60).padStart(2, '0')}
      </span>
      <span aria-live="assertive" className="sr-only">
        {announcement}
      </span>
    </>
  )
}
