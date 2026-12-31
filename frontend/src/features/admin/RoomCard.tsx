import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, Pencil, Trash2 } from 'lucide-react'
import { LIMITS, ROOM_EXTEND_HOURS } from '@lectureflow/shared/limits'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { buttonClass } from '../../components/ui/styles'
import api from '../../lib/api'
import { errorText } from '../../lib/errorText'
import { formatDuration } from '../../lib/format'
import { confirm } from '../../store/useConfirmStore'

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
  const { t, i18n } = useTranslation()
  const [name, setName] = useState<string | null>(null)
  const minutes = useMinutesLeft(room.expiresAt)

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

  const closeRoom = async () => {
    const message = t('admin.dashboard.closeConfirm', { code: room.code.toUpperCase() })
    if (!(await confirm({ message, confirmLabel: t('admin.dashboard.close'), danger: true }))) return
    void run(() => api.delete(`/rooms/${room.code}`))
  }

  return (
    <Card>
      {name === null ? (
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-lg font-bold">{room.name || room.code.toUpperCase()}</h3>
          <IconButton label={t('admin.dashboard.rename')} onClick={() => setName(room.name)}>
            <Pencil aria-hidden className="h-4 w-4" />
          </IconButton>
        </div>
      ) : (
        <form onSubmit={rename} className="flex gap-2">
          <Input
            label={t('admin.dashboard.roomName')}
            hideLabel
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setName(null)}
            maxLength={LIMITS.roomName}
            className="flex-1"
          />
          <Button type="submit">{t('common.save')}</Button>
        </form>
      )}
      <p className="mt-1 text-sm text-muted">
        {t('admin.dashboard.roomCode')}: <span className="font-mono">{room.code.toUpperCase()}</span>
      </p>
      {room.hasActiveQuiz && <Badge tone="primary">{t('admin.dashboard.quizActive')}</Badge>}
      <p className="mt-2 text-xs text-muted">
        {t('admin.dashboard.remaining', { time: formatDuration(minutes, i18n.language) })}
      </p>
      <Link to={`/room/${room.code}`} target="_blank" className={buttonClass('secondary', 'mt-3 w-full')}>
        {t('admin.dashboard.joinRoom')}
        <ArrowRight aria-hidden className="h-3.5 w-3.5" />
      </Link>
      <div className="mt-2 flex flex-wrap justify-between gap-2">
        <Button onClick={() => void run(() => api.post(`/rooms/${room.code}/extend`, { hours: ROOM_EXTEND_HOURS }))}>
          <Clock aria-hidden className="h-3.5 w-3.5" />
          {t('admin.dashboard.extend', { hours: ROOM_EXTEND_HOURS })}
        </Button>
        <Button variant="danger" onClick={() => void closeRoom()}>
          <Trash2 aria-hidden className="h-3.5 w-3.5" />
          {t('admin.dashboard.close')}
        </Button>
      </div>
    </Card>
  )
}
