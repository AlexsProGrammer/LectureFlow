import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import { errorText } from '../lib/errorText'
import { safeNext } from '../lib/safeNext'
import { LegalFooter } from '../components/LegalFooter'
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
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      await login(username, password)
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setLoading(false)
    }
  }

  // Also covers the moment right after a successful login.
  if (user) return <Navigate to={safeNext(searchParams.get('next'))} replace />

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-gray-50 to-gray-200 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="mb-8 text-center text-3xl font-bold text-gray-900">
          {t('admin.login.title')}
        </h1>
        {forRoom && <p className="-mt-4 mb-6 text-sm text-gray-600">{t('admin.login.joinHint')}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="username" className="mb-1 block text-sm font-medium text-gray-700">
              {t('admin.login.username')}
            </label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              autoComplete="username"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-gray-700">
              {t('admin.login.password')}
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              autoComplete="current-password"
              required
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? t('common.loading') : t('admin.login.signIn')}
          </button>
        </form>

        <div className="mt-4 flex justify-center gap-4 text-sm text-indigo-600">
          {mailEnabled && <Link to="/forgot" className="underline">{t('admin.login.forgot')}</Link>}
          {(registrationMode === 'domain' || registrationMode === 'open') && (
            <Link to="/register" className="underline">{t('lobby.register')}</Link>
          )}
        </div>
      </div>
      <LegalFooter />
    </div>
  )
}
