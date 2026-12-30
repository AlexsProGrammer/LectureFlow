import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { QuizView } from '../../../store/room/quiz'

export function QuizHeader({ quiz, children }: { quiz: QuizView; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-white px-6 py-4">
      <h2 className="min-w-0 break-words text-lg font-bold text-gray-900">{quiz.title}</h2>
      <div className="flex items-center gap-4">
        {children}
        {quiz.phase !== 'finished' && (
          <span className="text-sm text-gray-500">
            {t('room.quiz.question')} {quiz.index + 1} {t('room.quiz.of')} {quiz.total}
          </span>
        )}
      </div>
    </div>
  )
}
