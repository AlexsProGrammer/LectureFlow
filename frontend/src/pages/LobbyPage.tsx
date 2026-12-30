import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { SecretLink } from '../features/admin/users/SecretLink'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { hostLink, saveHostKey } from '../lib/storage'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

export function LobbyPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { instanceName, loaded, loginEnabled, registrationMode, roomCreation } = useConfigStore()
  const user = useAuthStore((state) => state.user)
  /** A room just created without an account: its key is shown once. */
  const [created, setCreated] = useState<{ code: string; hostKey: string } | null>(null)
  const [creating, setCreating] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setError('')

    if (!code.trim()) {
      setError(t('lobby.codeRequired'))
      return
    }
    if (code.trim().length !== 6) {
      setError(t('lobby.codeInvalid'))
      return
    }

    navigate(`/room/${code.trim().toLowerCase()}`)
  }

  const createRoom = async () => {
    setError('')
    setCreating(true)
    try {
      const { data } = await api.post<{ code: string; hostKey?: string }>('/rooms', {})
      if (!data.hostKey) return navigate(`/room/${data.code}`)
      saveHostKey(data.code, data.hostKey)
      setCreated({ code: data.code, hostKey: data.hostKey })
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setCreating(false)
    }
  }

  if (created) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
        <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-8 text-center shadow-xl">
          <h1 className="text-2xl font-bold text-gray-900">{t('guest.created')}</h1>
          <p className="font-mono text-4xl tracking-widest text-indigo-600">{created.code.toUpperCase()}</p>
          <p className="text-sm font-semibold text-amber-800">{t('guest.warning')}</p>
          <SecretLink title={t('guest.hostLink')} hint={t('guest.linkHint')} link={hostLink(created.code, created.hostKey)} copyLabel={t('guest.copy')} />
          <button
            onClick={() => navigate(`/room/${created.code}`)}
            className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700"
          >
            {t('guest.open')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="mb-2 text-center text-3xl font-bold text-gray-900">
          {instanceName}
        </h1>
        <p className="mb-8 text-center text-gray-500">{t('lobby.subtitle')}</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="code" className="mb-1 block text-sm font-medium text-gray-700">
              {t('lobby.enterCode')}
            </label>
            <input
              id="code"
              type="text"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-2xl tracking-widest uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              placeholder="ABC234"
              autoComplete="off"
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            className="w-full rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            {t('lobby.join')}
          </button>
        </form>

        {loaded && roomCreation === 'guests' && (
          <button
            onClick={() => void createRoom()}
            disabled={creating}
            className="mt-3 w-full rounded-lg border border-indigo-600 px-4 py-3 font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:opacity-50"
          >
            {creating ? t('common.loading') : t('lobby.createRoom')}
          </button>
        )}
        {loaded && loginEnabled && (
          <div className="mt-6 flex justify-center gap-4 text-sm text-indigo-600">
            <Link to={user ? '/admin' : '/admin/login'} className="underline">
              {t(user ? 'lobby.dashboard' : 'lobby.login')}
            </Link>
            {!user && (registrationMode === 'domain' || registrationMode === 'open') && (
              <Link to="/register" className="underline">{t('lobby.register')}</Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
