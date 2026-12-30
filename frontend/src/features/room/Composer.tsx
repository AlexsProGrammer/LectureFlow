import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Send } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { useRoomStore } from '../../store/room'

interface ComposerProps {
  placeholder: string
  disabled?: boolean
  autoFocus?: boolean
  parentId?: string
  onSent?: () => void
}

/** The input for a question or a reply. */
export function Composer({ placeholder, disabled, autoFocus, parentId, onSent }: ComposerProps) {
  const { t } = useTranslation()
  const isConnected = useRoomStore((state) => state.status === 'joined')
  const sendMessage = useRoomStore((state) => state.sendMessage)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const canSend = isConnected && !disabled && !sending && !!input.trim()

  const submit = async () => {
    if (!canSend) return
    const text = input.trim()
    setSending(true)
    // The text stays until the server has it.
    const sent = await sendMessage(text, parentId)
    setSending(false)
    if (!sent) return
    setInput((current) => (current.trim() === text ? '' : current))
    onSent?.()
  }

  return (
    <div>
      <div className="flex items-end gap-2">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          autoFocus={autoFocus}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          data-gramm="false"
          rows={1}
          maxLength={LIMITS.chatMessage}
          className="min-w-0 flex-1 resize-none rounded-lg border border-gray-300 px-4 py-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-gray-100"
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSend}
          className="rounded-lg bg-indigo-600 p-3 text-white transition hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          aria-label={t('room.chatwall.send')}
        >
          <Send size={18} />
        </button>
      </div>
      {input.length >= LIMITS.chatCounterFrom && (
        <p className="mt-1 text-right text-xs text-gray-500">
          {input.length} / {LIMITS.chatMessage}
        </p>
      )}
    </div>
  )
}
