import { useTranslation } from 'react-i18next'
import { EyeOff } from 'lucide-react'
import { groupAnswers } from '@lectureflow/shared/quiz'
import type { OpenAnswer } from '@lectureflow/shared/events'

/** Open answers, identical ones together. `onHide` is for the host. */
export function OpenTextFeed({ answers, onHide }: { answers: OpenAnswer[]; onHide?: (answerId: string) => void }) {
  const { t } = useTranslation()
  return (
    <div className="rounded-2xl bg-white p-6 shadow-sm">
      <h3 className="mb-3 text-sm font-semibold text-gray-700">{t('room.quiz.liveAnswers')}</h3>
      {answers.length === 0 && <p className="text-sm text-gray-400">{t('room.quiz.noAnswersYet')}</p>}
      <ul className="max-h-96 space-y-2 overflow-auto">
        {groupAnswers(answers, (answer) => answer.text).map(({ first, text, count }) => (
          <li
            key={first.id}
            className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-700"
          >
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{text}</span>
            {count > 1 && <span className="shrink-0 text-xs font-semibold text-gray-500">{t('room.quiz.times', { count })}</span>}
            {onHide && (
              <button
                onClick={() => onHide(first.id)}
                aria-label={t('room.quiz.hideAnswer', { answer: text })}
                className="flex shrink-0 items-center gap-1 text-xs text-gray-500 hover:text-red-600"
              >
                <EyeOff className="h-3.5 w-3.5" />
                {t('room.quiz.hide')}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
