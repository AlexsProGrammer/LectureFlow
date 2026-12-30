import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link2 } from 'lucide-react'
import { SecretLink } from '../../components/SecretLink'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { hostLink, readHostKey } from '../../lib/storage'

/** For a second device, and to keep control if the browser forgets the key. */
export function CopyHostLink({ code }: { code: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const [shown, setShown] = useState(false)
  const key = readHostKey(code)
  if (!key) return null

  const copy = () => {
    // Without clipboard access, a dialog shows the link to copy by hand.
    if (!navigator.clipboard) return setShown(true)
    void navigator.clipboard.writeText(hostLink(code, key)).then(() => setCopied(true))
  }

  return (
    <>
      <Button onClick={copy} title={t('guest.linkHint')}>
        <Link2 aria-hidden className="h-4 w-4" />
        <span className="sr-only sm:not-sr-only">{t(copied ? 'guest.copied' : 'guest.copy')}</span>
      </Button>
      {shown && (
        <Dialog title={t('guest.hostLink')} onClose={() => setShown(false)}>
          <SecretLink title={t('guest.hostLink')} hint={t('guest.linkHint')} link={hostLink(code, key)} copyLabel={t('guest.copy')} />
        </Dialog>
      )}
    </>
  )
}
