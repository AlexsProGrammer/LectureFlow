import { useTranslation } from 'react-i18next'
import { CheckCircle, MinusCircle, XCircle } from 'lucide-react'
import { isCorrect, isGraded } from '@lectureflow/shared/questionTypes'
import { useRoomStore } from '../../../store/room'
import type { QuizView } from '../../../store/room/quiz'
import { AnswerBar } from '../../../components/AnswerBar'
import { NumberResults, ScaleResults, WordCloud } from '../../../components/Results'
import { Badge } from '../../../components/ui/Badge'
import { Card } from '../../../components/ui/Card'
import { Answering } from './Answering'
import { Countdown } from './Countdown'
import { OpenTextFeed } from './OpenTextFeed'
import { Explanation, QuestionBody } from './QuestionBody'
import { QuizHeader } from './QuizHeader'
import { ownOrder } from './shuffled'
import { useSecondsLeft } from './useSecondsLeft'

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
  const graded = { type: question.type, correctOptionIds: correct, numeric: quiz.solution?.numeric }
  // Some questions have no right answer. Without the stored answer nothing can be said.
  if (!isGraded(graded) || !mine) return <p className="mt-3 text-sm text-muted">{t('room.quiz.answerSent')}</p>
  return isCorrect(graded, mine) ? (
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
      {question.options.length > 0 && (
        <div className="mt-6 space-y-2">
          {ownOrder(quiz).map((option, i) => (
            <AnswerBar
              key={option.id}
              letter={String.fromCharCode(65 + i)}
              index={i}
              animate
              text={option.text}
              count={quiz.counts?.[option.id] ?? 0}
              answered={quiz.answered}
              correct={correct.includes(option.id)}
              note={note(option.id)}
            />
          ))}
        </div>
      )}
      <div className="mt-6">
        {question.type === 'scale' && (
          <ScaleResults scale={question.scale!} counts={quiz.counts ?? {}} answered={quiz.answered} />
        )}
        {question.type === 'numeric' && (
          <NumberResults answers={(quiz.openAnswers ?? []).map((a) => a.text)} numeric={quiz.solution?.numeric} />
        )}
        {question.type === 'word_cloud' && <WordCloud controls answers={(quiz.openAnswers ?? []).map((a) => a.text)} />}
      </div>
      {mine && !question.options.length && !mine.text && (
        <p className="mt-4 break-words rounded-lg bg-primary-soft px-4 py-2 text-sm">
          <span className="block text-xs font-medium text-primary-text">{t('room.quiz.yourAnswer')}</span>
          {mine.words?.join(', ') ?? mine.optionIds?.join(', ') ?? mine.number}
        </p>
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
  const graded = (quiz.summary ?? []).filter(isGraded)
  const right = graded.filter((question) => isCorrect(question, quiz.myAnswers[question.questionId]))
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
                {!quiz.hasAnswered && timeUp && (
                  <p className="text-sm text-muted">
                    {t(quiz.autoReveal ? 'room.quiz.closing' : 'room.quiz.timeUp')}
                  </p>
                )}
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
