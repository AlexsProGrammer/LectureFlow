import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import api from '../lib/api'
import { useFormError } from '../lib/useFormError'
import { useAuthStore } from '../store/useAuthStore'

export function AdminAccountPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const logoutAll = useAuthStore((state) => state.logoutAll)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)
  const problem = useFormError()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    problem.clear()
    setChanged(false)

    if (newPassword !== confirmPassword) return problem.fail('confirmPassword', t('admin.setup.passwordMismatch'))

    setBusy(true)
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setChanged(true)
    } catch (err) {
      problem.failWith(err, 'currentPassword', { PASSWORD_TOO_SHORT: 'newPassword', PASSWORD_TOO_LONG: 'newPassword' })
    } finally {
      setBusy(false)
    }
  }

  const handleLogoutAll = async () => {
    try {
      await logoutAll()
      navigate('/admin/login', { replace: true })
    } catch (err) {
      problem.failWith(err, 'logoutAll')
    }
  }

  const fields = [
    ['currentPassword', t('admin.account.currentPassword'), currentPassword, setCurrentPassword, 'current-password'],
    ['newPassword', t('account.newPassword'), newPassword, setNewPassword, 'new-password'],
    ['confirmPassword', t('admin.setup.confirmPassword'), confirmPassword, setConfirmPassword, 'new-password'],
  ] as const

  return (
    <div className="max-w-md p-4 sm:p-6">
      <PageHeader title={t('admin.account.title')} />
      <p className="-mt-4 mb-6 break-words text-sm text-muted">{user?.username}</p>

      <h2 className="mb-3 text-lg font-semibold">{t('admin.account.changePassword')}</h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        {fields.map(([id, label, value, setValue, autoComplete]) => (
          <Input
            key={id}
            id={id}
            type="password"
            label={label}
            error={problem.errorOf(id)}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete={autoComplete}
            required
          />
        ))}
        {changed && <p role="status" className="text-sm text-success">{t('admin.account.changed')}</p>}
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? t('common.loading') : t('admin.account.changePassword')}
        </Button>
      </form>

      <h2 className="mb-1 mt-10 text-lg font-semibold">{t('admin.account.logoutAll')}</h2>
      <p className="mb-3 text-sm text-muted">{t('admin.account.logoutAllHint')}</p>
      {problem.errorOf('logoutAll') && <p role="alert" className="mb-2 text-sm text-danger">{problem.errorOf('logoutAll')}</p>}
      <Button id="logoutAll" onClick={() => void handleLogoutAll()}>
        {t('admin.account.logoutAll')}
      </Button>
    </div>
  )
}
