import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle, MinusCircle, XCircle } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { useRoomStore } from '../../../store/room'
import type { Answer, QuizView } from '../../../store/room/quiz'
import { AnswerBar } from '../../../components/AnswerBar'
import { LazyRichText } from '../../../components/LazyRichText'
import { Countdown } from './Countdown'
import { OpenTextFeed } from './OpenTextFeed'
import { Explanation, QuestionBody } from './QuestionBody'
import { QuizHeader } from './QuizHeader'
import { useSecondsLeft } from './useSecondsLeft'

/** Several correct answers count only if the selection matches exactly. */
function isRight(answer: Answer | undefined, correct: string[]) {
  const chosen = answer?.optionIds ?? []
  return chosen.length === correct.length && correct.every((id) => chosen.includes(id))
}

const submitButton =
  'mt-4 rounded-lg bg-indigo-600 px-6 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50'

/** The phase `question`: choose, then confirm, so that a slip of the finger does not count. */
function Answering({ quiz, closed }: { quiz: QuizView; closed: boolean }) {
  const { t } = useTranslation()
  const submitAnswer = useRoomStore((state) => state.submitAnswer)
  const question = quiz.question!
  const mine = quiz.myAnswers[question.id]
  const [chosen, setChosen] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const locked = quiz.hasAnswered || closed || sending
  const several = question.type === 'multiple_choice'

  const submit = async (answer: Answer) => {
    setSending(true)
    await submitAnswer(question.id, answer)
    setSending(false)
  }

  if (question.type === 'open_text') {
    return (
      <div className="mt-6">
        <textarea
          value={quiz.hasAnswered ? (mine?.text ?? '') : draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('room.quiz.openTextPlaceholder')}
          aria-label={t('room.quiz.yourAnswer')}
          disabled={locked}
          maxLength={LIMITS.openAnswer}
          className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
          rows={4}
        />
        {!quiz.hasAnswered && (
          <button onClick={() => void submit({ text: draft.trim() })} disabled={locked || !draft.trim()} className={submitButton}>
            {t('room.quiz.submitAnswer')}
          </button>
        )}
      </div>
    )
  }

  const selected = quiz.hasAnswered ? (mine?.optionIds ?? []) : chosen
  return (
    <fieldset className="mt-6 space-y-3">
      <legend className="mb-2 text-sm text-gray-500">{several && t('room.quiz.several')}</legend>
      {question.options.map((option) => (
        <label
          key={option.id}
          className={`flex items-center gap-3 rounded-lg border-2 px-4 py-3 text-sm font-medium transition focus-within:ring-2 focus-within:ring-indigo-300 ${
            selected.includes(option.id) ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 bg-white text-gray-700'
          } ${locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-indigo-300'}`}
        >
          <input
            type={several ? 'checkbox' : 'radio'}
            name={question.id}
            checked={selected.includes(option.id)}
            disabled={locked}
            onChange={(e) =>
              setChosen(
                !several ? [option.id] : e.target.checked ? [...chosen, option.id] : chosen.filter((id) => id !== option.id),
              )
            }
            className="shrink-0 accent-indigo-600"
          />
          <span className="min-w-0">
            <LazyRichText text={option.text} inline />
          </span>
        </label>
      ))}
      {!quiz.hasAnswered && (
        <button onClick={() => void submit({ optionIds: chosen })} disabled={locked || !chosen.length} className={submitButton}>
          {t(several ? 'room.quiz.submitAnswer' : 'room.quiz.confirm')}
        </button>
      )}
    </fieldset>
  )
}

