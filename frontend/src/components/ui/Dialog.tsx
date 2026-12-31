import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { IconButton } from './Button'
import { Toaster } from './Toaster'

interface DialogProps {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  role?: 'alertdialog'
  /** A menu sliding in from the left instead of a box in the middle. */
  drawer?: boolean
}

/**
 * The native modal `<dialog>`: it holds the focus and knows Escape. Mounted
 * means open. Mark the field to start in with `data-autofocus`.
 */
export function Dialog({ title, onClose, children, role, drawer }: DialogProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement as HTMLElement | null
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      dialog.close()
      opener?.focus()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      // A browser may close it despite the above, on a second Escape.
      onClose={() => {
        if (!ref.current?.open) onClose()
      }}
      className={`overflow-y-auto bg-surface p-4 text-fg shadow-xl backdrop:bg-black/50 ${
        drawer
          ? 'drawer m-0 h-dvh max-h-dvh w-72 max-w-[85vw]'
          : 'm-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg rounded-2xl sm:p-6'
      }`}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <h2 id={titleId} className="min-w-0 self-center break-words text-lg font-bold">
          {title}
        </h2>
        <IconButton label={t('common.close')} onClick={onClose}>
          <X size={20} aria-hidden />
        </IconButton>
      </div>
      {children}
      {/* Everything outside a modal dialog is inert, messages too. */}
      <Toaster />
    </dialog>
  )
}
