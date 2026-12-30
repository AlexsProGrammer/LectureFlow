import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import type { ManagedUser, UserRole } from '@lectureflow/shared/access'
import { inputClass } from '../components/AuthCard'
import { InviteList } from '../features/admin/users/InviteList'
import { SecretLink } from '../features/admin/users/SecretLink'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

const ROLES: UserRole[] = ['user', 'admin', 'superadmin']
const action = 'rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50'

export function AdminUsersPage() {
  const { t, i18n } = useTranslation()
  const me = useAuthStore((state) => state.user)
  const registrationMode = useConfigStore((state) => state.registrationMode)
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [error, setError] = useState('')
  const [link, setLink] = useState<{ name: string; link: string } | null>(null)
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<UserRole>('user')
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
    const { data } = await api.post<{ link: string }>(url, { ...body, language: i18n.language.slice(0, 2) })
    setLink({ name, link: data.link })
  }

  const create = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await showLink(username.trim(), '/users', { username, role, ...(email.trim() ? { email: email.trim() } : {}) })
      setUsername('')
      setEmail('')
    })
  }

  const remove = (user: ManagedUser) => {
    const values = { name: user.username, quizzes: user.quizCount, results: user.resultCount }
    if (window.confirm(t('admin.users.deleteConfirm', values))) void run(() => api.delete(`/users/${user.id}`))
  }

  return (
    <div className="max-w-4xl p-6">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">{t('admin.users.title')}</h1>

      <h2 className="mb-3 text-lg font-semibold text-gray-800">{t('admin.users.create')}</h2>
      <form onSubmit={create} className="mb-4 flex flex-wrap items-center gap-2">
        <input required value={username} onChange={(e) => setUsername(e.target.value)} maxLength={100} placeholder={t('account.username')} aria-label={t('account.username')} className={`${inputClass} max-w-48`} />
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} placeholder={t('admin.users.emailOptional')} aria-label={t('admin.users.emailOptional')} className={`${inputClass} max-w-64`} />
        <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} aria-label={t('admin.users.role')} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          {ROLES.map((value) => (
            <option key={value} value={value}>{t(`admin.users.roles.${value}`)}</option>
          ))}
        </select>
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
          {t('admin.users.add')}
        </button>
      </form>

      {error && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}
      {link && (
        <div className="mb-4">
          <SecretLink key={link.link} title={t('admin.users.linkTitle', { name: link.name })} hint={t('admin.users.linkHint')} link={link.link} copyLabel={t('admin.users.copy')} />
        </div>
      )}

      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
        {users.map((user) => (
          <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-gray-900">{user.username}</p>
              <p className="text-xs text-gray-500">
                {[
                  user.email,
                  t(`admin.users.${user.pending ? 'pending' : user.isActive ? 'active' : 'inactive'}`),
                  t('admin.users.owns', { quizzes: user.quizCount, results: user.resultCount }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={user.role}
                onChange={(e) => void run(() => api.patch(`/users/${user.id}`, { role: e.target.value }))}
                aria-label={`${t('admin.users.role')}: ${user.username}`}
                className={action}
              >
                {ROLES.map((value) => (
                  <option key={value} value={value}>{t(`admin.users.roles.${value}`)}</option>
                ))}
              </select>
              <button onClick={() => void run(() => api.patch(`/users/${user.id}`, { isActive: !user.isActive }))} className={action}>
                {t(user.isActive ? 'admin.users.deactivate' : 'admin.users.activate')}
              </button>
              <button onClick={() => void run(() => showLink(user.username, `/users/${user.id}/reset`, {}))} className={action}>
                {t('admin.users.resetPassword')}
              </button>
              <button onClick={() => remove(user)} className={`${action} text-red-600`}>
                {t('admin.users.delete')}
              </button>
            </div>
          </li>
        ))}
      </ul>

      {registrationMode === 'invite' && <InviteList />}
    </div>
  )
}
