import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, Pencil, Trash2 } from 'lucide-react'
import { LIMITS, ROOM_LIFETIME_HOURS } from '@lectureflow/shared/limits'
import api from '../../lib/api'
import { errorText } from '../../lib/errorText'

export interface Room {
  code: string
  name: string
  createdAt: number
  expiresAt: number
  ownerId: string
  hasActiveQuiz: boolean
}

interface RoomCardProps {
  room: Room
  onChanged: () => Promise<void>
  onError: (message: string) => void
}

/** Minutes until the room ends, updated while the page is open. */
function useMinutesLeft(expiresAt: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return Math.max(Math.ceil((expiresAt - now) / 60_000), 0)
}

export function RoomCard({ room, onChanged, onError }: RoomCardProps) {
  const { t } = useTranslation()
  const [name, setName] = useState<string | null>(null)
  const minutes = useMinutesLeft(room.expiresAt)
  const time = [
    [Math.floor(minutes / 1440), 'd'],
    [Math.floor((minutes % 1440) / 60), 'h'],
    [minutes % 60, 'min'],
  ]
    .filter(([value]) => value)
    .map((part) => part.join(' '))
    .join(' ')

  const run = async (change: () => Promise<unknown>) => {
    try {
      await change()
    } catch (err) {
      onError(errorText(t, err))
    }
    await onChanged()
  }

  const rename = (e: FormEvent) => {
    e.preventDefault()
    const next = name ?? ''
    setName(null)
    void run(() => api.patch(`/rooms/${room.code}`, { name: next.trim() }))
  }

  const closeRoom = () => {
    if (!window.confirm(t('admin.dashboard.closeConfirm', { code: room.code.toUpperCase() }))) return
    void run(() => api.delete(`/rooms/${room.code}`))
  }

  const action = 'flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium transition hover:bg-gray-50'

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
      {name === null ? (
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-lg font-bold text-gray-900">{room.name || room.code.toUpperCase()}</h3>
          <button
            onClick={() => setName(room.name)}
            className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            title={t('admin.dashboard.rename')}
          >
            <Pencil className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <form onSubmit={rename} className="flex gap-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setName(null)}
            maxLength={LIMITS.roomName}
            aria-label={t('admin.dashboard.roomName')}
            className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-1 text-sm"
          />
          <button type="submit" className={action}>
            {t('common.save')}
          </button>
        </form>
      )}
      <p className="mt-1 text-sm text-gray-500">
        {t('admin.dashboard.roomCode')}: <span className="font-mono">{room.code.toUpperCase()}</span>
      </p>
      {room.hasActiveQuiz && (
        <span className="mt-1 inline-block rounded bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700">
          {t('admin.dashboard.quizActive')}
        </span>
      )}
      <p className="mt-2 text-xs text-gray-400">{t('admin.dashboard.remaining', { time: time || '0 min' })}</p>
      <Link
        to={`/room/${room.code}`}
        target="_blank"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
      >
        {t('admin.dashboard.joinRoom')}
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
      <div className="mt-2 flex justify-between gap-2">
        <button
          onClick={() => void run(() => api.post(`/rooms/${room.code}/extend`, { hours: ROOM_LIFETIME_HOURS }))}
          className={`${action} text-gray-700`}
        >
          <Clock className="h-3.5 w-3.5" />
          {t('admin.dashboard.extend', { hours: ROOM_LIFETIME_HOURS })}
        </button>
        <button onClick={closeRoom} className={`${action} text-red-600`}>
          <Trash2 className="h-3.5 w-3.5" />
          {t('admin.dashboard.close')}
        </button>
      </div>
    </div>
  )
}
