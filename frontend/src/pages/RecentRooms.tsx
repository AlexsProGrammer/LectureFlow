import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { buttonClass } from '../components/ui/styles'
import api from '../lib/api'
import { forgetRooms, recentRooms, type RecentRoom } from '../lib/recentRooms'
import { groupCode } from '../lib/roomCode'

/** Rooms of earlier visits that are still open. */
export function RecentRooms() {
  const { t } = useTranslation()
  const [rooms, setRooms] = useState<RecentRoom[]>([])

  useEffect(() => {
    const known = recentRooms()
    if (!known.length) return
    api.post<{ codes: string[] }>('/rooms/lookup', { codes: known.map((room) => room.code) }).then(
      ({ data }) => {
        forgetRooms(known.map((room) => room.code).filter((code) => !data.codes.includes(code)))
        setRooms(known.filter((room) => data.codes.includes(room.code)))
      },
      () => {},
    )
  }, [])

  if (!rooms.length) return null

  const clear = () => {
    forgetRooms(rooms.map((room) => room.code))
    setRooms([])
  }

  return (
    <section aria-labelledby="recent" className="border-t border-line pt-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="recent" className="text-sm font-semibold text-fg-soft">
          {t('lobby.recent')}
        </h2>
        <Button variant="link" onClick={clear}>
          {t('lobby.clearRecent')}
        </Button>
      </div>
      <ul className="space-y-1">
        {rooms.map((room) => (
          <li key={room.code}>
            <Link to={`/room/${room.code}`} className={buttonClass('secondary', 'w-full !justify-between')}>
              <span className="min-w-0 truncate">{room.name || t('room.title')}</span>
              <span className="shrink-0 font-mono">{groupCode(room.code)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
