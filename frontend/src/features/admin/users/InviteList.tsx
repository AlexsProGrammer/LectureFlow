import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Invite } from '@lectureflow/shared/access'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { SecretLink } from './SecretLink'

const action = 'rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50'

export function InviteList() {
  const { t, i18n } = useTranslation()
  const [invites, setInvites] = useState<Invite[]>([])
  const [role, setRole] = useState<Invite['role']>('user')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setInvites((await api.get<Invite[]>('/invites')).data)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (change: () => Promise<unknown>) => {
    setError('')
    try {
      await change()
    } catch (err) {
      setError(errorText(t, err))
    }
    await load()
  }

  return (
    <section className="mt-10">
      <h2 className="mb-3 text-lg font-semibold text-gray-800">{t('admin.users.invites')}</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={role} onChange={(e) => setRole(e.target.value as Invite['role'])} aria-label={t('admin.users.role')} className={action}>
          <option value="user">{t('admin.users.roles.user')}</option>
          <option value="admin">{t('admin.users.roles.admin')}</option>
        </select>
        <button onClick={() => void run(async () => setLink((await api.post('/invites', { role })).data.link))} className={action}>
          {t('admin.users.invite')}
        </button>
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
      {link && <SecretLink key={link} title={t('admin.users.inviteTitle')} hint={t('admin.users.inviteHint')} link={link} copyLabel={t('admin.users.copy')} />}
      {invites.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">{t('admin.users.noInvites')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
          {invites.map((invite) => (
            <li key={invite.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span>
                {t(`admin.users.roles.${invite.role}`)} · {t('admin.users.expires', { date: new Date(invite.expiresAt).toLocaleString(i18n.language) })}
              </span>
              <button onClick={() => void run(() => api.delete(`/invites/${invite.id}`))} className="text-red-600 hover:underline">
                {t('admin.users.withdraw')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
