import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Download, Share2 } from 'lucide-react'
import { QRCodeCanvas } from 'qrcode.react'
import { SecretLink } from '../../components/SecretLink'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { groupCode, joinLink } from '../../lib/roomCode'
import { hostLink, readHostKey } from '../../lib/storage'
import { useAuthStore } from '../../store/useAuthStore'

/** Everything that gets others into the room. */
export function ShareDialog({ code, onClose }: { code: string; onClose: () => void }) {
  const { t } = useTranslation()
  const guest = useAuthStore((state) => !state.user)
  const [codeCopied, setCodeCopied] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const link = joinLink(code)
  const hostKey = guest ? readHostKey(code) : undefined

  const download = () => {
    const anchor = document.createElement('a')
    anchor.href = canvas.current!.toDataURL('image/png')
    anchor.download = `room-${code}.png`
    anchor.click()
  }

  return (
    <Dialog title={t('share.title')} onClose={onClose}>
      <div className="space-y-4">
        {/* Dark on white with a margin, in dark mode too, or some cameras cannot read it. */}
        <QRCodeCanvas
          ref={canvas}
          value={link}
          size={1024}
          marginSize={4}
          bgColor="#ffffff"
          fgColor="#000000"
          role="img"
          aria-label={t('share.qr')}
          className="mx-auto !h-auto !w-full max-w-64 rounded-lg"
        />
        <p className="text-center font-mono text-3xl font-bold tracking-widest text-primary-text">{groupCode(code)}</p>
        <SecretLink title={t('share.link')} hint={t('share.linkHint')} link={link} copyLabel={t('share.copyLink')} />
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => void navigator.clipboard?.writeText(code.toUpperCase()).then(() => setCodeCopied(true))}>
            <Copy aria-hidden className="h-4 w-4" />
            {t(codeCopied ? 'share.codeCopied' : 'share.copyCode')}
          </Button>
          <Button onClick={download}>
            <Download aria-hidden className="h-4 w-4" />
            {t('share.download')}
          </Button>
          {'share' in navigator && (
            // Closing the share sheet rejects, which is no error.
            <Button onClick={() => void navigator.share({ url: link }).catch(() => {})}>
              <Share2 aria-hidden className="h-4 w-4" />
              {t('share.share')}
            </Button>
          )}
        </div>
        {hostKey && (
          <>
            <p className="text-sm font-semibold text-warning">{t('guest.warning')}</p>
            <SecretLink title={t('guest.hostLink')} hint={t('guest.linkHint')} link={hostLink(code, hostKey)} copyLabel={t('guest.copy')} />
          </>
        )}
      </div>
    </Dialog>
  )
}
