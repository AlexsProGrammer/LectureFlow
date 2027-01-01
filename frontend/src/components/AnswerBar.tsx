import type { CSSProperties, ReactNode } from 'react'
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
  letter,
  index = 0,
  animate,
}: {
  text: string
  count: number
  answered: number
  correct: boolean
  note?: ReactNode
  letter?: string
  index?: number
  animate?: boolean
}) {
  const { t, i18n } = useTranslation()
  const percent = answered > 0 ? Math.min(100, Math.round((count / answered) * 100)) : 0
  const stagger = { '--i': index } as CSSProperties
  return (
    <div
      style={animate ? stagger : undefined}
      className={`rounded-lg border px-4 py-3 ${correct ? 'border-green-600 bg-success-soft' : 'border-line bg-surface'} ${animate ? 'lf-fade-up' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5 text-sm font-medium">
          {letter && (
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                correct ? 'bg-green-600 text-white' : 'bg-subtle text-primary-text'
              }`}
            >
              {letter}
            </span>
          )}
          <span className="min-w-0">
            <LazyRichText text={text} inline />
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {note}
          {correct && (
            <Badge tone="success" className={animate ? 'lf-correct-pop' : undefined}>
              <Check aria-hidden className="h-3 w-3" />
              {t('room.quiz.result.correct')}
            </Badge>
          )}
          <span className="text-xs font-semibold tabular-nums text-fg-soft">
            {formatPercent(percent, i18n.language)}{' '}
            <span className="font-normal text-muted">({count})</span>
          </span>
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-subtle" aria-hidden>
        <div
          className={`h-full ${correct ? 'bg-green-600' : 'bg-primary'} ${
            animate ? 'lf-bar-reveal' : 'transition-[width] duration-300 ease-out'
          }`}
          style={{ width: `${percent}%`, ...(animate ? stagger : undefined) }}
        />
      </div>
    </div>
  )
}
