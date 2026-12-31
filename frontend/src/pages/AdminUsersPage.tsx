import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import type { ManagedUser, UserRole } from '@lectureflow/shared/access'
import { PageHeader } from '../components/PageHeader'
import { SecretLink } from '../components/SecretLink'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Field'
import { ErrorState, Spinner } from '../components/ui/States'
import { InviteList } from '../features/admin/users/InviteList'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { useFormError } from '../lib/useFormError'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'
import { confirm } from '../store/useConfirmStore'

const ROLES: UserRole[] = ['user', 'admin', 'superadmin']

export function AdminUsersPage() {
  const { t, i18n } = useTranslation()
  const me = useAuthStore((state) => state.user)
  const registrationMode = useConfigStore((state) => state.registrationMode)
  const [users, setUsers] = useState<ManagedUser[] | null>(null)
  const [error, setError] = useState('')
  const [link, setLink] = useState<{ name: string; link: string } | null>(null)
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<UserRole>('user')
  const problem = useFormError()
  const isSuper = me?.role === 'superadmin'

  const load = useCallback(async () => {
    try {
      setUsers((await api.get<ManagedUser[]>('/users')).data)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [t])

  useEffect(() => {
    if (isSuper) void load()
  }, [isSuper, load])

  if (!isSuper) return <Navigate to="/admin" replace />

  const run = async (change: () => Promise<unknown>) => {
    setError('')
    try {
      await change()
    } catch (err) {
      setError(errorText(t, err))
    }
    // A change of one's own account ends the login.
    await load()
  }

  const showLink = async (name: string, url: string, body: object) => {
    const { data } = await api.post<{ link: string }>(url, { ...body, language: i18n.language })
    setLink({ name, link: data.link })
  }

  const create = async (e: FormEvent) => {
    e.preventDefault()
    problem.clear()
    try {
      await showLink(username.trim(), '/users', { username, role, ...(email.trim() ? { email: email.trim() } : {}) })
      setUsername('')
      setEmail('')
    } catch (err) {
      problem.failWith(err, 'new-username', { EMAIL_TAKEN: 'new-email', EMAIL_NOT_ALLOWED: 'new-email' })
    }
    await load()
  }

  const owns = (user: ManagedUser) => ({
    quizzes: t('admin.users.quizCount', { count: user.quizCount }),
    results: t('admin.users.resultCount', { count: user.resultCount }),
  })

  const remove = async (user: ManagedUser) => {
    const message = t('admin.users.deleteConfirm', { name: user.username, ...owns(user) })
    if (await confirm({ message, confirmLabel: t('common.delete'), danger: true })) {
      void run(() => api.delete(`/users/${user.id}`))
    }
  }

  return (
    <div className="max-w-4xl p-4 sm:p-6">
      <PageHeader title={t('admin.users.title')} />

      <h2 className="mb-3 text-lg font-semibold">{t('admin.users.create')}</h2>
      <form onSubmit={create} className="mb-4 flex flex-wrap items-start gap-2">
        <Input id="new-username" label={t('account.username')} error={problem.errorOf('new-username')} required value={username} onChange={(e) => setUsername(e.target.value)} maxLength={100} autoComplete="off" className="w-56 max-w-full" />
        <Input id="new-email" type="email" label={t('admin.users.emailOptional')} error={problem.errorOf('new-email')} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} autoComplete="off" className="w-64 max-w-full" />
        <Select label={t('admin.users.role')} value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
          {ROLES.map((value) => (
            <option key={value} value={value}>{t(`admin.users.roles.${value}`)}</option>
          ))}
        </Select>
        <Button type="submit" variant="primary" className="mt-6">
          {t('admin.users.add')}
        </Button>
      </form>

      {error && users && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
      {link && (
        <div className="mb-4">
          <SecretLink key={link.link} title={t('admin.users.linkTitle', { name: link.name })} hint={t('admin.users.linkHint')} link={link.link} copyLabel={t('admin.users.copy')} />
        </div>
      )}

      {!users ? (
        error ? (
          <ErrorState
            message={error}
            onRetry={() => {
              setError('')
              void load()
            }}
          />
        ) : (
          <Spinner />
        )
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{user.username}</p>
                <p className="break-words text-xs text-muted">
                  {[
                    user.email,
                    t(`admin.users.${user.pending ? 'pending' : user.isActive ? 'active' : 'inactive'}`),
                    owns(user).quizzes,
                    owns(user).results,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  label={t('admin.users.roleOf', { name: user.username })}
                  hideLabel
                  value={user.role}
                  onChange={(e) => void run(() => api.patch(`/users/${user.id}`, { role: e.target.value }))}
                >
                  {ROLES.map((value) => (
                    <option key={value} value={value}>{t(`admin.users.roles.${value}`)}</option>
                  ))}
                </Select>
                <Button onClick={() => void run(() => api.patch(`/users/${user.id}`, { isActive: !user.isActive }))}>
                  {t(user.isActive ? 'admin.users.deactivate' : 'admin.users.activate')}
                </Button>
                <Button onClick={() => void run(() => showLink(user.username, `/users/${user.id}/reset`, {}))}>
                  {t('admin.users.resetPassword')}
                </Button>
                <Button variant="danger" onClick={() => void remove(user)}>
                  {t('admin.users.delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {registrationMode === 'invite' && <InviteList />}
    </div>
  )
}
