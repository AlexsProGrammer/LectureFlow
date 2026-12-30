import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useSearchParams } from 'react-router-dom'
import { AuthCard, TextLink } from '../components/AuthCard'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import api from '../lib/api'
import { useSubmit } from '../lib/useSubmit'
import { useConfigStore } from '../store/useConfigStore'

export function RegisterPage() {
  const { t, i18n } = useTranslation()
  const [searchParams] = useSearchParams()
  const invite = searchParams.get('invite') ?? ''
  const { loaded, registrationMode, mailEnabled } = useConfigStore()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const invited = registrationMode === 'invite'
  const byMail = !invited && mailEnabled

  const { busy, done, errorOf, submit } = useSubmit(
    () =>
      api.post('/auth/register', {
        username,
        password,
        ...(invited ? { invite } : {}),
        ...(byMail ? { email, language: i18n.language } : {}),
      }),
    'username',
    {
      EMAIL_NOT_ALLOWED: 'email',
      EMAIL_TAKEN: 'email',
      PASSWORD_TOO_SHORT: 'password',
      PASSWORD_TOO_LONG: 'password',
    },
  )

  if (!loaded) return null
  if (registrationMode === 'closed') return <Navigate to="/" replace />

  return (
    <AuthCard title={t('register.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-fg-soft">
          {t(byMail ? 'register.mailSent' : 'register.done')}
        </p>
      ) : invited && !invite ? (
        <p className="text-center text-sm text-fg-soft">{t('register.needsInvite')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Input id="username" label={t('account.username')} error={errorOf('username')} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={100} required />
          {byMail && (
            <Input id="email" type="email" label={t('account.email')} error={errorOf('email')} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={255} required />
          )}
          <Input id="password" type="password" label={t('account.password')} error={errorOf('password')} hint={t('account.passwordRule')} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} required />
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy ? t('common.loading') : t('register.submit')}
          </Button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
