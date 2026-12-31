import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthCard, TextLink } from '../components/AuthCard'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import api from '../lib/api'
import { useHashToken } from '../lib/useHashToken'
import { useSubmit } from '../lib/useSubmit'
import { useAuthStore } from '../store/useAuthStore'

export function ResetPage() {
  const { t } = useTranslation()
  const token = useHashToken()
  const [password, setPassword] = useState('')
  const { busy, done, errorOf, submit } = useSubmit(async () => {
    await api.post('/auth/reset', { token, password })
    // The server has ended every login of this account.
    await useAuthStore.getState().load()
  }, 'password')

  return (
    <AuthCard title={t('reset.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-fg-soft">{t('reset.done')}</p>
      ) : !token ? (
        <p role="alert" className="text-center text-sm text-danger">{t('errors.INVALID_TOKEN')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Input id="password" type="password" label={t('account.newPassword')} error={errorOf('password')} hint={t('account.passwordRule')} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} required />
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy ? t('common.loading') : t('reset.submit')}
          </Button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
