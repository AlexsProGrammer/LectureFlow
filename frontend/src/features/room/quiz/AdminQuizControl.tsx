import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, Flag, SkipForward, Square, Timer, TimerOff, TimerReset } from 'lucide-react'
import { LIMITS, QUIZ_COUNTDOWN_PRESETS } from '@lectureflow/shared/limits'
import { AnswerBar } from '../../../components/AnswerBar'
import { NumberResults, ScaleResults, WordCloud } from '../../../components/Results'
import { answerKind } from '@lectureflow/shared/questionTypes'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { buttonClass } from '../../../components/ui/styles'
import { useRoomStore } from '../../../store/room'
import type { QuizView } from '../../../store/room/quiz'
import { confirm } from '../../../store/useConfirmStore'
import { forgetReadyQuiz, readReadyQuiz } from '../../../lib/readyQuiz'
import { Countdown } from './Countdown'
import { OpenTextFeed } from './OpenTextFeed'
import { Explanation, QuestionBody } from './QuestionBody'
import { QuizHeader } from './QuizHeader'
import { StartQuizDialog } from './StartQuizDialog'
import { useSecondsLeft } from './useSecondsLeft'

function EndButton() {
  const { t } = useTranslation()
  const endQuiz = useRoomStore((state) => state.endQuiz)
  const end = async () => {
    const message = t('room.quiz.endConfirm')
    if (await confirm({ message, confirmLabel: t('room.quiz.endQuiz'), danger: true })) await endQuiz()
  }
  return (
    <Button variant="danger" className="ml-auto" onClick={() => void end()}>
      <Square aria-hidden className="h-4 w-4" />
      {t('room.quiz.endQuiz')}
    </Button>
  )
}

