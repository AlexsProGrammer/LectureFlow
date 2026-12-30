import { useTranslation } from 'react-i18next'
import { Clock } from 'lucide-react'

export function Countdown({ seconds }: { seconds: number | null }) {
  const { t } = useTranslation()
  if (seconds === null) return null
  return (
    <span
      role="timer"
      aria-label={t('room.quiz.timeLeft')}
      className={`flex items-center gap-1 text-sm font-semibold tabular-nums ${seconds <= 10 ? 'text-red-600' : 'text-gray-700'}`}
    >
      <Clock className="h-4 w-4" />
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  )
}
