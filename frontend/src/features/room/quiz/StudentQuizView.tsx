import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle, MinusCircle, XCircle } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { useRoomStore } from '../../../store/room'
import type { Answer, QuizView } from '../../../store/room/quiz'
import { AnswerBar } from '../../../components/AnswerBar'
import { LazyRichText } from '../../../components/LazyRichText'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { controlClass } from '../../../components/ui/styles'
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
          className={controlClass}
          rows={4}
        />
        {!quiz.hasAnswered && (
          <Button variant="primary" className="mt-4" onClick={() => void submit({ text: draft.trim() })} disabled={locked || !draft.trim()}>
            {t('room.quiz.submitAnswer')}
          </Button>
        )}
      </div>
    )
  }

  const selected = quiz.hasAnswered ? (mine?.optionIds ?? []) : chosen
  return (
    <fieldset className="mt-6 space-y-3">
      <legend className={several ? 'mb-2 text-sm text-muted' : 'sr-only'}>
        {t(several ? 'room.quiz.several' : 'room.quiz.options')}
      </legend>
      {question.options.map((option) => (
        <label
          key={option.id}
          className={`flex min-h-11 items-center gap-3 rounded-lg border-2 px-4 py-3 text-sm font-medium transition ${
            selected.includes(option.id) ? 'border-primary-text bg-primary-soft text-primary-text' : 'border-line'
          } ${locked ? 'cursor-not-allowed' : 'cursor-pointer hover:border-primary-text'}`}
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
            className="h-5 w-5 shrink-0 accent-indigo-600"
          />
          <span className="min-w-0">
            <LazyRichText text={option.text} inline />
          </span>
        </label>
      ))}
      {!quiz.hasAnswered && (
        <Button variant="primary" onClick={() => void submit({ optionIds: chosen })} disabled={locked || !chosen.length}>
          {t(several ? 'room.quiz.submitAnswer' : 'room.quiz.confirm')}
        </Button>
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
      <p className={`${badge} bg-subtle text-fg-soft`}>
        <MinusCircle aria-hidden className="h-5 w-5" />
        {t('room.quiz.result.noAnswer')}
      </p>
    )
  }
  // Open-text and survey questions have no right answer. Without the stored answer nothing can be said.
  if (!correct.length || !mine) return <p className="mt-3 text-sm text-muted">{t('room.quiz.answerSent')}</p>
  return isRight(mine, correct) ? (
    <p className={`${badge} bg-success-soft text-success`}>
      <CheckCircle aria-hidden className="h-5 w-5" />
      {t('room.quiz.result.correct')}
    </p>
  ) : (
    <p className={`${badge} bg-danger-soft text-danger`}>
      <XCircle aria-hidden className="h-5 w-5" />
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
    return (
      <>
        {chosen && <Badge tone="primary">{t('room.quiz.yourAnswer')}</Badge>}
        {chosen && correct.length > 0 && !right && (
          <Badge tone="danger">
            <XCircle aria-hidden className="h-3 w-3" />
            {t('room.quiz.wrong')}
          </Badge>
        )}
        {!chosen && right && mine && <Badge tone="warning">{t('room.quiz.missed')}</Badge>}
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
        <p className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-primary-soft px-4 py-2 text-sm">
          <span className="block text-xs font-medium text-primary-text">{t('room.quiz.yourAnswer')}</span>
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
    <div className="flex h-full items-center justify-center p-4">
      <Card className="text-center">
        <h2 className="text-2xl font-bold text-success">{t('room.quiz.quizEnded')}</h2>
        <p className="mt-2 text-muted">{t('room.quiz.finished')}</p>
        {graded.length > 0 && (
          <p className="mt-4 font-medium">{t('room.quiz.score', { correct: right.length, count: graded.length })}</p>
        )}
      </Card>
    </div>
  )
}

function Question({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const seconds = useSecondsLeft(quiz)
  const question = quiz.question!
  const timeUp = seconds === 0

  return (
    <div className="flex h-full flex-col">
      <QuizHeader quiz={quiz}>
        <Countdown seconds={seconds} />
      </QuizHeader>
      <div tabIndex={0} className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-2xl space-y-6">
          <Card>
            <QuestionBody question={question} number={quiz.index + 1} />
            {quiz.phase === 'question' ? (
              <>
                {/* Keyed, so that the selection does not carry over to the next question. */}
                <Answering key={question.id} quiz={quiz} closed={timeUp} />
                <p aria-live="polite" className="mt-3 text-sm text-muted">
                  {quiz.hasAnswered && t('room.quiz.answerSent')}
                </p>
                {/* The countdown announces this itself. */}
                {!quiz.hasAnswered && timeUp && <p className="text-sm text-muted">{t('room.quiz.timeUp')}</p>}
              </>
            ) : (
              <Revealed quiz={quiz} />
            )}
          </Card>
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
      <div className="flex h-full items-center justify-center p-4">
        <p className="text-center text-lg font-medium text-muted">{t('room.quiz.waiting')}</p>
      </div>
    )
  }
  return quiz.phase === 'finished' ? <Summary quiz={quiz} /> : <Question quiz={quiz} />
}
