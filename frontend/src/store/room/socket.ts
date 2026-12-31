/** The socket of the current room and the one way to send on it. */
import type { Socket } from 'socket.io-client'
import type { ErrorCode } from '@lectureflow/shared/errors'
import type {
  Ack,
  ClientEvent,
  ClientEvents,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@lectureflow/shared/events'
import { useToastStore } from '../useToastStore'

export type RoomSocket = Socket<ServerToClientEvents, ClientToServerEvents>

const TIMEOUT_MS = 5000

export class EventError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly retryAfter?: number,
  ) {
    super(code)
  }
}

export const connection: {
  socket: RoomSocket | null
  /** Only then may events be sent; the server refuses them otherwise. */
  joined: boolean
  rejoin: () => void
} = { socket: null, joined: false, rejoin: () => {} }

/** Sends an event and waits for the answer. Failures are thrown as `EventError`. */
export async function send<E extends ClientEvent>(
  socket: RoomSocket,
  event: E,
  payload: ClientEvents[E][0],
): Promise<ClientEvents[E][1]> {
  const emitter = socket.timeout(TIMEOUT_MS) as unknown as {
    emitWithAck: (event: string, payload: unknown) => Promise<Ack<ClientEvents[E][1]>>
  }
  let answer: Ack<ClientEvents[E][1]>
  try {
    answer = await emitter.emitWithAck(event, payload)
  } catch {
    throw new EventError('UNREACHABLE')
  }
  if (!answer.ok) throw new EventError(answer.error.code, answer.error.retryAfter)
  return answer.data
}

/** `send` for the features: shows what went wrong and resolves with whether it worked. */
export async function emit<E extends ClientEvent>(event: E, payload: ClientEvents[E][0]): Promise<boolean> {
  const { showError } = useToastStore.getState()
  // Not sent now means not sent later either: nothing is queued while offline.
  if (!connection.socket || !connection.joined) {
    showError('UNREACHABLE')
    return false
  }
  try {
    await send(connection.socket, event, payload)
    return true
  } catch (err) {
    const code = err instanceof EventError ? err.code : 'INTERNAL'
    showError(code)
    // Our role or membership is not what we think: ask again.
    if (code === 'UNAUTHORIZED' || code === 'NOT_JOINED' || code === 'LOGIN_REQUIRED') connection.rejoin()
    return false
  }
}
