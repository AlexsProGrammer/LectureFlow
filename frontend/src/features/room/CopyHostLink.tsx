import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link2 } from 'lucide-react'
import { hostLink, readHostKey } from '../../lib/storage'

/** For a second device, and to keep control if the browser forgets the key. */
export function CopyHostLink({ code }: { code: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const key = readHostKey(code)
  if (!key) return null

  const copy = () => {
    const link = hostLink(code, key)
    // Without clipboard access, a prompt shows the link to copy by hand.
    if (!navigator.clipboard) return void window.prompt(t('guest.hostLink'), link)
    void navigator.clipboard.writeText(link).then(() => setCopied(true))
  }

  return (
    <button onClick={copy} title={t('guest.linkHint')} className="flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
      <Link2 className="h-4 w-4" />
      {t(copied ? 'guest.copied' : 'guest.copy')}
    </button>
  )
}
