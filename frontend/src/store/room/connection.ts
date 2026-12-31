import { io } from 'socket.io-client'
import type { JoinResult } from '@lectureflow/shared/events'
import type { RoomInfo } from '../../features/room/types'
import { forgetRooms, rememberRoom } from '../../lib/recentRooms'
import { hostKeyName, readHostKey, storage } from '../../lib/storage'
import { useAuthStore } from '../useAuthStore'
import { useToastStore } from '../useToastStore'
import { defaultChatOptions, listenToChat } from './chat'
import { allFeatures, listenToFeatures, noPulse, pulseFrom } from './features'
import { listenToPolls } from './polls'
import { listenToPresent } from './present'
import { listenToQuiz, quizFrom } from './quiz'
import { connection, EventError, send, type RoomSocket } from './socket'
import type { Slice } from './store'

export type RoomStatus = 'connecting' | 'joined' | 'reconnecting' | 'notFound' | 'closed' | 'loginRequired' | 'full' | 'denied'

export interface ConnectionSlice {
  status: RoomStatus
  room: RoomInfo | null
  isHost: boolean
  /** Only known to the host. */
  participants: number | null
  /** As `presenter` this window is the projector, which only watches. */
  connectToRoom: (code: string, as?: 'presenter') => void
  disconnect: () => void
}

const RETRY_SECONDS = 3
const FULL_RETRY_SECONDS = 10

// Kept per browser, so that a reload and a second tab are the same participant.
const tokenKey = (code: string) => `lf-participant:${code}`
const empty = { room: null, isHost: false, participants: null, messages: [], chatOptions: defaultChatOptions, polls: [], quiz: null, present: null, features: allFeatures, pulse: noPulse }

function close() {
  connection.socket?.disconnect()
  connection.socket = null
  connection.joined = false
  connection.rejoin = () => {}
}

export const createConnectionSlice: Slice<ConnectionSlice> = (set, get) => ({
  status: 'connecting',
  room: null,
  isHost: false,
  participants: null,

  connectToRoom: (code, as) => {
    close()
    set({ ...empty, status: 'connecting' })

    // A logged-in host is recognised by the cookie sent with the handshake.
    // After a restart everybody comes back: spread out, but within a few seconds.
    const socket: RoomSocket = io({
      autoConnect: false,
      transports: ['websocket'],
      reconnectionDelayMax: 4000,
      randomizationFactor: 0.5,
    })
    /** Events that arrive before the answer to joining, `null` afterwards. */
    let early: (() => void)[] | null = []
    let attempt = 0

    // Each handler is wrapped, so that the features need not know about this.
    const buffered = {
      on: (event: string, handler: (payload: never) => void) => {
        socket.on(event as 'quiz:ended', (payload) => {
          const apply = () => handler(payload as never)
          if (early) early.push(apply)
          else apply()
        })
      },
    } as unknown as RoomSocket
    listenToChat(buffered, set)
    listenToPolls(buffered, set)
    listenToQuiz(buffered, set)
    listenToPresent(buffered, set)
    listenToFeatures(buffered, set)

    const gone = (status: 'notFound' | 'closed') => {
      storage(() => localStorage.removeItem(tokenKey(code)))
      storage(() => localStorage.removeItem(hostKeyName(code)))
      forgetRooms([code.toLowerCase()])
      close()
      set({ ...empty, status })
    }

    const join = async () => {
      const current = ++attempt
      const stale = () => current !== attempt || connection.socket !== socket
      early ??= []
      connection.joined = false
      let result: JoinResult
      try {
        const participantToken = as ? undefined : (storage(() => localStorage.getItem(tokenKey(code))) ?? undefined)
        result = await send(socket, 'room:join', { code, participantToken, hostKey: readHostKey(code), as })
      } catch (err) {
        // Without a connection, the next `connect` tries again.
        if (stale() || !socket.connected) return
        const { code: reason, retryAfter } = err as EventError
        if (reason === 'ROOM_NOT_FOUND') return gone(get().room ? 'closed' : 'notFound')
        if (reason === 'LOGIN_REQUIRED' || (as && reason === 'UNAUTHORIZED')) {
          // Whatever we thought, this browser has no login: otherwise the login page sends us back.
          useAuthStore.setState({ user: null })
          close()
          return set({ ...empty, status: 'loginRequired' })
        }
        if (as && reason === 'FORBIDDEN') {
          close()
          return set({ ...empty, status: 'denied' })
        }
        const full = reason === 'ROOM_FULL'
        if (full) set({ ...empty, status: 'full' })
        else useToastStore.getState().showError(reason)
        setTimeout(() => {
          if (!stale() && socket.connected) void join()
        }, (full ? FULL_RETRY_SECONDS : (retryAfter ?? RETRY_SECONDS)) * 1000)
        return
      }
      if (stale()) return

      const { role, participantToken, snapshot } = result
      if (participantToken) storage(() => localStorage.setItem(tokenKey(code), participantToken))
      const { participants = null, ...room } = snapshot.room
      if (!as) rememberRoom(room)
      set({
        status: 'joined',
        room,
        participants,
        isHost: role === 'host',
        messages: snapshot.chat,
        chatOptions: snapshot.chatOptions,
        polls: snapshot.polls,
        // The previous state is kept over a reconnect.
        quiz: quizFrom(room.code, snapshot.quiz, get().quiz),
        present: snapshot.present ?? null,
        features: snapshot.features,
        pulse: pulseFrom(snapshot.pulse),
      })
      connection.joined = true
      const missed = early ?? []
      early = null
      missed.forEach((apply) => apply())
    }

    socket.on('connect', () => void join())
    socket.on('disconnect', (reason) => {
      connection.joined = false
      early = []
      if (get().status === 'joined') set({ status: 'reconnecting' })
      // The login ended. Socket.io does not come back by itself after the
      // server closed the connection, so rejoin as whoever we are now.
      if (reason === 'io server disconnect') {
        setTimeout(() => connection.socket === socket && socket.connect(), Math.random() * 2000)
      }
    })
    socket.on('room:closed', () => gone('closed'))
    socket.on('room:updated', (update) => set(({ room }) => (room ? { room: { ...room, ...update } } : {})))
    socket.on('room:participants', ({ count }) => set({ participants: count }))

    connection.socket = socket
    connection.rejoin = () => void join()
    socket.connect()
  },

  disconnect: () => {
    close()
    set({ ...empty, status: 'connecting' })
  },
})
