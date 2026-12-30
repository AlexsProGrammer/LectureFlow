import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { inputClass } from '../../../components/AuthCard'

/** A link the server shows only once. */
export function SecretLink({ title, hint, link, copyLabel }: { title: string; hint: string; link: string; copyLabel: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const copy = () => {
    // Without clipboard access the field can still be selected by hand.
    void navigator.clipboard?.writeText(link).then(() => setCopied(true))
  }

  return (
    <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-left">
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      <p className="mb-2 text-xs text-gray-600">{hint}</p>
      <div className="flex gap-2">
        <input readOnly value={link} aria-label={title} onFocus={(e) => e.target.select()} className={`${inputClass} min-w-0 bg-white`} />
        <button type="button" onClick={copy} className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
          {copied ? t('guest.copied') : copyLabel}
        </button>
      </div>
    </div>
  )
}
