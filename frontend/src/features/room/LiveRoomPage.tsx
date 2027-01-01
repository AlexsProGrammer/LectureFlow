import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Navigate, useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PanelRightClose, PanelRightOpen } from 'lucide-react'
import { CenteredPage } from '../../components/CenteredPage'
import { SkipLink } from '../../components/SkipLink'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/States'
import { Tabs } from '../../components/ui/Tabs'
import { tabPanelProps } from '../../components/ui/styles'
import {
  clearRoomDrafts,
  readDraft,
  readHostQuizCollapsed,
  readSeenPollId,
  readSeenQuizRun,
  saveHostQuizCollapsed,
  saveSeenPollId,
  saveSeenQuizRun,
  takeHostKey,
} from '../../lib/storage'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useTitle } from '../../lib/useTitle'
import { useRoomStore } from '../../store/room'
import { useAuthStore } from '../../store/useAuthStore'
import { useConfigStore } from '../../store/useConfigStore'
import { useToastStore } from '../../store/useToastStore'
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

type Tab = 'chatwall' | 'polls' | 'quiz'
type RightPane = 'quiz' | 'polls'
const GROUP = 'room'

/** Host and participants of a room that is open. */
function Room({ code }: { code: string }) {
  const { t } = useTranslation()
  const status = useRoomStore((state) => state.status)
  const room = useRoomStore((state) => state.room)
  const participants = useRoomStore((state) => state.participants)
  const quiz = useRoomStore((state) => state.quiz)
  const polls = useRoomStore((state) => state.polls)
  const messages = useRoomStore((state) => state.messages)
  const isHost = useRoomStore((state) => state.isHost)
  const features = useRoomStore((state) => state.features)
  const user = useAuthStore((state) => state.user)
  const authReady = useAuthStore((state) => state.status !== 'loading')
  const roomJoin = useConfigStore((state) => state.roomJoin)
  const wide = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<Tab>('chatwall')
  const [rightPane, setRightPane] = useState<RightPane>('quiz')
  const [rightCollapsed, setRightCollapsed] = useState(readHostQuizCollapsed)
  /** Creation time of the newest message that was on screen. */
  const [readUpTo, setReadUpTo] = useState(0)
  const chatPanel = useRef<HTMLDivElement>(null)
  const seenRun = useRef<string | null>(readSeenQuizRun(code))
  const seenPoll = useRef<string | null>(readSeenPollId(code))
  const showNotice = useToastStore((state) => state.showNotice)

  // Somebody who hosts without being logged in does so with the key.
  const guestHost = isHost && authReady && !user
  const quizRunning = !!quiz && quiz.phase !== 'finished'
  const openPolls = polls.filter((p) => !p.closed)
  const unvotedOpenPolls = openPolls.filter((p) => !p.hasVoted)
  const pollBadgeCount = isHost ? openPolls.length : unvotedOpenPolls.length

  const sections: Tab[] = [
    ...(features.chat ? (['chatwall'] as const) : []),
    ...(features.polls ? (['polls'] as const) : []),
    ...(features.quiz ? (['quiz'] as const) : []),
  ]
  // The chosen one may just have been switched off.
  const active = sections.includes(tab) ? tab : sections[0]

  const hasRightPane = features.quiz || features.polls
  const canCollapseRight = wide && isHost && features.chat && hasRightPane
  const split = canCollapseRight && !rightCollapsed
  const showRightSwitcher = !guestHost && features.quiz && features.polls
  const activeRightPane: RightPane =
    guestHost && features.polls
      ? 'polls'
      : showRightSwitcher
        ? rightPane
        : features.quiz
          ? 'quiz'
          : 'polls'

  const chatShown = split || (canCollapseRight && rightCollapsed) || (!canCollapseRight && active === 'chatwall')
  const pollsShown = split ? activeRightPane === 'polls' : !canCollapseRight && active === 'polls'
  const quizShown = split ? activeRightPane === 'quiz' : !canCollapseRight && active === 'quiz'

  const toggleRightPanel = () => {
    setRightCollapsed((prev) => {
      const next = !prev
      saveHostQuizCollapsed(next)
      return next
    })
  }

  useEffect(() => {
    if (chatShown) setReadUpTo(messages.reduce((newest, m) => Math.max(newest, m.createdAt), 0))
  }, [chatShown, messages])
  const unread = chatShown ? 0 : messages.filter((m) => m.createdAt > readUpTo && !m.isMine).length

  // One-time auto-switch to Quiz per run (even if typing, because drafts are persisted).
  const runId = quiz?.runId
  const quizPhase = quiz?.phase
  useEffect(() => {
    if (!runId || !quizPhase || quizPhase === 'finished' || isHost || !features.quiz) return
    if (seenRun.current === runId) return
    seenRun.current = runId
    saveSeenQuizRun(code, runId)
    setTab('quiz')
    if (readDraft(room?.code ?? code).trim()) {
      showNotice('room.quiz.draftSaved')
    }
  }, [runId, quizPhase, isHost, features.quiz, code, room?.code, showNotice])

  // One-time auto-switch to Polls when a new open poll arrives (never interrupt a running quiz).
  const newestOpenPollId = openPolls[openPolls.length - 1]?.id
  useEffect(() => {
    if (!newestOpenPollId || isHost || !features.polls || quizRunning) return
    if (seenPoll.current === newestOpenPollId) return
    seenPoll.current = newestOpenPollId
    saveSeenPollId(code, newestOpenPollId)
    setTab('polls')
    if (readDraft(room?.code ?? code).trim()) {
      showNotice('room.poll.draftSaved')
    }
  }, [newestOpenPollId, isHost, features.polls, quizRunning, code, room?.code, showNotice])

  const showTab = (next: Tab) => setTab(next)

  const panel = (id: Tab, label: string, visible: boolean) => ({
    ...(split || canCollapseRight || sections.length < 2
      ? { role: 'region', 'aria-label': label }
      : tabPanelProps(GROUP, id)),
    hidden: !visible,
  })

  const rightHasActivity = quizRunning || openPolls.length > 0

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
        {canCollapseRight && (
          <Button
            onClick={toggleRightPanel}
            aria-pressed={!rightCollapsed}
            title={t('room.sidePanelToggleHint')}
            className="relative"
          >
            {rightCollapsed ? (
              <PanelRightOpen aria-hidden className="h-4 w-4" />
            ) : (
              <PanelRightClose aria-hidden className="h-4 w-4" />
            )}
            <span>{t(rightCollapsed ? 'room.showSidePanel' : 'room.hideSidePanel')}</span>
            {rightCollapsed && rightHasActivity && (
              <>
                <span aria-hidden className="h-2 w-2 rounded-full bg-primary" />
                <span className="sr-only">{t(quizRunning ? 'room.tabs.quizRunning' : 'room.tabs.openPolls', { count: openPolls.length })}</span>
              </>
            )}
          </Button>
        )}
        {isHost && features.polls && (
          <Suspense fallback={null}>
            <CreatePoll
              onCreated={() => {
                if (canCollapseRight) {
                  setRightPane('polls')
                  if (rightCollapsed) toggleRightPanel()
                } else {
                  setTab('polls')
                }
              }}
            />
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

      {!canCollapseRight && sections.length >= 2 && (
        <Tabs
          group={GROUP}
          label={t('room.tabs.label')}
          active={active}
          onChange={showTab}
          tabs={sections.map((section) => {
            if (section === 'chatwall') {
              return {
                id: 'chatwall' as const,
                label: t('room.tabs.chatwall'),
                badge: unread > 0 && (
                  <Badge tone="primary">
                    <span aria-hidden>{unread > 99 ? '99+' : unread}</span>
                    <span className="sr-only">{t('room.tabs.unread', { count: unread })}</span>
                  </Badge>
                ),
              }
            }
            if (section === 'polls') {
              return {
                id: 'polls' as const,
                label: t('room.tabs.polls'),
                badge: pollBadgeCount > 0 && (
                  <Badge tone="primary">
                    <span aria-hidden>{pollBadgeCount > 99 ? '99+' : pollBadgeCount}</span>
                    <span className="sr-only">{t('room.tabs.openPolls', { count: pollBadgeCount })}</span>
                  </Badge>
                ),
              }
            }
            return {
              id: 'quiz' as const,
              label: t('room.tabs.quiz'),
              badge: quizRunning && (
                <>
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-primary" />
                  <span className="sr-only">{t('room.tabs.quizRunning')}</span>
                </>
              ),
            }
          })}
        />
      )}

      {/* Panels stay mounted so typed drafts or choices are never lost. */}
      <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 overflow-y-auto">
        {features.chat && (
          <div
            ref={chatPanel}
            {...panel('chatwall', t('room.tabs.chatwall'), chatShown)}
            className={chatShown ? 'flex min-w-0 flex-1 flex-col' : 'hidden'}
          >
            <Chatwall />
          </div>
        )}

        {split ? (
          <div className="flex min-w-0 flex-1 flex-col border-l border-line">
            {showRightSwitcher && (
              <div
                role="tablist"
                aria-label={t('room.tabs.label')}
                className="flex shrink-0 gap-1 border-b border-line bg-surface px-3 py-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRightPane === 'quiz'}
                  onClick={() => setRightPane('quiz')}
                  className={`flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ${
                    activeRightPane === 'quiz'
                      ? 'bg-primary text-white'
                      : 'bg-subtle text-fg-soft hover:bg-line'
                  }`}
                >
                  {t('room.tabs.quiz')}
                  {quizRunning && (
                    <span
                      aria-hidden
                      className={`h-2 w-2 rounded-full ${activeRightPane === 'quiz' ? 'bg-white' : 'bg-primary'}`}
                    />
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRightPane === 'polls'}
                  onClick={() => setRightPane('polls')}
                  className={`flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ${
                    activeRightPane === 'polls'
                      ? 'bg-primary text-white'
                      : 'bg-subtle text-fg-soft hover:bg-line'
                  }`}
                >
                  {t('room.tabs.polls')}
                  {openPolls.length > 0 && (
                    <span
                      className={`rounded-full px-1.5 text-xs font-semibold tabular-nums ${
                        activeRightPane === 'polls' ? 'bg-white/20 text-white' : 'bg-primary-soft text-primary-text'
                      }`}
                    >
                      {openPolls.length}
                    </span>
                  )}
                </button>
              </div>
            )}
            <div className="flex min-h-0 flex-1 flex-col">
              {features.polls && (
                <div
                  role="region"
                  aria-label={t('room.tabs.polls')}
                  hidden={!pollsShown}
                  className={pollsShown ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
                >
                  <PollBoard fill />
                </div>
              )}
              {features.quiz && (
                <div
                  role="region"
                  aria-label={t('room.tabs.quiz')}
                  hidden={!quizShown}
                  className={quizShown ? 'min-h-0 flex-1' : 'hidden'}
                >
                  {guestHost ? (
                    <p className="p-8 text-center text-muted">{t('guest.needsAccount')}</p>
                  ) : (
                    <Suspense fallback={<Spinner />}>
                      <AdminQuizControl />
                    </Suspense>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {features.polls && (
              <div
                {...panel('polls', t('room.tabs.polls'), pollsShown)}
                className={pollsShown ? 'flex min-w-0 flex-1 flex-col' : 'hidden'}
              >
                <PollBoard fill />
              </div>
            )}
            {features.quiz && (
              <div
                {...panel('quiz', t('room.tabs.quiz'), quizShown)}
                className={quizShown ? 'min-w-0 flex-1' : 'hidden'}
              >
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
          </>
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

  useEffect(() => {
    if (status === 'closed' && code) clearRoomDrafts(code)
  }, [status, code])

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
