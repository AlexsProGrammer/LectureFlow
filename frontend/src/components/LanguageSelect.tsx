import { useTranslation } from 'react-i18next'
import { chooseLanguage, LANGUAGES, type Language } from '../i18n/config'
import { controlClass } from './ui/styles'

export function LanguageSelect({ className = '' }: { className?: string }) {
  const { t, i18n } = useTranslation()
  return (
    <select
      value={i18n.language}
      onChange={(e) => void chooseLanguage(e.target.value as Language)}
      aria-label={t('common.language')}
      className={`${controlClass} !w-auto ${className}`}
    >
      {Object.entries(LANGUAGES).map(([code, name]) => (
        <option key={code} value={code} lang={code}>
          {name}
        </option>
      ))}
    </select>
  )
}
