import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Navigate, useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CenteredPage } from '../../components/CenteredPage'
import { SkipLink } from '../../components/SkipLink'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/States'
import { Tabs } from '../../components/ui/Tabs'
import { tabPanelProps } from '../../components/ui/styles'
import { takeHostKey } from '../../lib/storage'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useTitle } from '../../lib/useTitle'
import { useRoomStore } from '../../store/room'
import { useAuthStore } from '../../store/useAuthStore'
import { useConfigStore } from '../../store/useConfigStore'
import { Chatwall } from './Chatwall'
import { CopyHostLink } from './CopyHostLink'
import { PollBoard } from './PollBoard'
import { PulseButtons } from './Pulse'
import { RoomMenu } from './RoomMenu'
import { StudentQuizView } from './quiz/StudentQuizView'

// Only hosts need these.
const AdminQuizControl = lazy(async () => ({ default: (await import('./quiz/AdminQuizControl')).AdminQuizControl }))
const CreatePoll = lazy(async () => ({ default: (await import('./CreatePoll')).CreatePoll }))
const PresenterBar = lazy(async () => ({ default: (await import('./PresenterBar')).PresenterBar }))
const PulseBars = lazy(async () => ({ default: (await import('./Pulse')).PulseBars }))

type Tab = 'chatwall' | 'quiz'
const GROUP = 'room'

/** Host and participants of a room that is open. */
function Room({ code }: { code: string }) {
  const { t } = useTranslation()
  const status = useRoomStore((state) => state.status)
  const room = useRoomStore((state) => state.room)
  const participants = useRoomStore((state) => state.participants)
  const quiz = useRoomStore((state) => state.quiz)
  const messages = useRoomStore((state) => state.messages)
  const isHost = useRoomStore((state) => state.isHost)
  const features = useRoomStore((state) => state.features)
  const user = useAuthStore((state) => state.user)
  const authReady = useAuthStore((state) => state.status !== 'loading')
  const roomJoin = useConfigStore((state) => state.roomJoin)
  const wide = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<Tab>('chatwall')
  const [quizNotice, setQuizNotice] = useState(false)
  /** Creation time of the newest message that was on screen. */
  const [readUpTo, setReadUpTo] = useState(0)
  const chatPanel = useRef<HTMLDivElement>(null)
  const seenRun = useRef<string>()

  // Somebody who hosts without being logged in does so with the key.
  const guestHost = isHost && authReady && !user
  // Both side by side for a host with enough room.
  const sections: Tab[] = [
    ...(features.chat || features.polls ? (['chatwall'] as const) : []),
    ...(features.quiz ? (['quiz'] as const) : []),
  ]
  // The chosen one may just have been switched off.
  const active = sections.includes(tab) ? tab : sections[0]
  const split = wide && isHost && !guestHost && sections.length === 2
  const chatShown = split || active === 'chatwall'

  useEffect(() => {
    if (chatShown) setReadUpTo(messages.reduce((newest, m) => Math.max(newest, m.createdAt), 0))
  }, [chatShown, messages])
  const unread = chatShown ? 0 : messages.filter((m) => m.createdAt > readUpTo && !m.isMine).length

  // A quiz that starts takes participants to it, unless that would interrupt their typing.
  const runId = quiz?.runId
  useEffect(() => {
    if (!runId || isHost || !features.quiz || seenRun.current === runId) return
    seenRun.current = runId
    const drafts = chatPanel.current?.querySelectorAll('textarea') ?? []
    if ([...drafts].some((field) => field.value.trim())) setQuizNotice(true)
    else setTab('quiz')
  }, [runId, isHost, features.quiz])

  const quizRunning = !!quiz && quiz.phase !== 'finished'
  const showTab = (next: Tab) => {
    setTab(next)
    if (next === 'quiz') setQuizNotice(false)
  }

  const panel = (id: Tab, label: string) => ({
    ...(split || sections.length < 2 ? { role: 'region', 'aria-label': label } : tabPanelProps(GROUP, id)),
    hidden: !split && active !== id,
  })

  const chatLabel = t(features.chat ? 'room.tabs.chatwall' : 'room.tabs.polls')

  return (
    <div className="flex h-dvh flex-col bg-canvas">
      <SkipLink />
      {status === 'reconnecting' && (
        <div role="alert" className="bg-warning-soft px-4 py-2 text-center text-sm text-warning">
          {t('room.reconnecting')}
        </div>
      )}
      <header className="flex shrink-0 items-center gap-2 border-b border-line bg-surface py-1 pl-3 pr-1">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold sm:text-lg">
            {room?.name || t('room.title')} — {code.toUpperCase()}
          </h1>
          <p className="flex items-center gap-2 text-xs text-muted">
            <span className="flex items-center gap-1">
              <span aria-hidden className={`h-2 w-2 rounded-full ${status === 'joined' ? 'bg-green-600' : 'bg-amber-600'}`} />
              {t(status === 'joined' ? 'room.state.connected' : 'room.state.offline')}
            </span>
            {isHost && participants !== null && <span>{t('room.participants', { count: participants })}</span>}
          </p>
        </div>
        {guestHost && <CopyHostLink code={code} />}
        {isHost && !quiz && features.polls && (
          <Suspense fallback={null}>
            <CreatePoll />
          </Suspense>
        )}
        <RoomMenu code={code} />
      </header>

      {isHost && (
        <Suspense fallback={null}>
          <PresenterBar code={room?.code ?? code} />
        </Suspense>
      )}

      {features.pulse &&
        (isHost ? (
          <Suspense fallback={null}>
            <PulseBars />
          </Suspense>
        ) : (
          sections.length > 0 && <PulseButtons />
        ))}

      {!isHost && roomJoin === 'users' && (
        <p className="bg-primary-soft px-4 py-1 text-xs text-primary-text">{t('room.memberNotice')}</p>
      )}

      {!split && sections.length === 2 && (
        <Tabs
          group={GROUP}
          label={t('room.tabs.label')}
          active={active}
          onChange={showTab}
          tabs={[
            {
              id: 'chatwall',
              label: chatLabel,
              badge: unread > 0 && (
                <Badge tone="primary">
                  <span aria-hidden>{unread > 99 ? '99+' : unread}</span>
                  <span className="sr-only">{t('room.tabs.unread', { count: unread })}</span>
                </Badge>
              ),
            },
            {
              id: 'quiz',
              label: t('room.tabs.quiz'),
              badge: quizRunning && (
                <>
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-primary" />
                  <span className="sr-only">{t('room.tabs.quizRunning')}</span>
                </>
              ),
            },
          ]}
        />
      )}

      {quizNotice && active === 'chatwall' && features.quiz && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-3 bg-primary-soft px-4 py-2 text-sm">
          {t('room.quiz.started')}
          <Button variant="primary" onClick={() => showTab('quiz')}>
            {t('room.quiz.goTo')}
          </Button>
        </div>
      )}

      {/* Both stay in the page, so that nothing typed or chosen is lost. */}
      <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 overflow-y-auto">
        {sections.includes('chatwall') && (
          <div ref={chatPanel} {...panel('chatwall', chatLabel)} className="min-w-0 flex-1">
            <div className="flex h-full flex-col">
              {features.polls && <PollBoard fill={!features.chat} />}
              {features.chat && <Chatwall />}
            </div>
          </div>
        )}
        {sections.includes('quiz') && (
          <div {...panel('quiz', t('room.tabs.quiz'))} className={`min-w-0 flex-1 ${split ? 'border-l border-line' : ''}`}>
            {guestHost ? (
              <p className="p-8 text-center text-muted">{t('guest.needsAccount')}</p>
            ) : isHost ? (
              <Suspense fallback={<Spinner />}>
                <AdminQuizControl />
              </Suspense>
            ) : (
              <StudentQuizView />
            )}
          </div>
        )}
        {sections.length === 0 &&
          (!isHost && features.pulse ? (
            <PulseButtons large />
          ) : (
            <p className="m-auto p-8 text-center text-muted">{t(isHost ? 'room.features.noneHost' : 'room.features.none')}</p>
          ))}
      </main>
    </div>
  )
}

