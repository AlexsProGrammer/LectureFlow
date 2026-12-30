import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Field'
import { EmptyState, ErrorState, Spinner } from '../components/ui/States'
import { buttonClass } from '../components/ui/styles'
import { RoomCard, type Room } from '../features/admin/RoomCard'
import { canCreateRooms } from '../lib/access'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

export function AdminDashboardPage() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const roomCreation = useConfigStore((state) => state.roomCreation)
  const mayCreate = canCreateRooms(user, { roomCreation })
  const [rooms, setRooms] = useState<Room[] | null>(null)
  const [quizCount, setQuizCount] = useState(0)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [createdCode, setCreatedCode] = useState<string | null>(null)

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

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault()
    try {
      setCreating(true)
      setError(null)
      const res = await api.post('/rooms', { name: name.trim() })
      setCreatedCode(res.data.code)
      setName('')
      await fetchData()
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setCreating(false)
    }
  }

  const retry = () => {
    setError(null)
    void fetchData()
  }

  return (
    <div className="p-4 sm:p-6">
      <PageHeader title={t('admin.dashboard.title')}>
        {mayCreate && (
          <form onSubmit={handleCreateRoom} className="flex flex-wrap items-center gap-2">
            <Input
              label={t('admin.dashboard.roomName')}
              hideLabel
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={LIMITS.roomName}
              placeholder={t('admin.dashboard.roomName')}
              className="w-64 max-w-full"
            />
            <Button type="submit" variant="primary" disabled={creating}>
              <Plus aria-hidden className="h-4 w-4" />
              {creating ? t('common.loading') : t('admin.dashboard.createRoom')}
            </Button>
          </form>
        )}
      </PageHeader>

      {error && rooms && <p role="alert" className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {createdCode && (
        <p role="status" className="mb-4 rounded-lg bg-success-soft p-3 text-sm text-success">
          {t('admin.dashboard.roomCreated')}: <strong>{createdCode.toUpperCase()}</strong>
        </p>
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
