/**
 * The window for the projector. It shows what the host chose and nothing else,
 * and it gets no more from the server than a participant would.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { Clock, Maximize } from 'lucide-react'
import { CenteredPage } from '../../components/CenteredPage'
import { Button, IconButton } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/States'
import { groupCode } from '../../lib/roomCode'
import { takeHostKey } from '../../lib/storage'
import { useTitle } from '../../lib/useTitle'
import { useRoomStore } from '../../store/room'
import { useConfigStore } from '../../store/useConfigStore'
import { CountdownBar } from '../room/quiz/Countdown'
import { useCountdownProgress } from '../room/quiz/useSecondsLeft'
import { Fit } from './Fit'
import { openQuestions } from './openQuestions'
import { ChatOnScreen, JoinView, PollEmptyOnScreen, PollOnScreen, QuizEmptyOnScreen, QuizOnScreen } from './views'

/** Keeps the display on, where the browser can. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let gone = false
    const request = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock?.request('screen').then(
        (sentinel) => {
          if (gone) void sentinel.release()
          else lock = sentinel
        },
        () => {},
      )
    }
    request()
    // The browser gives the lock up whenever the window is hidden.
    document.addEventListener('visibilitychange', request)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [])
}

function useFullscreen() {
  const [active, setActive] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const changed = () => setActive(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  return active
}

function QuizStatus() {
  const { t } = useTranslation()
  const quiz = useRoomStore((state) => state.quiz)!
  const { seconds, progress } = useCountdownProgress(quiz)
  return (
    <div className="shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-x-[2vmin] px-[3vmin] py-[1.6vmin] text-[3vmin] text-muted">
        <span>{t('room.quiz.questionOf', { number: quiz.index + 1, total: quiz.total })}</span>
        {seconds !== null && (
          <span
            role="timer"
            aria-label={t('room.quiz.timeLeft')}
            className={`flex items-center gap-[1vmin] text-[5vmin] font-bold tabular-nums ${
              seconds <= 10 ? 'text-danger' : 'text-fg'
            } ${seconds > 0 && seconds <= 5 ? 'animate-pulse' : ''}`}
          >
            <Clock aria-hidden className="h-[5vmin] w-[5vmin]" />
            {seconds === 0 && quiz.autoReveal ? (
              <span className="text-[3vmin] font-semibold">{t('room.quiz.closing')}</span>
            ) : (
              <>
                {Math.floor(seconds / 60)}
                {':'}
                {String(seconds % 60).padStart(2, '0')}
              </>
            )}
          </span>
        )}
        <span>{t('present.answered', { count: quiz.answered })}</span>
      </div>
      {quiz.phase === 'question' && <CountdownBar seconds={seconds} progress={progress} tall />}
    </div>
  )
}

function Screen({ code }: { code: string }) {
  const { t } = useTranslation()
  const status = useRoomStore((state) => state.status)
  const present = useRoomStore((state) => state.present)
  const quiz = useRoomStore((state) => state.quiz)
  const polls = useRoomStore((state) => state.polls)
  const messages = useRoomStore((state) => state.messages)
  const participants = useRoomStore((state) => state.participants)
  const features = useRoomStore((state) => state.features)
  const fullscreen = useFullscreen()
  useWakeLock()

  if (!present) return null
  const { view, zoom } = present
  const poll =
    polls.find((p) => p.id === present.pollId) ?? [...polls].reverse().find((p) => !p.closed) ?? polls[polls.length - 1]
  const picked = messages.find((m) => m.id === present.messageId && !m.removed)
  // Fall back to join only when the feature itself is disabled.
  // When a feature is enabled but empty, stay on its view with a clear empty state.
  const disabled =
    (view === 'quiz' && !features.quiz) ||
    (view === 'poll' && !features.polls) ||
    (view === 'chat' && !features.chat)
  const shown = disabled ? 'join' : view
  const beside =
    features.chat && present.showChat && shown !== 'chat' && shown !== 'blank' ? openQuestions(messages).slice(0, 3) : []

  return (
    <div className="presenter flex h-dvh w-full flex-col overflow-hidden bg-canvas text-fg">
      {status === 'reconnecting' && (
        <p role="alert" className="shrink-0 bg-warning-soft py-1 text-center text-warning">
          {t('room.reconnecting')}
        </p>
      )}
      {shown === 'quiz' && quiz?.question && <QuizStatus />}
      <main data-view={shown} className="flex min-h-0 flex-1 gap-[3vmin] p-[3vmin]">
        <Fit zoom={zoom} className="flex-1">
          {shown === 'join' && <JoinView code={code} participants={participants} />}
          {shown === 'quiz' && (quiz ? <QuizOnScreen quiz={quiz} /> : <QuizEmptyOnScreen />)}
          {shown === 'poll' && (poll ? <PollOnScreen poll={poll} /> : <PollEmptyOnScreen />)}
          {shown === 'chat' && <ChatOnScreen messages={messages} picked={picked} />}
        </Fit>
        {beside.length > 0 && (
          <Fit zoom={zoom} scale={0.7} className="w-1/4 border-l border-line pl-[2vmin]">
            <ul className="space-y-[0.5em]">
              {beside.map((question) => (
                <li key={question.id} className="whitespace-pre-wrap rounded-[0.4em] bg-surface px-[0.5em] py-[0.3em]">
                  {question.text}
                </li>
              ))}
            </ul>
          </Fit>
        )}
      </main>
      {/* For late arrivals, whatever is shown. */}
      <footer className="flex shrink-0 items-center justify-center gap-[3vmin] border-t border-line bg-surface px-2 py-[0.5vmin] text-[2.6vmin]">
        <span>{window.location.host}</span>
        <span className="font-mono font-bold tracking-wider text-primary-text">{groupCode(code)}</span>
        {!fullscreen && document.fullscreenEnabled && (
          <IconButton label={t('present.fullscreen')} onClick={() => void document.documentElement.requestFullscreen()}>
            <Maximize aria-hidden size={18} />
          </IconButton>
        )}
      </footer>
    </div>
  )
}

export function PresenterPage() {
  const { code = '' } = useParams<{ code: string }>()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const connectToRoom = useRoomStore((state) => state.connectToRoom)
  const disconnect = useRoomStore((state) => state.disconnect)
  const status = useRoomStore((state) => state.status)
  const room = useRoomStore((state) => state.room)
  const loginEnabled = useConfigStore((state) => state.loginEnabled)
  useTitle(code.toUpperCase())

  useEffect(() => {
    takeHostKey(code)
    connectToRoom(code, 'presenter')
    return () => disconnect()
  }, [code, connectToRoom, disconnect])

  if (status === 'loginRequired' && loginEnabled) {
    return <Navigate to={`/admin/login?next=${encodeURIComponent(`/room/${code}/present`)}`} replace />
  }

  if (status === 'denied' || status === 'loginRequired' || status === 'notFound' || status === 'closed') {
    const text = { denied: 'present.denied', loginRequired: 'present.denied', notFound: 'room.notFound', closed: 'room.closed' }
    return (
      <CenteredPage>
        <h1 className="text-center text-xl font-bold">{t(text[status])}</h1>
        <Button variant="primary" className="w-full" onClick={() => navigate('/', { replace: true })}>
          {t('account.home')}
        </Button>
      </CenteredPage>
    )
  }

  if (!room) {
    return (
      <CenteredPage>
        <Spinner label={t('room.connecting')} />
      </CenteredPage>
    )
  }

  return <Screen code={room.code} />
}
