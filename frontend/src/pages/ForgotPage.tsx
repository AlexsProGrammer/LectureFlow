import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import { AuthCard, TextLink } from '../components/AuthCard'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import api from '../lib/api'
import { useSubmit } from '../lib/useSubmit'
import { useConfigStore } from '../store/useConfigStore'

export function ForgotPage() {
  const { t, i18n } = useTranslation()
  const { loaded, mailEnabled } = useConfigStore()
  const [email, setEmail] = useState('')
  const { busy, done, errorOf, submit } = useSubmit(
    () => api.post('/auth/forgot', { email, language: i18n.language }),
    'email',
  )

  if (!loaded) return null
  if (!mailEnabled) return <Navigate to="/admin/login" replace />

  return (
    <AuthCard title={t('forgot.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-fg-soft">{t('register.mailSent')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Input id="email" type="email" label={t('account.email')} error={errorOf('email')} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={255} required />
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy ? t('common.loading') : t('forgot.submit')}
          </Button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
