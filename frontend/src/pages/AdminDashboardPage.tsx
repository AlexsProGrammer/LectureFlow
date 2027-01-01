import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState, ErrorState, Spinner } from '../components/ui/States'
import { buttonClass } from '../components/ui/styles'
import { RoomCard, type Room } from '../features/admin/RoomCard'
import { canCreateRooms } from '../lib/access'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

const CreateRoomDialog = lazy(async () => ({
  default: (await import('../features/join/CreateRoomDialog')).CreateRoomDialog,
}))

export function AdminDashboardPage() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const roomCreation = useConfigStore((state) => state.roomCreation)
  const roomJoin = useConfigStore((state) => state.roomJoin)
  const registrationMode = useConfigStore((state) => state.registrationMode)
  const mailEnabled = useConfigStore((state) => state.mailEnabled)
  const mayCreate = canCreateRooms(user, { roomCreation })
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin'
  const [rooms, setRooms] = useState<Room[] | null>(null)
  const [quizCount, setQuizCount] = useState(0)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fetchData = useCallback(async () => {
    try {
      const [roomsRes, quizzesRes] = await Promise.all([api.get('/rooms'), api.get('/quizzes')])
      setRooms(roomsRes.data)
      setQuizCount(quizzesRes.data.length)
    } catch (err) {
      setError(errorText(t, err))
    }
  }, [t])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const retry = () => {
    setError(null)
    void fetchData()
  }

  return (
    <div className="p-4 sm:p-6">
      <PageHeader title={t('admin.dashboard.title')}>
        {mayCreate && (
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus aria-hidden className="h-4 w-4" />
            {t('admin.dashboard.createRoom')}
          </Button>
        )}
      </PageHeader>

      {error && rooms && <p role="alert" className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {creating && (
        <Suspense fallback={null}>
          <CreateRoomDialog onClose={() => setCreating(false)} />
        </Suspense>
      )}

      {!rooms ? (
        error ? <ErrorState message={error} onRetry={retry} /> : <Spinner />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <h2 className="text-lg font-semibold">{t('admin.dashboard.rooms')}</h2>
              <p className="mt-2 text-3xl font-bold text-primary-text">{rooms.length}</p>
              <p className="text-sm text-muted">{t('admin.dashboard.active')}</p>
            </Card>
            {mayCreate && (
              <Card>
                <h2 className="text-lg font-semibold">{t('admin.dashboard.totalQuizzes')}</h2>
                <p className="mt-2 text-3xl font-bold text-primary-text">{quizCount}</p>
                <Link to="/admin/quizzes" className={buttonClass('link')}>
                  {t('admin.dashboard.toQuizzes')}
                </Link>
              </Card>
            )}
            {isAdmin && (
              <Card>
                <h2 className="text-lg font-semibold">{t('admin.info.title')}</h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="primary">{t(`admin.info.registrationModes.${registrationMode}`)}</Badge>
                  <Badge>{t(`admin.info.roomCreationModes.${roomCreation}`)}</Badge>
                  <Badge>{t(`admin.info.roomJoinModes.${roomJoin}`)}</Badge>
                  <Badge tone={mailEnabled ? 'success' : 'neutral'}>
                    {t(mailEnabled ? 'admin.info.mailOn' : 'admin.info.mailOff')}
                  </Badge>
                </div>
                <Link to="/admin/info" className={`mt-2 ${buttonClass('link')}`}>
                  {t('admin.info.open')}
                </Link>
              </Card>
            )}
          </div>

          <h2 className="mb-3 text-lg font-semibold">{t('admin.dashboard.activeRooms')}</h2>
          {rooms.length === 0 ? (
            <EmptyState>{t('admin.dashboard.noRooms')}</EmptyState>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {rooms.map((room) => (
                <RoomCard key={room.code} room={room} onChanged={fetchData} onError={setError} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
