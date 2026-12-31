/** What the participants do. Every scenario ends by comparing what was confirmed with what was stored. */
import { exec } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Poll, PulseSummary, QuizState, Run, RunSummary } from '@lectureflow/shared'
import { Client, fail, record, stats, type Target } from './client.js'

export interface Options extends Target {
  participants: number
  /** Seconds until everybody has joined, and in which votes and answers arrive. */
  ramp: number
  window: number
  /** Seconds, for `lecture`. */
  duration: number
  /** Run in the middle of the answers of `restart`, such as a command that restarts the server. */
  during?: string
}

export interface Room {
  code: string
  host: Client
  students: Client[]
  /** REST requests as the host. */
  api: <T>(path: string) => Promise<T>
}

export interface Check {
  name: string
  expected: number
  actual: number
}

/** Each student at a random moment within the window. */
const spread = <T>(students: Client[], seconds: number, act: (student: Client, i: number) => Promise<T>) =>
  Promise.all(students.map(async (student, i) => {
    await sleep(Math.random() * seconds * 1000)
    return act(student, i)
  }))

export async function joinAll({ students }: Room, options: Options) {
  await spread(students, options.ramp, async (student) => {
    if (!(await student.connect())) fail('never joined')
  })
}

/** A new look at the room, as a reload of the host's page gives. */
async function freshSnapshot(options: Options, room: Room, cookie: string) {
  const observer = new Client(options, room.code, cookie)
  await observer.connect()
  observer.close()
  return observer.snapshot!
}

/** Time from the last confirmation until the host has seen `total`. */
function hostSees(host: Client, event: string, read: (payload: never) => number, total: () => number) {
  let seen = 0
  let at = 0
  const listen = (payload: unknown) => {
    seen = read(payload as never)
    at = performance.now()
  }
  host.socket.on(event, listen)
  return async (lastConfirmed: number) => {
    for (let i = 0; i < 100 && seen < total(); i++) await sleep(20)
    host.socket.off(event, listen)
    if (seen < total()) fail(`host never saw all of ${event}`)
    else record('host result', Math.max(at - lastConfirmed, 0))
  }
}

async function poll(options: Options, room: Room, cookie: string): Promise<Check[]> {
  const { host, students } = room
  const created = await host.confirm('poll:create', { question: 'Load test', options: ['a', 'b', 'c'], showResults: 'afterVote' })
  if (!created) return []
  let shown: Poll | undefined
  host.socket.once('poll:created', (next: Poll) => (shown = next))
  for (let i = 0; i < 100 && !shown; i++) {
    shown = (await freshSnapshot(options, room, cookie)).polls.find((entry) => entry.id === created.id)
  }
  const ids = shown!.options.map((option) => option.id)

  let confirmed = 0
  let last = 0
  const sees = hostSees(host, 'poll:results', (r: { total: number }) => r.total, () => confirmed)
  await spread(students, options.window, async (student, i) => {
    if (await student.confirm('poll:vote', { pollId: created.id, optionId: ids[i % ids.length] })) {
      confirmed++
      last = performance.now()
    }
  })
  await sees(last)
  const stored = (await freshSnapshot(options, room, cookie)).polls.find((entry) => entry.id === created.id)!
  return [{ name: 'votes', expected: confirmed, actual: stored.total ?? 0 }]
}

async function quiz(options: Options, room: Room, cookie: string, restart = false): Promise<Check[]> {
  const { host, students, api } = room
  const title = `Load test ${Date.now()}`
  if (!(await host.confirm('quiz:startAdhoc', {
    title,
    question: {
      type: 'single_choice',
      content: 'Load test',
      options: ['a', 'b', 'c', 'd'].map((id) => ({ id, text: id })),
      correctOptionIds: ['a'],
    },
  }))) return []
  let state: QuizState | null = null
  for (let i = 0; i < 100 && !state?.question; i++) state = (await freshSnapshot(options, room, cookie)).quiz
  const questionId = state!.question!.id

  let confirmed = 0
  let last = 0
  const sees = hostSees(
    host,
    'quiz:results',
    (r: { counts: Record<string, number> }) => Object.values(r.counts).reduce((a, b) => a + b, 0),
    () => confirmed,
  )
  const window = restart ? Math.max(options.window, 30) : options.window
  const disturb = restart && options.during
    ? sleep((window / 3) * 1000).then(
        () => new Promise<void>((resolve) => exec(options.during!, (error) => {
          if (error) fail(`--during failed: ${error.message.split('\n')[0]}`)
          resolve()
        })),
      )
    : undefined
  await spread(students, window, async (student, i) => {
    if (await student.confirm('quiz:answer', { questionId, optionIds: ['abcd'[i % 4]] })) {
      confirmed++
      last = performance.now()
    }
  })
  await disturb
  if (!restart) await sees(last)
  else for (let i = 0; i < 600 && !(host.joined && students.every((s) => s.joined)); i++) await sleep(100)

  await host.confirm('quiz:reveal', { expectedIndex: 0 })
  await host.confirm('quiz:next', { expectedIndex: 0 })
  const run = (await api<RunSummary[]>('/api/runs')).find((entry) => entry.title === title)
  const stored = run ? (await api<Run>(`/api/runs/${run.id}`)).questions[0].results.answered : 0
  await host.confirm('quiz:end', {})
  return [
    { name: 'answers', expected: confirmed, actual: stored },
    ...(restart ? [{ name: 'back after restart', expected: students.length, actual: students.filter((s) => s.joined).length }] : []),
  ]
}

