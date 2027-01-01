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
        className={`flex items-center gap-1 text-sm font-semibold tabular-nums ${
          seconds <= 10 ? 'text-danger' : 'text-fg-soft'
        } ${seconds > 0 && seconds <= 5 ? 'animate-pulse' : ''}`}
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

export function CountdownBar({
  seconds,
  progress,
  tall,
}: {
  seconds: number | null
  progress: number | null
  tall?: boolean
}) {
  if (seconds === null || progress === null) return null
  const color = seconds <= 5 ? 'bg-red-600' : seconds <= 10 ? 'bg-amber-500' : 'bg-primary'
  return (
    <div aria-hidden className={`w-full shrink-0 overflow-hidden bg-subtle ${tall ? 'h-[1.2vmin]' : 'h-1.5'}`}>
      <div
        className={`h-full origin-left transition-transform duration-100 ease-linear ${color}`}
        style={{ transform: `scaleX(${progress})` }}
      />
    </div>
  )
}
