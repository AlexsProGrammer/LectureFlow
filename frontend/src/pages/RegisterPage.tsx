import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useSearchParams } from 'react-router-dom'
import { AuthCard, Field, submitClass, TextLink } from '../components/AuthCard'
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

  const { busy, done, error, submit } = useSubmit(() =>
    api.post('/auth/register', {
      username,
      password,
      ...(invited ? { invite } : {}),
      ...(byMail ? { email, language: i18n.language.slice(0, 2) } : {}),
    }),
  )

  if (!loaded) return null
  if (registrationMode === 'closed') return <Navigate to="/" replace />

  return (
    <AuthCard title={t('register.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-gray-700">
          {t(byMail ? 'register.mailSent' : 'register.done')}
        </p>
      ) : invited && !invite ? (
        <p className="text-center text-sm text-gray-700">{t('register.needsInvite')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field id="username" label={t('account.username')} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={100} />
          {byMail && (
            <Field id="email" type="email" label={t('account.email')} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={255} />
          )}
          <Field id="password" type="password" label={t('account.password')} hint={t('account.passwordRule')} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={submitClass}>
            {busy ? t('common.loading') : t('register.submit')}
          </button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
