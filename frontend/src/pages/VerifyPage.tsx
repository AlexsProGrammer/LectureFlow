import { useTranslation } from 'react-i18next'
import { AuthCard, TextLink } from '../components/AuthCard'
import { Button } from '../components/ui/Button'
import api from '../lib/api'
import { useHashToken } from '../lib/useHashToken'
import { useSubmit } from '../lib/useSubmit'

export function VerifyPage() {
  const { t } = useTranslation()
  const token = useHashToken()
  // Asks for a click: mail scanners open links, which would use up the token.
  const { busy, done, errorOf, submit } = useSubmit(() => api.post('/auth/verify', { token }), 'verify')

  return (
    <AuthCard title={t('verify.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-fg-soft">{t('verify.done')}</p>
      ) : !token ? (
        <p role="alert" className="text-center text-sm text-danger">{t('errors.INVALID_TOKEN')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {errorOf('verify') && <p role="alert" className="text-sm text-danger">{errorOf('verify')}</p>}
          <Button id="verify" type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy ? t('common.loading') : t('verify.submit')}
          </Button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
