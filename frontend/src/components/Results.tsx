/**
 * The answers of the question types that need more than a bar per option. All
 * sizes are in `em`, so that the projector can scale them.
 */
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'
import { groupAnswers } from '@lectureflow/shared/answers'
import {
  isNumberRight,
  numericStats,
  scaleAverage,
  scaleValues,
  type NumericSettings,
  type ScaleSettings,
} from '@lectureflow/shared/questionTypes'
import { formatNumber, formatPercent } from '../lib/format'
import { Button } from './ui/Button'

function Bar({
  label,
  count,
  total,
  correct,
  index = 0,
}: {
  label: string
  count: number
  total: number
  correct?: boolean
  index?: number
}) {
  const { t, i18n } = useTranslation()
  const percent = total ? Math.min(100, Math.round((count / total) * 100)) : 0
  const stagger = { '--i': index } as CSSProperties
  return (
    <li className={`relative flex items-center gap-[0.6em] overflow-hidden rounded-[0.4em] border px-[0.6em] py-[0.2em] ${correct ? 'border-green-600' : 'border-line'}`}>
      <span
        aria-hidden
        className={`lf-bar-reveal absolute inset-y-0 left-0 ${correct ? 'bg-green-600/25' : 'bg-primary/20'}`}
        style={{ width: `${percent}%`, ...stagger }}
      />
      <span className="relative min-w-0 flex-1 break-words tabular-nums">{label}</span>
      {correct && (
        <span style={stagger} className="lf-correct-pop relative shrink-0 text-success">
          <Check aria-hidden className="h-[1.2em] w-[1.2em]" />
          <span className="sr-only">{t('room.quiz.result.correct')}</span>
        </span>
      )}
      <span className="relative shrink-0 font-semibold tabular-nums">
        {formatPercent(percent, i18n.language)} <span className="font-normal">({count})</span>
      </span>
    </li>
  )
}

export function ScaleResults({ scale, counts, answered }: { scale: ScaleSettings; counts: Record<string, number>; answered: number }) {
  const { t, i18n } = useTranslation()
  const average = scaleAverage(counts)
  const label = (value: string) => {
    const name = value === '1' ? scale.minLabel : value === String(scale.max) ? scale.maxLabel : ''
    return name ? `${value} – ${name}` : value
  }
  return (
    <div>
      {average !== null && <p className="mb-[0.4em] font-semibold">{t('room.quiz.average', { value: formatNumber(average, i18n.language) })}</p>}
      <ul className="space-y-[0.2em]">
        {scaleValues(scale.max).map((value, i) => (
          <Bar key={value} index={i} label={label(value)} count={counts[value] ?? 0} total={answered} />
        ))}
      </ul>
    </div>
  )
}

export function NumberResults({ answers, numeric }: { answers: string[]; numeric: NumericSettings | null | undefined }) {
  const { t, i18n } = useTranslation()
  const format = (value: number) => formatNumber(value, i18n.language)
  const stats = numericStats(answers.map(Number))
  return (
    <div>
      {numeric && (
        <p className="font-semibold text-success">
          {numeric.tolerance
            ? t('room.quiz.correctValueWithin', { value: format(numeric.value), tolerance: format(numeric.tolerance) })
            : t('room.quiz.correctValue', { value: format(numeric.value) })}
        </p>
      )}
      {stats ? (
        <>
          <p className="mb-[0.4em] font-semibold">{t('room.quiz.median', { value: format(stats.median) })}</p>
          <ul aria-label={t('room.quiz.distribution')} className="space-y-[0.2em]">
            {stats.buckets.map(({ from, to, count }, i) => (
              <Bar
                key={i}
                index={i}
                label={from === to ? format(from) : `${format(from)} – ${format(to)}`}
                count={count}
                total={answers.length}
                correct={!!numeric && from === to && isNumberRight(from, numeric)}
              />
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted">{t('room.quiz.noAnswersYet')}</p>
      )}
    </div>
  )
}

/** How many different words the cloud shows. */
const CLOUD_WORDS = 40

/**
 * Words are larger the more often they were named. A screen reader cannot make
 * sense of that, so the same is always there as a list.
 */
export function WordCloud({ answers, controls }: { answers: string[]; controls?: boolean }) {
  const { t } = useTranslation()
  const [asList, setAsList] = useState(false)
  const words = groupAnswers(answers, (word) => word).sort((a, b) => b.count - a.count).slice(0, CLOUD_WORDS)
  if (!words.length) return <p className="text-muted">{t('room.quiz.noAnswersYet')}</p>
  const most = words[0].count
  // By the alphabet, so that the large ones are spread out.
  const spread = [...words].sort((a, b) => a.text.localeCompare(b.text))

  return (
    <div>
      {!asList && (
        <p aria-hidden className="lf-fade-up flex flex-wrap items-center justify-center gap-x-[0.8em] gap-y-[0.2em] text-center">
          {spread.map(({ text, count }) => (
            <span
              key={text}
              className="max-w-full break-words font-semibold leading-tight text-primary-text"
              style={{ fontSize: `${1 + (most > 1 ? (count - 1) / (most - 1) : 0) * 1.5}em` }}
            >
              {text}
            </span>
          ))}
        </p>
      )}
      <ul aria-label={t('room.quiz.words')} className={asList ? 'space-y-[0.2em]' : 'sr-only'}>
        {words.map(({ text, count }) => (
          <li key={text} className="break-words">
            {text} {t('room.quiz.times', { count })}
          </li>
        ))}
      </ul>
      {controls && (
        <Button variant="link" aria-pressed={asList} onClick={() => setAsList(!asList)}>
          {t('room.quiz.asList')}
        </Button>
      )}
    </div>
  )
}