async function chat(options: Options, room: Room, cookie: string): Promise<Check[]> {
  const before = (await freshSnapshot(options, room, cookie)).chat.length
  // One in ten writes, the rest reads.
  const writers = room.students.filter((_, i) => i % 10 === 0)
  const sent = await spread(writers, options.window, (student) =>
    student.confirm('chat:send', { text: 'A question of an ordinary length, as they come in during a lecture.' }),
  )
  const ids = sent.flatMap((answer) => (answer ? [answer.id] : []))
  if (ids.length) {
    await spread(room.students, options.window, (student, i) =>
      writers.includes(student)
        ? Promise.resolve(null)
        : student.confirm('chat:upvote', { id: ids[i % ids.length], on: true }),
    )
  }
  const after = (await freshSnapshot(options, room, cookie)).chat.length
  return [{ name: 'messages', expected: ids.length, actual: after - before }]
}

async function lecture(options: Options, room: Room, cookie: string): Promise<Check[]> {
  const start = Date.now()
  const totals = new Map<string, Check>()
  let summary: PulseSummary | undefined
  room.host.socket.on('pulse:state', (next: PulseSummary) => (summary = next))
  for (let round = 0; round < 10; round++) {
    const step = [chat, poll, quiz][round % 3]
    for (const check of await step(options, room, cookie)) {
      const total = totals.get(check.name) ?? { name: check.name, expected: 0, actual: 0 }
      totals.set(check.name, { ...total, expected: total.expected + check.expected, actual: total.actual + check.actual })
    }
    await spread(room.students.filter((_, i) => i % 5 === 0), 5, (student) => student.confirm('pulse:press', { kind: 'lost' }))
    // Ten rounds in all, as a lecture has pauses, and a room keeps only so many polls and messages.
    await sleep(Math.max(start + ((round + 1) * options.duration * 1000) / 10 - Date.now(), 0))
    console.log(`round ${round + 1} done, host saw ${summary?.active ?? '?'} participants`)
  }
  return [...totals.values()]
}

/** Every connection drops at the same moment, as when the Wi-Fi of the hall does. */
async function reconnect(_options: Options, { students }: Room): Promise<Check[]> {
  const started = performance.now()
  for (const student of students) student.socket.io.engine.close()
  const back = await Promise.all(students.map(async (student) => {
    // The close is noticed a tick later.
    await sleep(100)
    while (!student.joined && performance.now() - started < 60_000) await sleep(10)
    if (student.joined) record('reconnect', performance.now() - started)
    return student.joined
  }))
  return [{ name: 'back', expected: students.length, actual: back.filter(Boolean).length }]
}

export const scenarios: Record<string, (options: Options, room: Room, cookie: string) => Promise<Check[]>> = {
  join: async (_options, { students }) => [
    { name: 'joined', expected: students.length, actual: students.filter((s) => s.joined).length },
  ],
  poll,
  quiz,
  chat,
  lecture,
  reconnect,
  restart: (options, room, cookie) => quiz(options, room, cookie, true),
}

export function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(Math.ceil((p / 100) * sorted.length), sorted.length) - 1]
}

export function summarize(students: number) {
  return {
    times: Object.fromEntries(
      [...stats.times].map(([kind, values]) => [kind, {
        n: values.length,
        p50: Math.round(percentile(values, 50)),
        p95: Math.round(percentile(values, 95)),
        p99: Math.round(percentile(values, 99)),
      }]),
    ),
    messagesPerClient: Math.round(stats.received / students),
    kilobytesPerClient: Math.round(stats.bytes / students / 1024),
    errors: Object.fromEntries(stats.errors),
  }
}
