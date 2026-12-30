import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCheck, MoreVertical, Reply, Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Menu, MenuItem } from '../../components/ui/Menu'
import { formatTime } from '../../lib/format'
import { useRoomStore } from '../../store/room'
import { confirm } from '../../store/useConfirmStore'
import { useToastStore } from '../../store/useToastStore'
import { Composer } from './Composer'
import type { ChatMessage } from './types'

const VISIBLE_REPLIES = 3

function HostMenu({ message }: { message: ChatMessage }) {
  const { t } = useTranslation()
  const setAnswered = useRoomStore((state) => state.setAnswered)
  const deleteMessage = useRoomStore((state) => state.deleteMessage)
  const blockAuthor = useRoomStore((state) => state.blockAuthor)
  const setPresent = useRoomStore((state) => state.setPresent)
  const showNotice = useToastStore((state) => state.showNotice)
  const question = message.parentId === null

  const remove = async () => {
    const text = question ? 'room.chatwall.deleteQuestionConfirm' : 'room.chatwall.deleteConfirm'
    if (await confirm({ message: t(text), confirmLabel: t('common.delete'), danger: true })) await deleteMessage(message.id)
  }
  const block = async () => {
    const text = t('room.chatwall.blockConfirm')
    if (!(await confirm({ message: text, confirmLabel: t('room.chatwall.block'), danger: true }))) return
    if (await blockAuthor(message.id)) showNotice('room.chatwall.blocked')
  }

  return (
    <Menu label={t('room.chatwall.actions')} icon={<MoreVertical aria-hidden size={16} />}>
      {question && (
        <MenuItem onSelect={() => setAnswered(message.id, !message.answered)}>
          {t(message.answered ? 'room.chatwall.markOpen' : 'room.chatwall.markAnswered')}
        </MenuItem>
      )}
      {question && !message.removed && (
        <MenuItem onSelect={() => setPresent({ view: 'chat', messageId: message.id })}>{t('present.show')}</MenuItem>
      )}
      <MenuItem onSelect={remove}>{t('room.chatwall.delete')}</MenuItem>
      {!message.isHost && <MenuItem onSelect={block}>{t('room.chatwall.block')}</MenuItem>}
    </Menu>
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
  const time = formatTime(message.createdAt, i18n.language)

  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          {message.isHost && <Badge tone="primary">{t('room.chatwall.host')}</Badge>}
          <time dateTime={new Date(message.createdAt).toISOString()}>{time}</time>
          {message.answered && (
            <Badge tone="success">
              <CheckCheck aria-hidden size={14} />
              {t('room.chatwall.answered')}
            </Badge>
          )}
        </div>
        {/* Plain text on purpose: nothing a student writes is interpreted. */}
        {message.removed ? (
          <p className="text-sm italic text-muted">{t('room.chatwall.removed')}</p>
        ) : (
          <p className={`whitespace-pre-wrap text-sm [overflow-wrap:anywhere] ${message.answered ? 'text-muted' : ''}`}>
            {message.text}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {onReply && (
          <IconButton label={t('room.chatwall.reply')} onClick={onReply}>
            <Reply aria-hidden size={16} />
          </IconButton>
        )}
        {isHost ? (
          <HostMenu message={message} />
        ) : (
          message.isMine &&
          !message.removed && (
            <IconButton label={t('room.chatwall.delete')} onClick={() => void deleteMessage(message.id)}>
              <Trash2 aria-hidden size={16} className="text-danger" />
            </IconButton>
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
    <div className={`rounded-lg border border-line px-4 py-3 ${question.answered ? 'bg-canvas' : 'bg-surface'}`}>
      <MessageBody message={question} onReply={mayReply ? () => setReplying(!replying) : undefined} />

      {(replies.length > 0 || (replying && mayReply)) && (
        <div className="mt-3 space-y-3 border-l-2 border-line pl-3">
          {shown.map((reply) => (
            <MessageBody key={reply.id} message={reply} />
          ))}
          {replies.length > VISIBLE_REPLIES && (
            <Button variant="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? t('room.chatwall.hideReplies') : t('room.chatwall.showReplies', { count: replies.length })}
            </Button>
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
