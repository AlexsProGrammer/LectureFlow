import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthCard, Field, submitClass, TextLink } from '../components/AuthCard'
import api from '../lib/api'
import { useHashToken } from '../lib/useHashToken'
import { useSubmit } from '../lib/useSubmit'
import { useAuthStore } from '../store/useAuthStore'

export function ResetPage() {
  const { t } = useTranslation()
  const token = useHashToken()
  const [password, setPassword] = useState('')
  const { busy, done, error, submit } = useSubmit(async () => {
    await api.post('/auth/reset', { token, password })
    // The server has ended every login of this account.
    await useAuthStore.getState().load()
  })

  return (
    <AuthCard title={t('reset.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-gray-700">{t('reset.done')}</p>
      ) : !token ? (
        <p role="alert" className="text-center text-sm text-red-600">{t('errors.INVALID_TOKEN')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field id="password" type="password" label={t('account.newPassword')} hint={t('account.passwordRule')} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={submitClass}>
            {busy ? t('common.loading') : t('reset.submit')}
          </button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
