import { useTranslation } from 'react-i18next'
import { AuthCard, submitClass, TextLink } from '../components/AuthCard'
import api from '../lib/api'
import { useHashToken } from '../lib/useHashToken'
import { useSubmit } from '../lib/useSubmit'

export function VerifyPage() {
  const { t } = useTranslation()
  const token = useHashToken()
  // Asks for a click: mail scanners open links, which would use up the token.
  const { busy, done, error, submit } = useSubmit(() => api.post('/auth/verify', { token }))

  return (
    <AuthCard title={t('verify.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-gray-700">{t('verify.done')}</p>
      ) : !token ? (
        <p role="alert" className="text-center text-sm text-red-600">{t('errors.INVALID_TOKEN')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={submitClass}>
            {busy ? t('common.loading') : t('verify.submit')}
          </button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
