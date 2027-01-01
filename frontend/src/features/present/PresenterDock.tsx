import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flag,
  Lock,
  Maximize,
  Minimize,
  Play,
  SkipForward,
  Square,
  Timer,
  TimerOff,
  TimerReset,
  Unlock,
} from 'lucide-react'
import { LIMITS, PRESENT_VIEWS } from '@lectureflow/shared/limits'
import type { Poll, PresentView } from '@lectureflow/shared/events'
import { Button, IconButton } from '../../components/ui/Button'
import { buttonClass } from '../../components/ui/styles'
import { groupCode, roomLink } from '../../lib/roomCode'
import { readHostKey } from '../../lib/storage'
import { useRoomStore } from '../../store/room'
import { useAuthStore } from '../../store/useAuthStore'

const StartQuizDialog = lazy(async () => ({ default: (await import('../room/quiz/StartQuizDialog')).StartQuizDialog }))
const CreatePoll = lazy(async () => ({ default: (await import('../room/CreatePoll')).CreatePoll }))

const TYPING = 'input, textarea, select, pre, [contenteditable="true"], [role="tablist"]'

/** Space / ArrowRight step through the active quiz, B blanks the projector. */
function usePresenterShortcuts() {
  const before = useRef<PresentView>('join')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as Element
      if (document.querySelector('dialog[open]') || target.closest(TYPING)) return
      const { present, quiz, setPresent, revealSolution, nextQuestion } = useRoomStore.getState()

      if (e.key.toLowerCase() === 'b' && present) {
        e.preventDefault()
        if (present.view !== 'blank') before.current = present.view
        void setPresent({ view: present.view === 'blank' ? before.current : 'blank' })
        return
      }
      const next = e.key === 'ArrowRight' || (e.key === ' ' && !target.closest('button, a, summary'))
      if (!next || !quiz || quiz.phase === 'finished') return
      e.preventDefault()
      void (quiz.phase === 'question' ? revealSolution() : nextQuestion())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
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

interface PresenterDockProps {
  code: string
  shown: PresentView
  poll?: Poll
}

/** Collapsible bottom dock for running quizzes and polls directly from Presenter Mode. */
export function PresenterDock({ code, shown, poll }: PresenterDockProps) {
  const { t } = useTranslation()
  const present = useRoomStore((state) => state.present)
  const features = useRoomStore((state) => state.features)
  const quiz = useRoomStore((state) => state.quiz)
  const {
    setPresent,
    revealSolution,
    nextQuestion,
    startTimer,
    addTime,
    stopTimer,
    endQuiz,
    closePoll,
    reopenPoll,
  } = useRoomStore.getState()
  const guest = useAuthStore((state) => !state.user)
  const fullscreen = useFullscreen()
  const [expanded, setExpanded] = useState(true)
  const [choosingQuiz, setChoosingQuiz] = useState(false)
  usePresenterShortcuts()

  if (!present) return null

  const enabled: Partial<Record<PresentView, boolean>> = {
    quiz: features.quiz,
    poll: features.polls,
    chat: features.chat,
  }
  const visibleViews = PRESENT_VIEWS.filter((view) => enabled[view] ?? true)
  const last = !!quiz && quiz.index + 1 === quiz.total
  const pollAlwaysVisible = !!poll && (poll.closed || poll.showResults === 'live')
  const backTo = roomLink(code, guest ? readHostKey(code) : undefined)

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  }

  return (
    <footer className="shrink-0 border-t border-line bg-surface px-3 py-1.5 text-sm">
      {expanded && (
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-1.5">
          {/* View switcher */}
          <div role="group" aria-label={t('present.shows')} className="flex flex-wrap items-center gap-1">
            {visibleViews.map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={present.view === view}
                onClick={() => void setPresent({ view, messageId: null, pollId: null })}
                className={`min-h-9 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  present.view === view
                    ? 'bg-primary text-white'
                    : 'bg-subtle text-fg-soft hover:bg-line'
                }`}
              >
                {t(`present.views.${view}`)}
              </button>
            ))}
          </div>

          {/* Contextual Quiz controls */}
          {shown === 'quiz' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {!quiz && !guest && (
                <Button variant="primary" className="min-h-9 px-3 py-1 text-xs" onClick={() => setChoosingQuiz(true)}>
                  <Play aria-hidden className="h-3.5 w-3.5" />
                  {t('room.quiz.start')}
                </Button>
              )}
              {quiz?.phase === 'question' &&
                (quiz.deadline === null ? (
                  <>
                    <Button variant="primary" className="min-h-9 px-3 py-1 text-xs" onClick={() => void startTimer(10, true)}>
                      <Timer aria-hidden className="h-3.5 w-3.5" />
                      {t('room.quiz.showResultCountdown', { seconds: 10 })}
                    </Button>
                    <Button className="min-h-9 px-2.5 py-1 text-xs" onClick={() => void revealSolution()}>
                      <Eye aria-hidden className="h-3.5 w-3.5" />
                      {t('room.quiz.showResultsNow')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="primary" className="min-h-9 px-3 py-1 text-xs" onClick={() => void revealSolution()}>
                      <Eye aria-hidden className="h-3.5 w-3.5" />
                      {t('room.quiz.showResultsNow')}
                    </Button>
                    <Button className="min-h-9 px-2.5 py-1 text-xs" onClick={() => void addTime()}>
                      <TimerReset aria-hidden className="h-3.5 w-3.5" />
                      +{LIMITS.quizAddSeconds}s
                    </Button>
                    <Button className="min-h-9 px-2.5 py-1 text-xs" onClick={() => void stopTimer()}>
                      <TimerOff aria-hidden className="h-3.5 w-3.5" />
                      {t('room.quiz.stopTimer')}
                    </Button>
                  </>
                ))}
              {quiz?.phase === 'revealed' && (
                <Button variant="primary" className="min-h-9 px-3 py-1 text-xs" onClick={() => void nextQuestion()}>
                  {last ? <Flag aria-hidden className="h-3.5 w-3.5" /> : <SkipForward aria-hidden className="h-3.5 w-3.5" />}
                  {t(last ? 'room.quiz.finish' : 'room.quiz.nextQuestion')}
                </Button>
              )}
              {quiz?.phase === 'finished' && (
                <>
                  {!guest && quiz.saved && (
                    <Button variant="primary" className="min-h-9 px-3 py-1 text-xs" onClick={() => setChoosingQuiz(true)}>
                      {t('room.quiz.startAnother')}
                    </Button>
                  )}
                  <Button variant="danger" className="min-h-9 px-3 py-1 text-xs" onClick={() => void endQuiz()}>
                    <Square aria-hidden className="h-3.5 w-3.5" />
                    {t('room.quiz.endQuiz')}
                  </Button>
                </>
              )}
            </div>
          )}

          {/* Contextual Poll controls */}
          {shown === 'poll' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {features.polls && (
                <Suspense fallback={null}>
                  <CreatePoll />
                </Suspense>
              )}
              {poll && (
                <>
                  <Button
                    variant={present.showPollResults && !pollAlwaysVisible ? 'primary' : 'secondary'}
                    className="min-h-9 px-3 py-1 text-xs"
                    disabled={pollAlwaysVisible}
                    aria-pressed={pollAlwaysVisible || present.showPollResults}
                    onClick={() => void setPresent({ showPollResults: !present.showPollResults })}
                  >
                    {pollAlwaysVisible || present.showPollResults ? (
                      <EyeOff aria-hidden className="h-3.5 w-3.5" />
                    ) : (
                      <Eye aria-hidden className="h-3.5 w-3.5" />
                    )}
                    {t(pollAlwaysVisible || present.showPollResults ? 'present.hideResults' : 'present.showResults')}
                  </Button>
                  <Button
                    className="min-h-9 px-3 py-1 text-xs"
                    onClick={() => void (poll.closed ? reopenPoll(poll.id) : closePoll(poll.id))}
                  >
                    {poll.closed ? <Unlock aria-hidden className="h-3.5 w-3.5" /> : <Lock aria-hidden className="h-3.5 w-3.5" />}
                    {t(poll.closed ? 'room.poll.reopen' : 'room.poll.close')}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Always-visible slim projector bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link to={backTo} className={`${buttonClass('secondary')} min-h-9 px-2.5 py-1 text-xs`}>
            <ArrowLeft aria-hidden className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('present.backToRoom')}</span>
          </Link>
        </div>

        <div className="flex min-w-0 items-center gap-[2vmin] text-[2.4vmin]">
          <span className="truncate">{window.location.host}</span>
          <span className="whitespace-nowrap font-mono font-bold tracking-wider text-primary-text">
            {groupCode(code)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <IconButton
            label={t(expanded ? 'present.hideControls' : 'present.showControls')}
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? <ChevronDown aria-hidden size={18} /> : <ChevronUp aria-hidden size={18} />}
          </IconButton>
          {document.fullscreenEnabled && (
            <IconButton
              label={t(fullscreen ? 'present.exitFullscreen' : 'present.fullscreen')}
              onClick={toggleFullscreen}
            >
              {fullscreen ? <Minimize aria-hidden size={18} /> : <Maximize aria-hidden size={18} />}
            </IconButton>
          )}
        </div>
      </div>

      {choosingQuiz && (
        <Suspense fallback={null}>
          <StartQuizDialog onClose={() => setChoosingQuiz(false)} />
        </Suspense>
      )}
    </footer>
  )
}
