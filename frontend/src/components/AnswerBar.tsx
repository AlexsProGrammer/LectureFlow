import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { formatPercent } from '../lib/format'
import { LazyRichText } from './LazyRichText'
import { Badge } from './ui/Badge'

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
  const { t, i18n } = useTranslation()
  const percent = answered > 0 ? Math.min(100, Math.round((count / answered) * 100)) : 0
  return (
    <div className={`rounded-lg border px-4 py-3 ${correct ? 'border-green-600 bg-success-soft' : 'border-line bg-surface'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-sm font-medium">
          <LazyRichText text={text} inline />
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {note}
          {correct && (
            <Badge tone="success">
              <Check aria-hidden className="h-3 w-3" />
              {t('room.quiz.result.correct')}
            </Badge>
          )}
          <span className="text-xs tabular-nums text-muted">
            {count} ({formatPercent(percent, i18n.language)})
          </span>
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded bg-subtle" aria-hidden>
        <div className={`h-full ${correct ? 'bg-green-600' : 'bg-primary'}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
