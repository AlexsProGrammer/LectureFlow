import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, Flag, SkipForward, Square, TimerOff, TimerReset } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { useRoomStore } from '../../../store/room'
import type { QuizView } from '../../../store/room/quiz'
import { AnswerBar } from '../../../components/AnswerBar'
import { Countdown } from './Countdown'
import { OpenTextFeed } from './OpenTextFeed'
import { Explanation, QuestionBody } from './QuestionBody'
import { QuizHeader } from './QuizHeader'
import { useSecondsLeft } from './useSecondsLeft'

import { StartQuizModal } from './StartQuizModal'

const button = 'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition'
const primary = `${button} bg-indigo-600 text-white hover:bg-indigo-700`
const secondary = `${button} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`

function EndButton() {
  const { t } = useTranslation()
  const endQuiz = useRoomStore((state) => state.endQuiz)
  return (
    <button
      onClick={() => window.confirm(t('room.quiz.endConfirm')) && void endQuiz()}
      className={`${button} ml-auto border border-red-300 bg-white text-red-600 hover:bg-red-50`}
    >
      <Square className="h-4 w-4" />
      {t('room.quiz.endQuiz')}
    </button>
  )
}

function Question({ quiz }: { quiz: QuizView }) {
  const { t } = useTranslation()
  const participants = useRoomStore((state) => state.participants ?? 0)
  const { revealSolution, nextQuestion, addTime, stopTimer, hideAnswer } = useRoomStore.getState()
  const seconds = useSecondsLeft(quiz)
  const question = quiz.question!
  const open = question.type === 'open_text'
  const last = quiz.index + 1 === quiz.total

  return (
    <div className="flex h-full flex-col bg-gray-50">
      <QuizHeader quiz={quiz}>
        <Countdown seconds={seconds} />
      </QuizHeader>

      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="rounded-2xl bg-white p-6 shadow-sm">
            <QuestionBody question={question} />
            {!open && (
              <div className="mt-4 space-y-2">
                {question.options.map((option) => (
                  <AnswerBar
                    key={option.id}
                    text={option.text}
                    count={quiz.counts?.[option.id] ?? 0}
                    answered={quiz.answered}
                    correct={!!quiz.solution?.correctOptionIds.includes(option.id)}
                  />
                ))}
              </div>
            )}
            <p className="mt-4 text-sm text-gray-500">
              {t('room.quiz.answeredOf', { answered: quiz.answered, participants: Math.max(participants, quiz.answered) })}
              {seconds === 0 && <span className="ml-2 font-medium text-red-600">{t('room.quiz.timeUp')}</span>}
            </p>
            <Explanation text={quiz.solution?.explanation} />
          </div>

          {open && <OpenTextFeed answers={quiz.openAnswers ?? []} onHide={(id) => void hideAnswer(id)} />}

          <div className="flex flex-wrap gap-3">
            {quiz.phase === 'question' ? (
              <button onClick={() => void revealSolution()} className={primary}>
                <Eye className="h-4 w-4" />
                {t('room.quiz.revealSolution')}
              </button>
            ) : (
              <button onClick={() => void nextQuestion()} className={primary}>
                {last ? <Flag className="h-4 w-4" /> : <SkipForward className="h-4 w-4" />}
                {t(last ? 'room.quiz.finish' : 'room.quiz.nextQuestion')}
              </button>
            )}
            {quiz.phase === 'question' && quiz.deadline !== null && (
              <>
                <button onClick={() => void addTime()} className={secondary}>
                  <TimerReset className="h-4 w-4" />
                  {t('room.quiz.addTime', { seconds: LIMITS.quizAddSeconds })}
                </button>
                <button onClick={() => void stopTimer()} className={secondary}>
                  <TimerOff className="h-4 w-4" />
                  {t('room.quiz.stopTimer')}
                </button>
              </>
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
  const [showModal, setShowModal] = useState(false)

  const modal = <StartQuizModal open={showModal} onClose={() => setShowModal(false)} />

  if (!quiz) {
    return (
      <div className="flex h-full items-center justify-center bg-gray-50">
        <div className="text-center">
          <p className="mb-4 text-gray-500">{t('room.quiz.noActiveQuiz')}</p>
          <button onClick={() => setShowModal(true)} className={`${primary} mx-auto px-6 py-3`}>
            {t('room.quiz.start')}
          </button>
          {modal}
        </div>
      </div>
    )
  }

  if (quiz.phase !== 'finished') return <Question quiz={quiz} />

  return (
    <div className="flex h-full items-center justify-center overflow-auto bg-gray-50 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
        <h2 className="text-2xl font-bold text-green-700">{t('room.quiz.quizEnded')}</h2>
        <p className="mt-2 break-words font-medium text-gray-900">{quiz.title}</p>
        <p className="text-gray-600">{t('room.quiz.questions', { count: quiz.total })}</p>
        {quiz.saved ? (
          <>
            <p className="mt-4 text-sm text-gray-600">{t('room.quiz.saved')}</p>
            {/* A new tab, so that the room stays open. */}
            <a
              href={`/admin/results/${quiz.runId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-sm font-medium text-indigo-600 underline"
            >
              {t('room.quiz.viewResults')}
            </a>
          </>
        ) : (
          <div role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <p>{t('errors.SAVE_FAILED')}</p>
            <button onClick={() => void saveResults()} className={`${secondary} mx-auto mt-2`}>
              {t('common.retry')}
            </button>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {quiz.saved && (
            <button onClick={() => setShowModal(true)} className={primary}>
              {t('room.quiz.startAnother')}
            </button>
          )}
          <EndButton />
        </div>
        {modal}
      </div>
    </div>
  )
}
