import { Navigate, useParams } from 'react-router-dom'
import { parseRoomInput } from '../lib/roomCode'

/** `/j/K7M-PQ2`, short enough to write on a board. */
export function ShortLink() {
  const { code = '' } = useParams<{ code: string }>()
  return <Navigate to={`/room/${encodeURIComponent(parseRoomInput(code).code)}`} replace />
}
