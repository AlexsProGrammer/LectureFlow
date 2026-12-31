import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Invite } from '@lectureflow/shared/access'
import { SecretLink } from '../../../components/SecretLink'
import { Button } from '../../../components/ui/Button'
import { Select } from '../../../components/ui/Field'
import { EmptyState, ErrorState, Spinner } from '../../../components/ui/States'
import api from '../../../lib/api'
import { errorText } from '../../../lib/errorText'
import { formatDateTime } from '../../../lib/format'

export function InviteList() {
  const { t, i18n } = useTranslation()
  const [invites, setInvites] = useState<Invite[] | null>(null)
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
      <h2 className="mb-3 text-lg font-semibold">{t('admin.users.invites')}</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select label={t('admin.users.role')} hideLabel value={role} onChange={(e) => setRole(e.target.value as Invite['role'])}>
          <option value="user">{t('admin.users.roles.user')}</option>
          <option value="admin">{t('admin.users.roles.admin')}</option>
        </Select>
        <Button onClick={() => void run(async () => setLink((await api.post('/invites', { role })).data.link))}>
          {t('admin.users.invite')}
        </Button>
      </div>
      {error && invites && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
      {link && <SecretLink key={link} title={t('admin.users.inviteTitle')} hint={t('admin.users.inviteHint')} link={link} copyLabel={t('admin.users.copy')} />}
      {!invites ? (
        error ? <ErrorState message={error} onRetry={() => void run(async () => {})} /> : <Spinner />
      ) : invites.length === 0 ? (
        <EmptyState>{t('admin.users.noInvites')}</EmptyState>
      ) : (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
          {invites.map((invite) => (
            <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
              <span>
                {t(`admin.users.roles.${invite.role}`)} · {t('admin.users.expires', { date: formatDateTime(invite.expiresAt, i18n.language) })}
              </span>
              <Button variant="danger" onClick={() => void run(() => api.delete(`/invites/${invite.id}`))}>
                {t('admin.users.withdraw')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
