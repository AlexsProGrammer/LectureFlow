import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, Pause, Play } from 'lucide-react'
import { useRoomStore } from '../../store/room'
import { useToastStore } from '../../store/useToastStore'
import { QuestionCard } from './ChatMessage'
import { Composer } from './Composer'
import type { ChatMessage } from './types'

/** Closer to the end than this counts as reading the newest messages. */
const BOTTOM_PX = 80

function HostControls() {
  const { t } = useTranslation()
  const { paused, replies } = useRoomStore((state) => state.chatOptions)
  const setChatOptions = useRoomStore((state) => state.setChatOptions)
  const unblockAll = useRoomStore((state) => state.unblockAll)
  const showNotice = useToastStore((state) => state.showNotice)
  const button = 'flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1 hover:bg-gray-50'

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700">
      <button type="button" className={button} onClick={() => void setChatOptions({ paused: !paused })}>
        {paused ? <Play size={14} /> : <Pause size={14} />}
        {t(paused ? 'room.chatwall.resume' : 'room.chatwall.pause')}
      </button>
      <label className="flex items-center gap-1">
        {t('room.chatwall.repliesLabel')}
        <select
          value={replies}
          onChange={(e) => void setChatOptions({ replies: e.target.value as 'everyone' | 'host' })}
          className="rounded-md border border-gray-300 bg-white px-1 py-1"
        >
          <option value="everyone">{t('room.chatwall.repliesEveryone')}</option>
          <option value="host">{t('room.chatwall.repliesHost')}</option>
        </select>
      </label>
      <button
        type="button"
        className={button}
        onClick={async () => {
          if (await unblockAll()) showNotice('room.chatwall.unblocked')
        }}
      >
        {t('room.chatwall.unblockAll')}
      </button>
    </div>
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
  const { paused, replies } = useRoomStore((state) => state.chatOptions)
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [unread, setUnread] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const known = useRef(new Set<string>())

  const all = useMemo(() => threads(messages), [messages])
  const shown = onlyOpen ? all.filter(({ question }) => !question.answered) : all

  const toBottom = () => {
    const element = list.current
    if (element) element.scrollTop = element.scrollHeight
    atBottom.current = true
    setUnread(false)
  }

  useLayoutEffect(() => {
    const added = messages.filter((m) => !known.current.has(m.id))
    known.current = new Set(messages.map((m) => m.id))
    if (added.length === 0) return
    // Only follow along if the reader is at the end anyway, or wrote a new question.
    if (atBottom.current || added.some((m) => m.isMine && !m.parentId)) toBottom()
    else if (added.some((m) => !m.isMine)) setUnread(true)
  }, [messages])

  useEffect(() => toBottom(), [onlyOpen])

  const filter = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-medium ${active ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-700'}`

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-2">
        <div className="flex gap-1">
          <button type="button" aria-pressed={!onlyOpen} className={filter(!onlyOpen)} onClick={() => setOnlyOpen(false)}>
            {t('room.chatwall.filterAll')}
          </button>
          <button type="button" aria-pressed={onlyOpen} className={filter(onlyOpen)} onClick={() => setOnlyOpen(true)}>
            {t('room.chatwall.filterOpen')}
          </button>
        </div>
        {isHost && <HostControls />}
      </div>

      <div className="relative flex-1 min-h-0">
        <div
          ref={list}
          onScroll={(e) => {
            const { scrollHeight, scrollTop, clientHeight } = e.currentTarget
            atBottom.current = scrollHeight - scrollTop - clientHeight < BOTTOM_PX
            if (atBottom.current) setUnread(false)
          }}
          className="h-full overflow-y-auto px-4 py-4 space-y-3"
        >
          {shown.length === 0 ? (
            <p className="text-center text-gray-400 mt-12">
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
            className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-lg"
          >
            <ArrowDown size={14} />
            {t('room.chatwall.newMessages')}
          </button>
        )}
      </div>

      <div className="border-t border-gray-200 bg-white px-4 py-3 shrink-0">
        <div className="max-w-3xl mx-auto">
          {paused && (
            <p className="mb-2 text-xs text-amber-700">{t(isHost ? 'room.chatwall.pausedHost' : 'room.chatwall.paused')}</p>
          )}
          {!paused && replies === 'host' && !isHost && (
            <p className="mb-2 text-xs text-gray-500">{t('room.chatwall.hostRepliesOnly')}</p>
          )}
          <Composer placeholder={t('room.chatwall.placeholder')} disabled={paused && !isHost} />
        </div>
      </div>
    </div>
  )
}
