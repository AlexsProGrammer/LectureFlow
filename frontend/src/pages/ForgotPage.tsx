import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import { AuthCard, Field, submitClass, TextLink } from '../components/AuthCard'
import api from '../lib/api'
import { useSubmit } from '../lib/useSubmit'
import { useConfigStore } from '../store/useConfigStore'

export function ForgotPage() {
  const { t, i18n } = useTranslation()
  const { loaded, mailEnabled } = useConfigStore()
  const [email, setEmail] = useState('')
  const { busy, done, error, submit } = useSubmit(() =>
    api.post('/auth/forgot', { email, language: i18n.language.slice(0, 2) }),
  )

  if (!loaded) return null
  if (!mailEnabled) return <Navigate to="/admin/login" replace />

  return (
    <AuthCard title={t('forgot.title')}>
      {done ? (
        <p role="status" className="text-center text-sm text-gray-700">{t('register.mailSent')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field id="email" type="email" label={t('account.email')} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={255} />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={submitClass}>
            {busy ? t('common.loading') : t('forgot.submit')}
          </button>
        </form>
      )}
      <TextLink to="/admin/login">{t('account.toLogin')}</TextLink>
    </AuthCard>
  )
}
