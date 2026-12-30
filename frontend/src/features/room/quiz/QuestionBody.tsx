import { useTranslation } from 'react-i18next'
import { LazyRichText } from '../../../components/LazyRichText'
import type { QuizQuestion } from '../types'

/** Text and image of a question, the same for host and participants. */
export function QuestionBody({ question }: { question: QuizQuestion }) {
  const { t } = useTranslation()
  return (
    <>
      <div className="text-lg font-medium text-gray-900">
        <LazyRichText text={question.content} />
      </div>
      {question.media && (
        <img
          src={question.media.url}
          width={question.media.width}
          height={question.media.height}
          alt={t('room.quiz.image')}
          className="mt-4 h-auto max-h-64 w-auto max-w-full rounded-lg border border-gray-200"
        />
      )}
    </>
  )
}

export function Explanation({ text }: { text: string | null | undefined }) {
  if (!text) return null
  return (
    <div className="mt-4 rounded-lg bg-blue-50 px-4 py-3 text-sm text-gray-800">
      <LazyRichText text={text} />
    </div>
  )
}
