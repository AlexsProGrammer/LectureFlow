import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { useAuthStore } from '../store/useAuthStore'

const inputClass =
  'w-full rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

export function AdminAccountPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const logoutAll = useAuthStore((state) => state.logoutAll)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setChanged(false)

    if (newPassword !== confirmPassword) {
      setError(t('admin.setup.passwordMismatch'))
      return
    }

    setBusy(true)
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setChanged(true)
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setBusy(false)
    }
  }

  const handleLogoutAll = async () => {
    try {
      await logoutAll()
      navigate('/admin/login', { replace: true })
    } catch (err) {
      setError(errorText(t, err))
    }
  }

  const fields = [
    ['currentPassword', t('admin.account.currentPassword'), currentPassword, setCurrentPassword, 'current-password'],
    ['newPassword', t('admin.account.newPassword'), newPassword, setNewPassword, 'new-password'],
    ['confirmPassword', t('admin.setup.confirmPassword'), confirmPassword, setConfirmPassword, 'new-password'],
  ] as const

  return (
    <div className="max-w-md p-6">
      <h1 className="mb-1 text-2xl font-bold text-gray-900">{t('admin.account.title')}</h1>
      <p className="mb-6 text-sm text-gray-500">{user?.username}</p>

      <h2 className="mb-3 text-lg font-semibold text-gray-800">{t('admin.account.changePassword')}</h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        {fields.map(([id, label, value, setValue, autoComplete]) => (
          <div key={id}>
            <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-700">{label}</label>
            <input
              id={id}
              type="password"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoComplete={autoComplete}
              required
              className={inputClass}
            />
          </div>
        ))}

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {changed && <p role="status" className="text-sm text-green-700">{t('admin.account.changed')}</p>}

        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy ? t('common.loading') : t('admin.account.changePassword')}
        </button>
      </form>

      <h2 className="mb-1 mt-10 text-lg font-semibold text-gray-800">{t('admin.account.logoutAll')}</h2>
      <p className="mb-3 text-sm text-gray-500">{t('admin.account.logoutAllHint')}</p>
      <button
        onClick={handleLogoutAll}
        className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
      >
        {t('admin.account.logoutAll')}
      </button>
    </div>
  )
}
