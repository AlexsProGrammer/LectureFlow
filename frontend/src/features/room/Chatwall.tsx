import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, CheckCheck, Pause, Play, RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { Button, IconButton } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { controlClass } from '../../components/ui/styles'
import { useRoomStore } from '../../store/room'
import { useToastStore } from '../../store/useToastStore'
import { QuestionCard } from './ChatMessage'
import { Composer } from './Composer'
import type { ChatMessage } from './types'

/** Closer to the end than this counts as reading the newest messages. */
const BOTTOM_PX = 80

function HostControls() {
  const { t } = useTranslation()
  const { paused, replies, approval } = useRoomStore((state) => state.chatOptions)
  const waiting = useRoomStore((state) => state.messages.filter((m) => m.pending).length)
  const approveAll = useRoomStore((state) => state.approveAll)
  /** Asked before approval ends while something is waiting. */
  const [ending, setEnding] = useState(false)
  const setChatOptions = useRoomStore((state) => state.setChatOptions)
  const unblockAll = useRoomStore((state) => state.unblockAll)
  const showNotice = useToastStore((state) => state.showNotice)
  // On a phone they would leave hardly any room for the messages.
  const [open, setOpen] = useState(false)
  const id = useId()

  return (
    <>
    <IconButton label={t('room.chatwall.settings')} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="sm:hidden">
      <SlidersHorizontal aria-hidden size={18} />
    </IconButton>
    <div id={id} className={`${open ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 text-sm text-fg-soft sm:flex sm:w-auto`}>
      <Button onClick={() => void setChatOptions({ paused: !paused })}>
        {paused ? <Play aria-hidden size={14} /> : <Pause aria-hidden size={14} />}
        {t(paused ? 'room.chatwall.resume' : 'room.chatwall.pause')}
      </Button>
      <label className="flex items-center gap-2">
        {t('room.chatwall.repliesLabel')}
        <select
          value={replies}
          onChange={(e) => void setChatOptions({ replies: e.target.value as 'everyone' | 'host' })}
          className={`${controlClass} !w-auto`}
        >
          <option value="everyone">{t('room.chatwall.repliesEveryone')}</option>
          <option value="host">{t('room.chatwall.repliesHost')}</option>
        </select>
      </label>
      <Button
        aria-pressed={approval}
        className={approval ? '!border-primary-text !bg-primary-soft !text-primary-text' : ''}
        onClick={() => {
          if (approval && waiting) setEnding(true)
          else void setChatOptions({ approval: !approval })
        }}
      >
        <ShieldCheck aria-hidden size={14} />
        {t('room.chatwall.approval')}
      </Button>
      {waiting > 0 && (
        <Button variant="primary" onClick={() => void approveAll()}>
          <CheckCheck aria-hidden size={14} />
          {t('room.chatwall.approveAll', { count: waiting })}
        </Button>
      )}
      <Button
        onClick={async () => {
          if (await unblockAll()) showNotice('room.chatwall.unblocked')
        }}
      >
        {t('room.chatwall.unblockAll')}
      </Button>
    </div>
    {ending && (
      <Dialog title={t('room.chatwall.approvalEndTitle')} onClose={() => setEnding(false)} role="alertdialog">
        <p className="mb-4 text-sm">{t('room.chatwall.approvalEndText', { count: waiting })}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button data-autofocus onClick={() => setEnding(false)}>
            {t('common.cancel')}
          </Button>
          {(['discard', 'publish'] as const).map((pending) => (
            <Button
              key={pending}
              variant={pending === 'publish' ? 'primary' : 'danger'}
              onClick={() => {
                setEnding(false)
                void setChatOptions({ approval: false, pending })
              }}
            >
              {t(`room.chatwall.${pending}`)}
            </Button>
          ))}
        </div>
      </Dialog>
    )}
    </>
  )
}

/** Questions in order, each with its replies. */
function threads(messages: ChatMessage[]) {
  const replies = new Map<string, ChatMessage[]>()
  for (const message of messages) {
    if (!message.parentId) continue
    const list = replies.get(message.parentId)
    if (list) list.push(message)
    else replies.set(message.parentId, [message])
  }
  return messages.filter((m) => !m.parentId).map((question) => ({ question, replies: replies.get(question.id) ?? [] }))
}

