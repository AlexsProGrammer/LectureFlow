import { useTranslation } from 'react-i18next'
import { useConfigStore } from '../store/useConfigStore'

export function LegalFooter() {
  const { t } = useTranslation()
  const imprintUrl = useConfigStore((state) => state.imprintUrl)
  const privacyUrl = useConfigStore((state) => state.privacyUrl)
  const links = [
    { href: imprintUrl, label: t('legal.imprint') },
    { href: privacyUrl, label: t('legal.privacy') },
  ].filter((link) => link.href)

  if (links.length === 0) return null

  return (
    <footer className="fixed bottom-1 right-4 z-40 flex gap-4 text-xs text-gray-500">
      {links.map((link) => (
        <a key={link.label} href={link.href!} target="_blank" rel="noreferrer" className="hover:underline">
          {link.label}
        </a>
      ))}
    </footer>
  )
}