function Verdict({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const question = quiz.question!
  const mine = quiz.myAnswers[question.id]
  const correct = quiz.solution?.correctOptionIds ?? []
  const badge = 'mt-4 flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium'

  if (!quiz.hasAnswered) {
    return (
      <p className={`${badge} bg-gray-100 text-gray-600`}>
        <MinusCircle className="h-5 w-5" />
        {t('room.quiz.result.noAnswer')}
      </p>
    )
  }
  // Open-text and survey questions have no right answer. Without the stored answer nothing can be said.
  if (!correct.length || !mine) return <p className="mt-3 text-sm text-gray-500">{t('room.quiz.answerSent')}</p>
  return isRight(mine, correct) ? (
    <p className={`${badge} bg-green-100 text-green-700`}>
      <CheckCircle className="h-5 w-5" />
      {t('room.quiz.result.correct')}
    </p>
  ) : (
    <p className={`${badge} bg-red-100 text-red-700`}>
      <XCircle className="h-5 w-5" />
      {t('room.quiz.result.incorrect')}
    </p>
  )
}

/** The phase `revealed`: the solution, the distribution and what one chose. */
function Revealed({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const question = quiz.question!
  const mine = quiz.myAnswers[question.id]
  const correct = quiz.solution?.correctOptionIds ?? []

  const note = (id: string) => {
    const chosen = mine?.optionIds?.includes(id)
    const right = correct.includes(id)
    const tag = 'rounded px-2 py-0.5 text-xs font-medium'
    return (
      <>
        {chosen && <span className={`${tag} bg-indigo-100 text-indigo-700`}>{t('room.quiz.yourAnswer')}</span>}
        {chosen && correct.length > 0 && !right && <span className={`${tag} bg-red-100 text-red-700`}>{t('room.quiz.wrong')}</span>}
        {!chosen && right && mine && <span className={`${tag} bg-amber-100 text-amber-800`}>{t('room.quiz.missed')}</span>}
      </>
    )
  }

  return (
    <>
      {question.type !== 'open_text' && (
        <div className="mt-6 space-y-2">
          {question.options.map((option) => (
            <AnswerBar
              key={option.id}
              text={option.text}
              count={quiz.counts?.[option.id] ?? 0}
              answered={quiz.answered}
              correct={correct.includes(option.id)}
              note={note(option.id)}
            />
          ))}
        </div>
      )}
      {question.type === 'open_text' && mine?.text && (
        <p className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-indigo-50 px-4 py-2 text-sm text-gray-800">
          <span className="block text-xs font-medium text-indigo-700">{t('room.quiz.yourAnswer')}</span>
          {mine.text}
        </p>
      )}
      <Verdict quiz={quiz} />
      <Explanation text={quiz.solution?.explanation} />
    </>
  )
}

function Summary({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const graded = (quiz.summary ?? []).filter((question) => question.correctOptionIds.length > 0)
  const right = graded.filter((question) => isRight(quiz.myAnswers[question.questionId], question.correctOptionIds))
  return (
    <div className="flex h-full items-center justify-center bg-gradient-to-br from-green-50 to-emerald-100 p-6">
      <div className="rounded-2xl bg-white p-8 text-center shadow-xl">
        <h2 className="text-2xl font-bold text-green-700">{t('room.quiz.quizEnded')}</h2>
        <p className="mt-2 text-gray-600">{t('room.quiz.finished')}</p>
        {graded.length > 0 && (
          <p className="mt-4 font-medium text-gray-900">
            {t('room.quiz.score', { correct: right.length, total: graded.length })}
          </p>
        )}
      </div>
    </div>
  )
}

function Question({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const seconds = useSecondsLeft(quiz)
  const question = quiz.question!
  const timeUp = seconds === 0

  return (
    <div className="flex h-full flex-col bg-gray-50">
      <QuizHeader quiz={quiz}>
        <Countdown seconds={seconds} />
      </QuizHeader>
      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="rounded-2xl bg-white p-6 shadow-sm">
            <QuestionBody question={question} />
            {quiz.phase === 'question' ? (
              <>
                {/* Keyed, so that the selection does not carry over to the next question. */}
                <Answering key={question.id} quiz={quiz} closed={timeUp} />
                <p aria-live="polite" className="mt-3 text-sm text-gray-500">
                  {quiz.hasAnswered ? t('room.quiz.answerSent') : timeUp && t('room.quiz.timeUp')}
                </p>
              </>
            ) : (
              <Revealed quiz={quiz} />
            )}
          </div>
          {quiz.phase === 'revealed' && question.type === 'open_text' && <OpenTextFeed answers={quiz.openAnswers ?? []} />}
        </div>
      </div>
    </div>
  )
}

export function StudentQuizView() {
  const { t } = useTranslation()
  const quiz = useRoomStore((state) => state.quiz)

  if (!quiz) {
    return (
      <div className="flex h-full items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="rounded-2xl bg-white p-8 text-center shadow-xl">
          <p className="text-lg font-medium text-gray-600">{t('room.quiz.waiting')}</p>
        </div>
      </div>
    )
  }
  return quiz.phase === 'finished' ? <Summary quiz={quiz} /> : <Question quiz={quiz} />
}
