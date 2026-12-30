import { useTranslation } from 'react-i18next'
import { LazyRichText } from '../../../components/LazyRichText'
import type { QuizQuestion } from '../types'

/** Text and image of a question, the same for host and participants. */
export function QuestionBody({ question, number }: { question: QuizQuestion; number: number }) {
  const { t } = useTranslation()
  return (
    <>
      <div className="text-lg font-medium">
        <LazyRichText text={question.content} />
      </div>
      {question.media && (
        <img
          src={question.media.url}
          width={question.media.width}
          height={question.media.height}
          alt={question.imageAlt || t('room.quiz.imageOf', { number })}
          className="mt-4 h-auto max-h-64 w-auto max-w-full rounded-lg border border-line"
        />
      )}
    </>
  )
}

export function Explanation({ text }: { text: string | null | undefined }) {
  if (!text) return null
  return (
    <div className="mt-4 rounded-lg bg-primary-soft px-4 py-3 text-sm">
      <LazyRichText text={text} />
    </div>
  )
}
