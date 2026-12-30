import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui/Button'
import { controlClass } from './ui/styles'

/** A link the server shows only once. */
export function SecretLink({ title, hint, link, copyLabel }: { title: string; hint: string; link: string; copyLabel: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const copy = () => {
    // Without clipboard access the field can still be selected by hand.
    void navigator.clipboard?.writeText(link).then(() => setCopied(true))
  }

  return (
    <div className="rounded-lg bg-success-soft p-4 text-left">
      <p className="text-sm font-semibold">{title}</p>
      <p className="mb-2 text-xs text-fg-soft">{hint}</p>
      <div className="flex flex-wrap gap-2">
        <input readOnly value={link} aria-label={title} onFocus={(e) => e.target.select()} className={`${controlClass} flex-1 basis-48`} />
        <Button onClick={copy}>{copied ? t('guest.copied') : copyLabel}</Button>
      </div>
    </div>
  )
}
