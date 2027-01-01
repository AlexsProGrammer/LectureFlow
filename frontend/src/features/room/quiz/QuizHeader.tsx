import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuizView } from '../../../store/room/quiz'
import { CountdownBar } from './Countdown'
import { useCountdownProgress } from './useSecondsLeft'

export function QuizHeader({ quiz, children }: { quiz: QuizView; children?: ReactNode }) {
  const { t } = useTranslation()
  const { seconds, progress } = useCountdownProgress(quiz)
  return (
    <div className="shrink-0 border-b border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="min-w-0 break-words text-lg font-bold">{quiz.title}</h2>
        <div className="flex items-center gap-4">
          {children}
          {quiz.phase !== 'finished' && (
            <span className="text-sm text-muted">
              {t('room.quiz.questionOf', { number: quiz.index + 1, total: quiz.total })}
            </span>
          )}
        </div>
      </div>
      {quiz.phase === 'question' && <CountdownBar seconds={seconds} progress={progress} />}
    </div>
  )
}
