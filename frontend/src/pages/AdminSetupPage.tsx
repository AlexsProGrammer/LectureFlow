import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { AuthCard } from '../components/AuthCard'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import api from '../lib/api'
import { useFormError } from '../lib/useFormError'
import { useSetupStore } from '../store/useSetupStore'

export function AdminSetupPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { checkStatus } = useSetupStore()
  const [token, setToken] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const problem = useFormError()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    problem.clear()

    if (password !== confirmPassword) return problem.fail('confirmPassword', t('admin.setup.passwordMismatch'))
    if (password.length < 10) return problem.fail('password', t('errors.PASSWORD_TOO_SHORT'))

    setLoading(true)
    try {
      await api.post('/setup/init', { username, password, token: token.trim() })
      await checkStatus()
      navigate('/admin/login', { replace: true })
    } catch (err) {
      problem.failWith(err, 'token', {
        USERNAME_TAKEN: 'username',
        PASSWORD_TOO_SHORT: 'password',
        PASSWORD_TOO_LONG: 'password',
      })
    } finally {
      setLoading(false)
    }
  }

  const fields = [
    { id: 'token', label: t('admin.setup.token'), hint: t('admin.setup.tokenHint'), type: 'password', value: token, set: setToken, autoComplete: 'off' },
    { id: 'username', label: t('admin.setup.username'), type: 'text', value: username, set: setUsername, autoComplete: 'username' },
    { id: 'password', label: t('account.password'), hint: t('account.passwordRule'), type: 'password', value: password, set: setPassword, autoComplete: 'new-password' },
    { id: 'confirmPassword', label: t('admin.setup.confirmPassword'), type: 'password', value: confirmPassword, set: setConfirmPassword, autoComplete: 'new-password' },
  ]

  return (
    <AuthCard title={t('admin.setup.title')}>
      <p className="text-center text-sm text-muted">{t('admin.setup.subtitle')}</p>
      <form onSubmit={handleSubmit} className="space-y-4">
        {fields.map(({ id, set, ...field }) => (
          <Input key={id} id={id} {...field} error={problem.errorOf(id)} onChange={(e) => set(e.target.value)} required />
        ))}
        <Button type="submit" variant="primary" className="w-full" disabled={loading}>
          {loading ? t('common.loading') : t('admin.setup.submit')}
        </Button>
      </form>
    </AuthCard>
  )
}
