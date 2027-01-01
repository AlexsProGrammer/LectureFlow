import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Send } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { controlClass } from '../../components/ui/styles'
import { clearDraft, readDraft, saveDraft } from '../../lib/storage'
import { useRoomStore } from '../../store/room'

interface ComposerProps {
  placeholder: string
  disabled?: boolean
  autoFocus?: boolean
  parentId?: string
  onSent?: () => void
}

/** The input for a question or a reply. Drafts persist across tab switches and reloads. */
export function Composer({ placeholder, disabled, autoFocus, parentId, onSent }: ComposerProps) {
  const { t } = useTranslation()
  const roomCode = useRoomStore((state) => state.room?.code ?? '')
  const isConnected = useRoomStore((state) => state.status === 'joined')
  const sendMessage = useRoomStore((state) => state.sendMessage)
  const [input, setInput] = useState(() => readDraft(roomCode, parentId))
  const [sending, setSending] = useState(false)
  const canSend = isConnected && !disabled && !sending && !!input.trim()

  const updateInput = (value: string) => {
    setInput(value)
    saveDraft(roomCode, value, parentId)
  }

  const submit = async () => {
    if (!canSend) return
    const text = input.trim()
    setSending(true)
    // The text stays until the server has it.
    const sent = await sendMessage(text, parentId)
    setSending(false)
    if (!sent) return
    clearDraft(roomCode, parentId)
    setInput((current) => (current.trim() === text ? '' : current))
    onSent?.()
  }

  return (
    <div>
      <div className="flex items-end gap-2">
        <textarea
          value={input}
          onChange={(e) => updateInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          disabled={disabled}
          autoFocus={autoFocus}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          data-gramm="false"
          rows={1}
          maxLength={LIMITS.chatMessage}
          className={`${controlClass} flex-1 resize-none`}
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSend}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-primary text-white transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={t('room.chatwall.send')}
        >
          <Send aria-hidden size={18} />
        </button>
      </div>
      {input.length >= LIMITS.chatCounterFrom && (
        <p className="mt-1 text-right text-xs text-muted">
          {input.length} {'/'} {LIMITS.chatMessage}
        </p>
      )}
    </div>
  )
}