export function Chatwall() {
  const { t } = useTranslation()
  const messages = useRoomStore((state) => state.messages)
  const isHost = useRoomStore((state) => state.isHost)
  const { paused, replies, approval } = useRoomStore((state) => state.chatOptions)
  /** The order of "popular" as it was when asked for: nothing moves while somebody reads. */
  const [frozen, setFrozen] = useState<string[] | null>(null)
  const popular = frozen !== null
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [unread, setUnread] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const known = useRef(new Set<string>())

  const all = useMemo(() => threads(messages), [messages])
  /** By votes; the host has what still needs an answer on top. */
  const ranked = useMemo(
    () =>
      [...all]
        .sort(
          (a, b) =>
            (isHost ? Number(a.question.answered) - Number(b.question.answered) : 0) ||
            b.question.upvotes - a.question.upvotes ||
            a.question.createdAt - b.question.createdAt,
        )
        .map(({ question }) => question.id),
    [all, isHost],
  )
  // What arrived since comes at the end.
  const position = (id: string) => (frozen?.includes(id) ? frozen.indexOf(id) : Number.MAX_SAFE_INTEGER)
  const ordered = frozen ? [...all].sort((a, b) => position(a.question.id) - position(b.question.id)) : all
  const stale = popular && ordered.some(({ question }, i) => question.id !== ranked[i])
  const shown = onlyOpen ? ordered.filter(({ question }) => !question.answered) : ordered

  const sort = (next: 'new' | 'popular') => {
    setFrozen(next === 'popular' ? ranked : null)
    setUnread(false)
    // After the list is on the page in its new order.
    requestAnimationFrame(() => {
      if (next === 'new') toBottom()
      else list.current?.scrollTo({ top: 0 })
    })
  }

  const toBottom = () => {
    const element = list.current
    if (element) element.scrollTop = element.scrollHeight
    atBottom.current = true
    setUnread(false)
  }

  useLayoutEffect(() => {
    const added = messages.filter((m) => !known.current.has(m.id))
    known.current = new Set(messages.map((m) => m.id))
    if (added.length === 0 || popular) return
    // Only follow along if the reader is at the end anyway, or wrote a new question.
    if (atBottom.current || added.some((m) => m.isMine && !m.parentId)) toBottom()
    else if (added.some((m) => !m.isMine)) setUnread(true)
  }, [messages, popular])

  const sorted = useRef(popular)
  sorted.current = popular
  useEffect(() => {
    if (!sorted.current) toBottom()
  }, [onlyOpen])

  // Also when the keyboard of a phone takes space away, or the tab is shown again.
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (atBottom.current) toBottom()
    })
    observer.observe(list.current!)
    return () => observer.disconnect()
  }, [])

  const filter = (active: boolean) =>
    `min-h-11 rounded-full px-4 text-sm font-medium ${active ? 'bg-primary text-white' : 'bg-subtle text-fg-soft'}`

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-2">
        <div className="flex gap-1">
          <button type="button" aria-pressed={!onlyOpen} className={filter(!onlyOpen)} onClick={() => setOnlyOpen(false)}>
            {t('room.chatwall.filterAll')}
          </button>
          <button type="button" aria-pressed={onlyOpen} className={filter(onlyOpen)} onClick={() => setOnlyOpen(true)}>
            {t('room.chatwall.filterOpen')}
          </button>
        </div>
        <label className="flex items-center gap-2 text-sm text-fg-soft">
          {t('room.chatwall.sort')}
          <select value={popular ? 'popular' : 'new'} onChange={(e) => sort(e.target.value as 'new' | 'popular')} className={`${controlClass} !w-auto`}>
            <option value="new">{t('room.chatwall.sortNew')}</option>
            <option value="popular">{t('room.chatwall.sortPopular')}</option>
          </select>
        </label>
        {isHost && <HostControls />}
      </div>
      {stale && (
        <Button className="mx-4 mt-2" onClick={() => sort('popular')}>
          <RefreshCw aria-hidden size={14} />
          {t('room.chatwall.refreshOrder')}
        </Button>
      )}

      <div className="relative min-h-0 flex-1">
        <div
          ref={list}
          role="log"
          aria-label={t('room.chatwall.log')}
          // Reachable by keyboard, to scroll with the arrows.
          tabIndex={0}
          onScroll={(e) => {
            const { scrollHeight, scrollTop, clientHeight } = e.currentTarget
            // A hidden list measures nothing.
            if (!clientHeight) return
            atBottom.current = !popular && scrollHeight - scrollTop - clientHeight < BOTTOM_PX
            if (atBottom.current) setUnread(false)
          }}
          className="h-full space-y-3 overflow-y-auto px-4 py-4"
        >
          {shown.length === 0 ? (
            <p className="mt-12 text-center text-muted">
              {t(all.length === 0 ? 'room.chatwall.empty' : 'room.chatwall.noneOpen')}
            </p>
          ) : (
            shown.map((thread) => <QuestionCard key={thread.question.id} {...thread} />)
          )}
        </div>
        {unread && (
          <button
            type="button"
            onClick={toBottom}
            className="absolute bottom-2 left-1/2 flex min-h-11 -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-primary px-4 text-sm font-medium text-white shadow-lg"
          >
            <ArrowDown aria-hidden size={14} />
            {t('room.chatwall.newMessages')}
          </button>
        )}
      </div>

      <div className="shrink-0 border-t border-line bg-surface px-3 py-2">
        <div className="mx-auto max-w-3xl">
          {paused && (
            <p className="mb-2 text-xs text-warning">{t(isHost ? 'room.chatwall.pausedHost' : 'room.chatwall.paused')}</p>
          )}
          {approval && !isHost && <p className="mb-2 text-xs text-muted">{t('room.chatwall.approvalNotice')}</p>}
          {!paused && replies === 'host' && !isHost && (
            <p className="mb-2 text-xs text-muted">{t('room.chatwall.hostRepliesOnly')}</p>
          )}
          <Composer placeholder={t('room.chatwall.placeholder')} disabled={paused && !isHost} />
        </div>
      </div>
    </div>
  )
}
