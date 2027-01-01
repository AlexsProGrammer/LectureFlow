import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { MonitorPlay, QrCode, SlidersHorizontal, ZoomIn, ZoomOut } from 'lucide-react'
import { PRESENT_VIEWS, PRESENT_ZOOM_MAX } from '@lectureflow/shared/limits'
import type { PresentView } from '@lectureflow/shared/events'
import { Button, IconButton } from '../../components/ui/Button'
import { buttonClass } from '../../components/ui/styles'
import { presenterLink } from '../../lib/roomCode'
import { readHostKey } from '../../lib/storage'
import { useRoomStore } from '../../store/room'
import { useAuthStore } from '../../store/useAuthStore'
import { ShareDialog } from '../join/ShareDialog'

/** Where keys mean something else than a command to the projector. */
const TYPING = 'input, textarea, select, pre, [contenteditable="true"], [role="tablist"]'

/** Space or the right arrow take the quiz one step further, B blanks the projector. */
function useShortcuts() {
  /** What was shown before the screen went blank. */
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
      // Space presses the focused button, so it is left alone there.
      const next = e.key === 'ArrowRight' || (e.key === ' ' && !target.closest('button, a, summary'))
      if (!next || !quiz || quiz.phase === 'finished') return
      e.preventDefault()
      void (quiz.phase === 'question' ? revealSolution() : nextQuestion())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** The host's remote control for the projector. */
export function PresenterBar({ code }: { code: string }) {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const present = useRoomStore((state) => state.present)
  const features = useRoomStore((state) => state.features)
  const quiz = useRoomStore((state) => state.quiz)
  const polls = useRoomStore((state) => state.polls)
  const setPresent = useRoomStore((state) => state.setPresent)
  const guest = useAuthStore((state) => !state.user)
  // Right after creating the room, the QR code is what comes next.
  const [sharing, setSharing] = useState(() => !!(location.state as { created?: boolean } | null)?.created)
  const [options, setOptions] = useState(false)
  useShortcuts()

  // A reload should not open it again.
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])

  if (!present) return null
  const enabled: Partial<Record<PresentView, boolean>> = { quiz: features.quiz, poll: features.polls, chat: features.chat }
  const connected = present.screens > 0

  return (
    <div className="shrink-0 border-b border-line bg-surface px-2 py-1">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={presenterLink(code, guest ? readHostKey(code) : undefined)}
          target="_blank"
          rel="noopener noreferrer"
          title={t('present.open')}
          className={buttonClass('secondary')}
        >
          <MonitorPlay aria-hidden className="h-4 w-4" />
          <span className="sr-only sm:not-sr-only">{t('present.open')}</span>
        </a>
        <Button onClick={() => setSharing(true)} title={t('share.button')}>
          <QrCode aria-hidden className="h-4 w-4" />
          <span className="sr-only sm:not-sr-only">{t('share.button')}</span>
        </Button>
        <div role="group" aria-label={t('present.shows')} className="order-last flex w-full flex-wrap gap-1 sm:order-none sm:w-auto">
          {PRESENT_VIEWS.filter((view) => enabled[view] ?? true).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={present.view === view}
              onClick={() => void setPresent({ view, messageId: null, pollId: null })}
              className={`min-h-11 rounded-lg px-3 text-sm font-medium ${
                present.view === view ? 'bg-primary text-white' : 'bg-subtle text-fg-soft'
              }`}
            >
              {t(`present.views.${view}`)}
            </button>
          ))}
        </div>
        <IconButton label={t('present.options')} aria-expanded={options} onClick={() => setOptions(!options)}>
          <SlidersHorizontal aria-hidden size={18} />
        </IconButton>
        <span role="status" className="flex items-center gap-1 text-xs text-muted">
          <span aria-hidden className={`h-2 w-2 rounded-full ${connected ? 'bg-green-600' : 'bg-gray-400'}`} />
          {t(connected ? 'present.connected' : 'present.notConnected')}
        </span>
        {present.view === 'poll' && polls.length === 0 && (
          <span className="text-xs text-warning">{t('present.noPoll')}</span>
        )}
        {present.view === 'quiz' && !quiz && (
          <span className="text-xs text-warning">{t('present.noQuiz')}</span>
        )}
      </div>

      {options && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1 text-sm text-fg-soft">
          <span className="flex items-center gap-1">
            {t('present.textSize')}
            <IconButton
              label={t('present.zoomOut')}
              disabled={present.zoom <= -PRESENT_ZOOM_MAX}
              onClick={() => void setPresent({ zoom: present.zoom - 1 })}
            >
              <ZoomOut aria-hidden size={18} />
            </IconButton>
            <IconButton
              label={t('present.zoomIn')}
              disabled={present.zoom >= PRESENT_ZOOM_MAX}
              onClick={() => void setPresent({ zoom: present.zoom + 1 })}
            >
              <ZoomIn aria-hidden size={18} />
            </IconButton>
          </span>
          {features.chat && (
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="h-5 w-5 accent-indigo-600"
                checked={present.showChat}
                onChange={(e) => void setPresent({ showChat: e.target.checked })}
              />
              {t('present.showChat')}
            </label>
          )}
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="h-5 w-5 accent-indigo-600"
              checked={present.auto}
              onChange={(e) => void setPresent({ auto: e.target.checked })}
            />
            {t('present.auto')}
          </label>
          <p className="w-full text-xs text-muted">{t('present.keys')}</p>
        </div>
      )}

      {sharing && <ShareDialog code={code} onClose={() => setSharing(false)} />}
    </div>
  )
}
