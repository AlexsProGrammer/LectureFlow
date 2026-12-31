import { useTranslation } from 'react-i18next'

/** The first stop of the Tab key: past the navigation to `<main id="main">`. */
export function SkipLink() {
  const { t } = useTranslation()
  return (
    <a
      href="#main"
      // Changing the address would end a room's connection in some browsers; only move the focus.
      onClick={(e) => {
        e.preventDefault()
        document.getElementById('main')?.focus()
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-white"
    >
      {t('common.skipToContent')}
    </a>
  )
}