export function LiveRoomPage() {
  const { code } = useParams<{ code: string }>()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const connectToRoom = useRoomStore((state) => state.connectToRoom)
  const disconnect = useRoomStore((state) => state.disconnect)
  const status = useRoomStore((state) => state.status)
  useTitle(code?.toUpperCase())

  useEffect(() => {
    if (!code) {
      navigate('/', { replace: true })
      return
    }

    takeHostKey(code)
    connectToRoom(code)

    return () => {
      disconnect()
    }
  }, [code, connectToRoom, disconnect, navigate])

  if (status === 'loginRequired') {
    return <Navigate to={`/admin/login?next=${encodeURIComponent(`/room/${code}`)}`} replace />
  }

  // A mistyped code leads back to where it can be corrected.
  if (status === 'notFound') return <Navigate to="/" replace state={{ unknownCode: code }} />

  if (status === 'full' || status === 'closed') {
    const text = { full: 'room.full', closed: 'room.closed' }[status]
    return (
      <CenteredPage>
        <h1 role={status === 'full' ? 'status' : undefined} className="text-center text-xl font-bold">
          {t(text)}
        </h1>
        <Button variant="primary" className="w-full" onClick={() => navigate('/', { replace: true })}>
          {t('account.home')}
        </Button>
      </CenteredPage>
    )
  }

  if (status === 'connecting' || !code) {
    return (
      <CenteredPage>
        <Spinner label={t('room.connecting')} />
      </CenteredPage>
    )
  }

  // Keyed: tabs and unread marks belong to one room.
  return <Room key={code} code={code} />
}
