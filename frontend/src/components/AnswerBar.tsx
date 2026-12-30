import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LazyRichText } from './LazyRichText'

/** One option with its votes. The share is of those who answered, not of all votes. */
export function AnswerBar({
  text,
  count,
  answered,
  correct,
  note,
}: {
  text: string
  count: number
  answered: number
  correct: boolean
  note?: ReactNode
}) {
  const { t } = useTranslation()
  const percent = answered > 0 ? Math.min(100, Math.round((count / answered) * 100)) : 0
  return (
    <div className={`rounded-lg border px-4 py-3 ${correct ? 'border-green-400 bg-green-50' : 'border-gray-200 bg-white'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-sm font-medium text-gray-700">
          <LazyRichText text={text} inline />
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {note}
          {correct && (
            <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
              {t('room.quiz.result.correct')}
            </span>
          )}
          <span className="text-xs tabular-nums text-gray-500">
            {count} ({percent}%)
          </span>
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded bg-gray-100" aria-hidden>
        <div className={`h-full ${correct ? 'bg-green-500' : 'bg-indigo-400'}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
