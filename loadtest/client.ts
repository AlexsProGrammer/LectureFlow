/** One simulated browser: it keeps its identity, comes back after a disconnect and counts what it receives. */
import { setTimeout as sleep } from 'node:timers/promises'
import { io, type Socket } from 'socket.io-client'
import type { Ack, ClientEvent, ClientEvents, JoinResult } from '@lectureflow/shared'

export interface Target {
  url: string
  /** The server's `PUBLIC_URL`. */
  origin: string
}

export const stats = {
  /** Milliseconds, per kind of confirmation. */
  times: new Map<string, number[]>(),
  errors: new Map<string, number>(),
  received: 0,
  bytes: 0,
}

export const record = (kind: string, ms: number) => {
  const list = stats.times.get(kind)
  if (list) list.push(ms)
  else stats.times.set(kind, [ms])
}
export const fail = (what: string) => stats.errors.set(what, (stats.errors.get(what) ?? 0) + 1)

/** How long one confirmation may take, restarts of the server included. */
const GIVE_UP_MS = 60_000

export class Client {
  socket: Socket
  joined = false
  snapshot?: JoinResult['snapshot']
  private token?: string
  private leftAt?: number

  constructor(
    target: Target,
    private code: string,
    cookie?: string,
  ) {
    this.socket = io(target.url, {
      autoConnect: false,
      transports: ['websocket'],
      // One connection each, as separate devices have.
      forceNew: true,
      reconnectionDelayMax: 4000,
      randomizationFactor: 0.5,
      extraHeaders: { origin: target.origin, ...(cookie ? { cookie } : {}) },
    })
    this.socket.on('connect', () => {
      this.socket.io.engine.on('packet', (packet) => {
        if (packet.type !== 'message') return
        stats.received++
        stats.bytes += typeof packet.data === 'string' ? Buffer.byteLength(packet.data) : 0
      })
      void this.rejoin()
    })
    this.socket.on('disconnect', (reason) => {
      this.joined = false
      if (reason !== 'io client disconnect') this.leftAt ??= performance.now()
      if (reason === 'io server disconnect') setTimeout(() => this.socket.connect(), Math.random() * 2000)
    })
  }

  private async rejoin() {
    try {
      const answer: Ack<JoinResult> = await this.socket
        .timeout(30_000)
        .emitWithAck('room:join', { code: this.code, participantToken: this.token })
      if (!answer.ok) return fail(`room:join ${answer.error.code}`)
      this.token = answer.data.participantToken
      this.snapshot = answer.data.snapshot
      this.joined = true
      if (this.leftAt) record('away', performance.now() - this.leftAt)
      this.leftAt = undefined
    } catch {
      fail('room:join timeout')
    }
  }

  async connect(): Promise<boolean> {
    const started = performance.now()
    this.socket.connect()
    while (!this.joined) {
      if (performance.now() - started > GIVE_UP_MS) return false
      await sleep(10)
    }
    record('join', performance.now() - started)
    return true
  }

  /**
   * Sends until the server has answered, as a person would press again. Returns
   * the data, or `null` if it was refused or never answered.
   */
  async confirm<E extends ClientEvent>(event: E, payload: ClientEvents[E][0]): Promise<ClientEvents[E][1] | null> {
    const started = performance.now()
    let retried = false
    while (performance.now() - started < GIVE_UP_MS) {
      if (this.joined) {
        try {
          const answer: Ack<ClientEvents[E][1]> = await this.socket.timeout(5000).emitWithAck(event, payload)
          // The first try arrived, only its answer was lost.
          const stored = !answer.ok && retried && ['ALREADY_ANSWERED', 'ALREADY_VOTED'].includes(answer.error.code)
          if (answer.ok || stored) {
            record(event, performance.now() - started)
            return answer.ok ? answer.data : ({} as ClientEvents[E][1])
          }
          fail(`${event} ${answer.error.code}`)
          return null
        } catch {
          retried = true
        }
      }
      await sleep(50)
    }
    fail(`${event} timeout`)
    return null
  }

  close() {
    this.socket.disconnect()
  }
}
