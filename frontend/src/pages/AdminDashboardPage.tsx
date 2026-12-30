import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Plus, Loader2 } from 'lucide-react'
import { LIMITS } from '@lectureflow/shared/limits'
import { RoomCard, type Room } from '../features/admin/RoomCard'
import api from '../lib/api'
import { errorText } from '../lib/errorText'
import { canCreateRooms } from '../lib/access'
import { useAuthStore } from '../store/useAuthStore'
import { useConfigStore } from '../store/useConfigStore'

export function AdminDashboardPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const roomCreation = useConfigStore((state) => state.roomCreation)
  const mayCreate = canCreateRooms(user, { roomCreation })
  const [rooms, setRooms] = useState<Room[]>([])
  const [quizCount, setQuizCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [createdCode, setCreatedCode] = useState<string | null>(null)

  const fetchData = async () => {
    try {
      const [roomsRes, quizzesRes] = await Promise.all([
        api.get('/rooms'),
        api.get('/quizzes'),
      ])
      setRooms(roomsRes.data)
      setQuizCount(quizzesRes.data.length)
    } catch (err) {
      setError(errorText(t, err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  const handleCreateRoom = async () => {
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

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        <span className="ml-2 text-gray-600">{t('common.loading')}</span>
      </div>
    )
  }

  return (
    <div className="p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.dashboard.title')}</h1>
        {mayCreate && <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.roomName}
            placeholder={t('admin.dashboard.roomName')}
            aria-label={t('admin.dashboard.roomName')}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
          <button
            onClick={handleCreateRoom}
            disabled={creating}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {creating ? t('common.loading') : t('admin.dashboard.createRoom')}
          </button>
        </div>}
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>
      )}

      {createdCode && (
        <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700">
          {t('admin.dashboard.roomCreated')}: <strong>{createdCode.toUpperCase()}</strong>
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-800">{t('admin.dashboard.rooms')}</h2>
          <p className="mt-2 text-3xl font-bold text-indigo-600">{rooms.length}</p>
          <p className="text-sm text-gray-500">{t('admin.dashboard.active')}</p>
        </div>
        {mayCreate && <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-800">{t('admin.dashboard.totalQuizzes')}</h2>
          <p className="mt-2 text-3xl font-bold text-indigo-600">{quizCount}</p>
          <button
            onClick={() => navigate('/admin/quizzes')}
            className="mt-2 text-sm text-indigo-600 transition hover:text-indigo-800"
          >
            {t('admin.quizzes.title')} &rarr;
          </button>
        </div>}
      </div>

      <h2 className="mb-3 text-lg font-semibold text-gray-800">{t('admin.dashboard.rooms')}</h2>
      {rooms.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
          <p className="text-gray-500">{t('admin.dashboard.noRooms')}</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => (
            <RoomCard key={room.code} room={room} onChanged={fetchData} onError={setError} />
          ))}
        </div>
      )}
    </div>
  )
}
