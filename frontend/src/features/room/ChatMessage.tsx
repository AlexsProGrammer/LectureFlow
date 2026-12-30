import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCheck, MoreVertical, Reply, Trash2 } from 'lucide-react'
import { useRoomStore } from '../../store/room'
import { useToastStore } from '../../store/useToastStore'
import { Composer } from './Composer'
import type { ChatMessage } from './types'

const VISIBLE_REPLIES = 3

function HostMenu({ message }: { message: ChatMessage }) {
  const { t } = useTranslation()
  const setAnswered = useRoomStore((state) => state.setAnswered)
  const deleteMessage = useRoomStore((state) => state.deleteMessage)
  const blockAuthor = useRoomStore((state) => state.blockAuthor)
  const showNotice = useToastStore((state) => state.showNotice)
  const [open, setOpen] = useState(false)
  const question = message.parentId === null

  const item = 'block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100'
  const choose = (action: () => unknown) => () => {
    setOpen(false)
    void action()
  }

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={t('room.chatwall.actions')}
        className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100"
      >
        <MoreVertical size={16} />
      </button>
      {open && (
        <div className="absolute right-0 z-20 w-56 rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          {question && (
            <button type="button" className={item} onClick={choose(() => setAnswered(message.id, !message.answered))}>
              {t(message.answered ? 'room.chatwall.markOpen' : 'room.chatwall.markAnswered')}
            </button>
          )}
          <button
            type="button"
            className={item}
            onClick={choose(() => {
              const text = question ? 'room.chatwall.deleteQuestionConfirm' : 'room.chatwall.deleteConfirm'
              if (window.confirm(t(text))) return deleteMessage(message.id)
            })}
          >
            {t('room.chatwall.delete')}
          </button>
          {!message.isHost && (
            <button
              type="button"
              className={item}
              onClick={choose(async () => {
                if (!window.confirm(t('room.chatwall.blockConfirm'))) return
                if (await blockAuthor(message.id)) showNotice('room.chatwall.blocked')
              })}
            >
              {t('room.chatwall.block')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

interface MessageBodyProps {
  message: ChatMessage
  onReply?: () => void
}

function MessageBody({ message, onReply }: MessageBodyProps) {
  const { t, i18n } = useTranslation()
  const isHost = useRoomStore((state) => state.isHost)
  const deleteMessage = useRoomStore((state) => state.deleteMessage)
  const time = new Date(message.createdAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })

  return (
    <div className="flex items-start justify-between gap-2">
      <div className={`min-w-0 flex-1 ${message.answered ? 'opacity-60' : ''}`}>
        <div className="flex items-center gap-2 text-xs text-gray-400">
          {message.isHost && (
            <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-medium text-indigo-700">
              {t('room.chatwall.host')}
            </span>
          )}
          <time dateTime={new Date(message.createdAt).toISOString()}>{time}</time>
          {message.answered && <CheckCheck size={14} className="text-green-600" />}
        </div>
        {/* Plain text on purpose: nothing a student writes is interpreted. */}
        {message.removed ? (
          <p className="text-sm italic text-gray-400">{t('room.chatwall.removed')}</p>
        ) : (
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm text-gray-800">{message.text}</p>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {onReply && (
          <button
            type="button"
            onClick={onReply}
            className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100"
            aria-label={t('room.chatwall.reply')}
            title={t('room.chatwall.reply')}
          >
            <Reply size={16} />
          </button>
        )}
        {isHost ? (
          <HostMenu message={message} />
        ) : (
          message.isMine &&
          !message.removed && (
            <button
              type="button"
              onClick={() => void deleteMessage(message.id)}
              className="p-1.5 rounded-md text-red-500 hover:bg-red-50"
              aria-label={t('room.chatwall.delete')}
              title={t('room.chatwall.delete')}
            >
              <Trash2 size={16} />
            </button>
          )
        )}
      </div>
    </div>
  )
}

interface QuestionCardProps {
  question: ChatMessage
  replies: ChatMessage[]
}

export function QuestionCard({ question, replies }: QuestionCardProps) {
  const { t } = useTranslation()
  const isHost = useRoomStore((state) => state.isHost)
  const { paused, replies: whoReplies } = useRoomStore((state) => state.chatOptions)
  const [replying, setReplying] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const mayReply = isHost || (!paused && whoReplies === 'everyone')
  const shown = expanded ? replies : replies.slice(0, VISIBLE_REPLIES)

  return (
    <div
      className={`rounded-lg border px-4 py-3 ${
        question.answered ? 'bg-gray-50 border-gray-200' : 'bg-white border-gray-200'
      }`}
    >
      <MessageBody message={question} onReply={mayReply ? () => setReplying(!replying) : undefined} />

      {(replies.length > 0 || (replying && mayReply)) && (
        <div className="mt-3 space-y-3 border-l-2 border-gray-200 pl-3">
          {shown.map((reply) => (
            <MessageBody key={reply.id} message={reply} />
          ))}
          {replies.length > VISIBLE_REPLIES && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              {expanded ? t('room.chatwall.hideReplies') : t('room.chatwall.showReplies', { count: replies.length })}
            </button>
          )}
          {replying && mayReply && (
            <Composer
              parentId={question.id}
              placeholder={t('room.chatwall.replyPlaceholder')}
              autoFocus
              onSent={() => {
                setReplying(false)
                setExpanded(true)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