function Question({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const participants = useRoomStore((state) => state.participants ?? 0)
  const { revealSolution, nextQuestion, startTimer, addTime, stopTimer, hideAnswer, setPresent } = useRoomStore.getState()
  const shownIds = useRoomStore((state) => state.present?.answerIds)
  const seconds = useSecondsLeft(quiz)
  const question = quiz.question!
  const open = question.type === 'open_text'
  const typed = answerKind(question.type) !== 'options'
  const texts = (quiz.openAnswers ?? []).map((answer) => answer.text)
  const last = quiz.index + 1 === quiz.total

  const [showAnswer, setShowAnswer] = useState(false)
  useEffect(() => {
    setShowAnswer(false)
  }, [question.id])
  const hasSecret =
    (quiz.solution?.correctOptionIds.length ?? 0) > 0 ||
    !!quiz.solution?.numeric ||
    !!quiz.solution?.explanation
  const solutionVisible = quiz.phase === 'revealed' || showAnswer

  return (
    <div className="flex h-full flex-col">
      <QuizHeader quiz={quiz}>
        <Countdown seconds={seconds} />
      </QuizHeader>

      <div tabIndex={0} className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-3xl space-y-6">
          <Card>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <QuestionBody question={question} number={quiz.index + 1} />
              </div>
              {quiz.phase === 'question' && hasSecret && (
                <Button
                  variant={showAnswer ? 'primary' : 'secondary'}
                  aria-pressed={showAnswer}
                  onClick={() => setShowAnswer((prev) => !prev)}
                  title={t('room.quiz.answerHiddenHint')}
                  className="shrink-0"
                >
                  {showAnswer ? <Eye aria-hidden className="h-4 w-4" /> : <EyeOff aria-hidden className="h-4 w-4" />}
                  <span className="hidden sm:inline">
                    {t(showAnswer ? 'room.quiz.hideSolution' : 'room.quiz.showSolution')}
                  </span>
                </Button>
              )}
            </div>
            {question.type === 'scale' && (
              <div className="mt-4">
                <ScaleResults scale={question.scale!} counts={quiz.counts ?? {}} answered={quiz.answered} />
              </div>
            )}
            {question.type === 'numeric' && (
              <div className="mt-4">
                <NumberResults answers={texts} numeric={solutionVisible ? quiz.solution?.numeric : null} />
              </div>
            )}
            {question.type === 'word_cloud' && (
              <div className="mt-4">
                <WordCloud controls answers={texts} />
              </div>
            )}
            {question.options.length > 0 && (
              <div className="mt-4 space-y-2">
                {question.options.map((option, i) => (
                  <AnswerBar
                    key={option.id}
                    letter={String.fromCharCode(65 + i)}
                    index={i}
                    text={option.text}
                    count={quiz.counts?.[option.id] ?? 0}
                    answered={quiz.answered}
                    correct={solutionVisible && !!quiz.solution?.correctOptionIds.includes(option.id)}
                  />
                ))}
              </div>
            )}
            <p className="mt-4 text-sm text-muted">
              {t('room.quiz.answeredOf', { answered: quiz.answered, participants: Math.max(participants, quiz.answered) })}
              {seconds === 0 && (
                <span className="ml-2 font-medium text-danger">
                  {t(quiz.autoReveal ? 'room.quiz.closing' : 'room.quiz.timeUp')}
                </span>
              )}
              {quiz.phase === 'question' && quiz.deadline !== null && quiz.autoReveal && seconds !== 0 && (
                <span className="ml-2 text-muted">{t('room.quiz.autoRevealHint')}</span>
              )}
            </p>
            {solutionVisible && <Explanation text={quiz.solution?.explanation} />}
          </Card>

          {typed && (
            <OpenTextFeed
              answers={quiz.openAnswers ?? []}
              shownIds={shownIds}
              // Releasing one also puts the quiz on the projector. Words and numbers go there with the solution.
              onShow={
                open
                  ? (id, shown) => void setPresent({ answer: { id, shown }, ...(shown ? { view: 'quiz' as const } : {}) })
                  : undefined
              }
              onHide={(id) => void hideAnswer(id)}
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            {quiz.phase === 'question' ? (
              quiz.deadline === null ? (
                <>
                  <Button variant="primary" onClick={() => void startTimer(QUIZ_COUNTDOWN_PRESETS[0], true)}>
                    <Timer aria-hidden className="h-4 w-4" />
                    {t('room.quiz.showResultCountdown', { seconds: QUIZ_COUNTDOWN_PRESETS[0] })}
                  </Button>
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('room.quiz.closeInLabel')}>
                    {QUIZ_COUNTDOWN_PRESETS.slice(1).map((secs) => (
                      <Button key={secs} onClick={() => void startTimer(secs, true)}>
                        {`${secs}s`}
                      </Button>
                    ))}
                  </div>
                  <Button onClick={() => void revealSolution()}>
                    <Eye aria-hidden className="h-4 w-4" />
                    {t('room.quiz.showResultsNow')}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="primary" onClick={() => void revealSolution()}>
                    <Eye aria-hidden className="h-4 w-4" />
                    {t('room.quiz.showResultsNow')}
                  </Button>
                  <Button onClick={() => void addTime()}>
                    <TimerReset aria-hidden className="h-4 w-4" />
                    {t('room.quiz.addTime', { seconds: LIMITS.quizAddSeconds })}
                  </Button>
                  <Button onClick={() => void stopTimer()}>
                    <TimerOff aria-hidden className="h-4 w-4" />
                    {t('room.quiz.stopTimer')}
                  </Button>
                </>
              )
            ) : (
              <Button variant="primary" onClick={() => void nextQuestion()}>
                {last ? <Flag aria-hidden className="h-4 w-4" /> : <SkipForward aria-hidden className="h-4 w-4" />}
                {t(last ? 'room.quiz.finish' : 'room.quiz.nextQuestion')}
              </Button>
            )}
            <EndButton />
          </div>
        </div>
      </div>
    </div>
  )
}

export function AdminQuizControl() {
  const { t } = useTranslation()
  const quiz = useRoomStore((state) => state.quiz)
  const saveResults = useRoomStore((state) => state.saveResults)
  const [choosing, setChoosing] = useState(false)
  const code = useRoomStore((state) => state.room?.code ?? '')
  const startQuiz = useRoomStore((state) => state.startQuiz)
  const [ready, setReady] = useState(() => readReadyQuiz(code))

  const startReady = async () => {
    if (!ready) return
    // Gone either way: a quiz that was deleted could never start.
    forgetReadyQuiz(code)
    setReady(null)
    await startQuiz(ready.id)
  }

  const dialog = choosing && <StartQuizDialog onClose={() => setChoosing(false)} />

  if (!quiz) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="text-center">
          <p className="mb-4 text-muted">{t('room.quiz.noActiveQuiz')}</p>
          <div className="flex flex-wrap justify-center gap-3">
            {ready && (
              <Button variant="primary" className="break-words" onClick={() => void startReady()}>
                {t('room.quiz.startReady', { title: ready.title })}
              </Button>
            )}
            <Button variant={ready ? 'secondary' : 'primary'} onClick={() => setChoosing(true)}>
              {t('room.quiz.start')}
            </Button>
          </div>
          {dialog}
        </div>
      </div>
    )
  }

  if (quiz.phase !== 'finished') return <Question quiz={quiz} />

  return (
    <div tabIndex={0} className="flex h-full justify-center overflow-auto p-4 sm:p-6">
      <Card className="my-auto w-full max-w-md text-center">
        <h2 className="text-2xl font-bold text-success">{t('room.quiz.quizEnded')}</h2>
        <p className="mt-2 break-words font-medium">{quiz.title}</p>
        <p className="text-muted">{t('room.quiz.questions', { count: quiz.total })}</p>
        {quiz.saved ? (
          <>
            <p className="mt-4 text-sm text-muted">{t('room.quiz.saved')}</p>
            {/* A new tab, so that the room stays open. */}
            <a href={`/admin/results/${quiz.runId}`} target="_blank" rel="noopener noreferrer" className={buttonClass('link')}>
              {t('room.quiz.viewResults')}
            </a>
          </>
        ) : (
          <div role="alert" className="mt-4 rounded-lg bg-danger-soft p-3 text-sm text-danger">
            <p>{t('errors.SAVE_FAILED')}</p>
            <Button className="mt-2" onClick={() => void saveResults()}>
              {t('common.retry')}
            </Button>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {quiz.saved && (
            <Button variant="primary" onClick={() => setChoosing(true)}>
              {t('room.quiz.startAnother')}
            </Button>
          )}
          <EndButton />
        </div>
        {dialog}
      </Card>
    </div>
  )
}
