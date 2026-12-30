import { useTranslation } from 'react-i18next'
import { EyeOff, Projector } from 'lucide-react'
import { groupAnswers } from '@lectureflow/shared/answers'
import type { OpenAnswer } from '@lectureflow/shared/events'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'

interface OpenTextFeedProps {
  answers: OpenAnswer[]
  /** These two are for the host. */
  onHide?: (answerId: string) => void
  onShow?: (answerId: string, shown: boolean) => void
  /** Answers released for the projector. */
  shownIds?: string[]
}

/** Open answers, identical ones together. */
export function OpenTextFeed({ answers, onHide, onShow, shownIds = [] }: OpenTextFeedProps) {
  const { t } = useTranslation()
  return (
    <Card>
      <h3 className="mb-3 text-sm font-semibold text-fg-soft">{t('room.quiz.liveAnswers')}</h3>
      {answers.length === 0 && <p className="text-sm text-muted">{t('room.quiz.noAnswersYet')}</p>}
      <ul tabIndex={0} className="max-h-96 space-y-2 overflow-auto">
        {groupAnswers(answers, (answer) => answer.text).map(({ first, text, count }) => (
          <li key={first.id} className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-4 py-2 text-sm">
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{text}</span>
            {count > 1 && <span className="shrink-0 text-xs font-semibold text-muted">{t('room.quiz.times', { count })}</span>}
            {onShow && (
              <Button
                aria-pressed={shownIds.includes(first.id)}
                aria-label={t('present.showAnswer', { answer: text })}
                onClick={() => onShow(first.id, !shownIds.includes(first.id))}
                className={shownIds.includes(first.id) ? '!border-primary-text !bg-primary-soft !text-primary-text' : ''}
              >
                <Projector aria-hidden className="h-3.5 w-3.5" />
              </Button>
            )}
            {onHide && (
              <Button onClick={() => onHide(first.id)} aria-label={t('room.quiz.hideAnswer', { answer: text })}>
                <EyeOff aria-hidden className="h-3.5 w-3.5" />
                {t('room.quiz.hide')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
