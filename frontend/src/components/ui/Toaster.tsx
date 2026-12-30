import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useToastStore } from '../../store/useToastStore'

export function Toaster() {
  const { t } = useTranslation()
  const toasts = useToastStore((state) => state.toasts)
  const dismiss = useToastStore((state) => state.dismiss)

  // Always in the page, so that screen readers announce what appears in it.
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex max-w-md items-center gap-2 rounded-lg bg-gray-900 py-1 pl-4 pr-1 text-sm text-white shadow-lg"
        >
          <span>{t([toast.key, 'errors.UNKNOWN'])}</span>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            aria-label={t('common.close')}
            className="flex min-h-11 min-w-11 items-center justify-center rounded text-gray-300 hover:text-white"
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}
