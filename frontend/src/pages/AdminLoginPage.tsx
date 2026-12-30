import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { AuthCard } from '../components/AuthCard'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import { buttonClass } from '../components/ui/styles'
import { safeNext } from '../lib/safeNext'
import { useFormError } from '../lib/useFormError'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

export function AdminLoginPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const user = useAuthStore((state) => state.user)
  const login = useAuthStore((state) => state.login)
  const { registrationMode, mailEnabled } = useConfigStore()
  const forRoom = searchParams.get('next')?.startsWith('/room/')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const problem = useFormError()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    problem.clear()
    setLoading(true)
    try {
      await login(username, password)
    } catch (err) {
      problem.failWith(err, 'username')
    } finally {
      setLoading(false)
    }
  }

  // Also covers the moment right after a successful login.
  if (user) return <Navigate to={safeNext(searchParams.get('next'))} replace />

  return (
    <AuthCard title={t('admin.login.title')}>
      {forRoom && <p className="text-sm text-muted">{t('admin.login.joinHint')}</p>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          id="username"
          label={t('account.username')}
          error={problem.errorOf('username')}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          required
        />
        <Input
          id="password"
          type="password"
          label={t('account.password')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        <Button type="submit" variant="primary" className="w-full" disabled={loading}>
          {loading ? t('common.loading') : t('admin.login.signIn')}
        </Button>
      </form>

      <div className="flex flex-wrap justify-center gap-4">
        {mailEnabled && (
          <Link to="/forgot" className={buttonClass('link')}>
            {t('admin.login.forgot')}
          </Link>
        )}
        {(registrationMode === 'domain' || registrationMode === 'open') && (
          <Link to="/register" className={buttonClass('link')}>
            {t('lobby.register')}
          </Link>
        )}
      </div>
    </AuthCard>
  )
}
