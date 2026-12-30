import { useTranslation } from 'react-i18next'
import { useRoomStore } from '../../store/room'
import { Trash2, CheckCheck } from 'lucide-react'
import type { ChatMessage as ChatMessageType } from './types'

interface ChatMessageProps {
  message: ChatMessageType
}

export function ChatMessage({ message }: ChatMessageProps) {
  const { t } = useTranslation()
  const deleteMessage = useRoomStore((state) => state.deleteMessage)
  const markAnswered = useRoomStore((state) => state.markAnswered)
  const isHost = useRoomStore((state) => state.isHost)

  const handleDelete = () => {
    void deleteMessage(message.id)
  }

  const handleMarkAnswered = () => {
    void markAnswered(message.id)
  }

  return (
    <div
      className={`rounded-lg border px-4 py-3 transition-all ${
        message.isAnswered
          ? 'bg-gray-50 border-gray-200 opacity-50'
          : 'bg-white border-gray-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`text-sm text-gray-800 flex-1 ${message.isAnswered ? 'line-through' : ''}`}>
          {message.content}
        </p>

        <div className="flex items-center gap-1 shrink-0">
          {isHost && (
            <button
              onClick={handleMarkAnswered}
              className="p-1.5 rounded-md text-green-600 hover:bg-green-50 transition"
              title={t('room.chatwall.markAnswered')}
            >
              <CheckCheck size={16} />
            </button>
          )}
          {message.own && (
            <button
              onClick={handleDelete}
              className="p-1.5 rounded-md text-red-500 hover:bg-red-50 transition"
              title={t('room.chatwall.delete')}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
