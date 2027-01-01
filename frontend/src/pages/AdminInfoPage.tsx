import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import type { AdminServerInfo } from '@lectureflow/shared/access'
import { PageHeader } from '../components/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { ErrorState, Spinner } from '../components/ui/States'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { useAuthStore } from '../store/useAuthStore'

function InfoRow({
  label,
  envKey,
  value,
}: {
  label: string
  envKey?: string
  value: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2.5 last:border-b-0">
      <dt className="min-w-0">
        <span className="block text-sm font-medium text-fg">{label}</span>
        {envKey && <code className="font-mono text-xs text-muted">{envKey}</code>}
      </dt>
      <dd className="min-w-0 text-right text-sm text-fg-soft [overflow-wrap:anywhere]">{value}</dd>
    </div>
  )
}

export function AdminInfoPage() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const [info, setInfo] = useState<AdminServerInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await api.get<AdminServerInfo>('/admin/info')
      setInfo(res.data)
      setError(null)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [t])

  useEffect(() => {
    if (user?.role === 'admin' || user?.role === 'superadmin') void load()
  }, [load, user?.role])

  if (user && user.role !== 'admin' && user.role !== 'superadmin') {
    return <Navigate to="/admin" replace />
  }

  const boolBadge = (on: boolean, onText = t('admin.info.enabled'), offText = t('admin.info.disabled')) => (
    <Badge tone={on ? 'success' : 'neutral'}>{on ? onText : offText}</Badge>
  )

  return (
    <div className="p-4 sm:p-6">
      <PageHeader title={t('admin.info.title')} />

      {!info ? (
        error ? <ErrorState message={error} onRetry={() => void load()} /> : <Spinner />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <h2 className="mb-2 text-base font-semibold">{t('admin.info.sections.instance')}</h2>
              <dl>
                <InfoRow label={t('admin.info.instanceName')} envKey="INSTANCE_NAME" value={info.instanceName} />
                <InfoRow
                  label={t('admin.info.version')}
                  value={<Badge tone="primary">v{info.version}</Badge>}
                />
                <InfoRow
                  label={t('admin.info.publicUrl')}
                  envKey="PUBLIC_URL"
                  value={<span className="font-mono text-xs">{info.publicUrl}</span>}
                />
                <InfoRow
                  label={t('admin.info.environment')}
                  envKey="NODE_ENV"
                  value={
                    <Badge tone={info.nodeEnv === 'production' ? 'success' : 'warning'}>
                      {info.nodeEnv}
                    </Badge>
                  }
                />
                <InfoRow
                  label={t('admin.info.imprintUrl')}
                  envKey="IMPRINT_URL"
                  value={
                    info.imprintUrl ? (
                      <a href={info.imprintUrl} target="_blank" rel="noopener noreferrer" className="text-primary-text underline">
                        {info.imprintUrl}
                      </a>
                    ) : (
                      <span className="text-muted">{t('admin.info.notSet')}</span>
                    )
                  }
                />
                <InfoRow
                  label={t('admin.info.privacyUrl')}
                  envKey="PRIVACY_URL"
                  value={
                    info.privacyUrl ? (
                      <a href={info.privacyUrl} target="_blank" rel="noopener noreferrer" className="text-primary-text underline">
                        {info.privacyUrl}
                      </a>
                    ) : (
                      <span className="text-muted">{t('admin.info.notSet')}</span>
                    )
                  }
                />
              </dl>
            </Card>

            <Card>
              <h2 className="mb-2 text-base font-semibold">{t('admin.info.sections.access')}</h2>
              <dl>
                <InfoRow label={t('admin.info.loginEnabled')} envKey="LOGIN_ENABLED" value={boolBadge(info.loginEnabled)} />
                <InfoRow
                  label={t('admin.info.registrationMode')}
                  envKey="REGISTRATION_MODE"
                  value={<Badge tone="primary">{t(`admin.info.registrationModes.${info.registrationMode}`)}</Badge>}
                />
                {info.allowedEmailDomains.length > 0 && (
                  <InfoRow
                    label={t('admin.info.allowedDomains')}
                    envKey="ALLOWED_EMAIL_DOMAINS"
                    value={info.allowedEmailDomains.join(', ')}
                  />
                )}
                <InfoRow
                  label={t('admin.info.roomCreation')}
                  envKey="ROOM_CREATION"
                  value={<Badge>{t(`admin.info.roomCreationModes.${info.roomCreation}`)}</Badge>}
                />
                <InfoRow
                  label={t('admin.info.roomJoin')}
                  envKey="ROOM_JOIN"
                  value={<Badge>{t(`admin.info.roomJoinModes.${info.roomJoin}`)}</Badge>}
                />
                <InfoRow
                  label={t('admin.info.registrationLimit')}
                  envKey="REGISTRATION_LIMIT_PER_HOUR"
                  value={t('admin.info.perHour', { count: info.registrationLimitPerHour })}
                />
              </dl>
            </Card>

            <Card>
              <h2 className="mb-2 text-base font-semibold">{t('admin.info.sections.rooms')}</h2>
              <dl>
                <InfoRow
                  label={t('admin.info.roomTtl')}
                  envKey="ROOM_TTL_HOURS"
                  value={t('admin.info.hours', { count: info.roomTtlHours })}
                />
                <InfoRow
                  label={t('admin.info.maxRoomsPerUser')}
                  envKey="MAX_ROOMS_PER_USER"
                  value={info.maxRoomsPerUser}
                />
                <InfoRow
                  label={t('admin.info.maxParticipants')}
                  envKey="MAX_PARTICIPANTS_PER_ROOM"
                  value={info.maxParticipantsPerRoom}
                />
                <InfoRow
                  label={t('admin.info.pulseMinParticipants')}
                  envKey="PULSE_MIN_PARTICIPANTS"
                  value={info.pulseMinParticipants}
                />
              </dl>
            </Card>

            <Card>
              <h2 className="mb-2 text-base font-semibold">{t('admin.info.sections.operations')}</h2>
              <dl>
                <InfoRow
                  label={t('admin.info.uploadsEnabled')}
                  envKey="UPLOADS_ENABLED"
                  value={boolBadge(info.uploadsEnabled)}
                />
                <InfoRow
                  label={t('admin.info.maxUploadMb')}
                  envKey="MAX_UPLOAD_MB"
                  value={`${info.maxUploadMb} MB`}
                />
                <InfoRow
                  label={t('admin.info.resultRetention')}
                  envKey="RESULT_RETENTION_DAYS"
                  value={t('admin.info.days', { count: info.resultRetentionDays })}
                />
                <InfoRow
                  label={t('admin.info.mailEnabled')}
                  envKey="SMTP_URL"
                  value={boolBadge(info.mailEnabled, t('admin.info.configured'), t('admin.info.notConfigured'))}
                />
                {info.mailFrom && (
                  <InfoRow label={t('admin.info.mailFrom')} envKey="MAIL_FROM" value={info.mailFrom} />
                )}
                <InfoRow
                  label={t('admin.info.trustedProxy')}
                  envKey="TRUSTED_PROXY"
                  value={boolBadge(info.trustedProxyConfigured, t('admin.info.configured'), t('admin.info.notConfigured'))}
                />
              </dl>
            </Card>
          </div>

          <p className="text-xs text-muted">{t('admin.info.readOnlyNote')}</p>
        </div>
      )}
    </div>
  )
}
