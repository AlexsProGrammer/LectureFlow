/** `pnpm test:load --url https://quiz.example.org --allow quiz.example.org` */
import { writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { Client, stats } from './client.js'
import { joinAll, scenarios, summarize, type Options, type Room } from './scenarios.js'

const HELP = `Options:
  --url            address of the server
  --allow          the same host (and port) again, so that nothing is loaded by mistake
  --origin         PUBLIC_URL of the server, if it differs from --url
  --scenario       ${Object.keys(scenarios).join(', ')} (default join)
  --participants   default 100
  --ramp           seconds until all have joined, default 30
  --window         seconds in which votes and answers arrive, default 5
  --duration       seconds of the lecture scenario, default 600
  --during         command to run while the restart scenario answers
  --out            write the report to this JSON file
Login of an account that may create rooms: LOADTEST_USER and LOADTEST_PASSWORD.`

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    url: { type: 'string' },
    allow: { type: 'string' },
    origin: { type: 'string' },
    scenario: { type: 'string', default: 'join' },
    participants: { type: 'string', default: '100' },
    ramp: { type: 'string', default: '30' },
    window: { type: 'string', default: '5' },
    duration: { type: 'string', default: '600' },
    during: { type: 'string' },
    out: { type: 'string' },
    help: { type: 'boolean' },
  },
})

const stop = (message: string): never => {
  console.error(message)
  process.exit(2)
}

const { LOADTEST_USER: username, LOADTEST_PASSWORD: password } = process.env
if (values.help || !values.url) stop(HELP)
const url = new URL(values.url!)
if (values.allow !== url.host) stop(`Refusing to load ${url.host}: add --allow ${url.host} if that is really meant.`)
const scenario = scenarios[values.scenario] ?? stop(`Unknown scenario.\n${HELP}`)
if (!username || !password) stop('Set LOADTEST_USER and LOADTEST_PASSWORD.')

const count = (name: 'participants' | 'ramp' | 'window' | 'duration') => {
  const value = Number(values[name])
  return Number.isFinite(value) && value > 0 ? value : stop(`--${name} must be a positive number`)
}
const options: Options = {
  url: url.origin,
  origin: values.origin ?? url.origin,
  participants: count('participants'),
  ramp: count('ramp'),
  window: count('window'),
  duration: count('duration'),
  during: values.during,
}

async function request(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const res = await fetch(options.url + path, {
    ...init,
    headers: { origin: options.origin, ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
  })
  if (!res.ok) stop(`${init.method ?? 'GET'} ${path} answered ${res.status}: ${await res.text()}`)
  return res
}

const login = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
const cookie = login.headers.getSetCookie()[0].split(';')[0]
const created = await request('/api/rooms', { method: 'POST', body: '{}', headers: { cookie } })
const { code } = (await created.json()) as { code: string }

const room: Room = {
  code,
  host: new Client(options, code, cookie),
  students: Array.from({ length: options.participants }, () => new Client(options, code)),
  api: async <T>(path: string) => (await request(path, { headers: { cookie } })).json() as Promise<T>,
}

let failed = true
try {
  if (!(await room.host.connect())) stop('The host could not join.')
  stats.times.clear()
  await joinAll(room, options)
  const checks = await scenario(options, room, cookie)
  const report = {
    date: new Date().toISOString(),
    scenario: values.scenario,
    participants: options.participants,
    ramp: options.ramp,
    window: options.window,
    ...summarize(options.participants),
    checks,
  }
  console.log(JSON.stringify(report, null, 2))
  if (values.out) await writeFile(values.out, `${JSON.stringify(report, null, 2)}\n`)
  failed = stats.errors.size > 0 || checks.length === 0 || checks.some((check) => check.expected !== check.actual)
} finally {
  room.students.forEach((student) => student.close())
  room.host.close()
  await fetch(`${options.url}/api/rooms/${code}`, { method: 'DELETE', headers: { cookie, origin: options.origin } }).catch(() => {})
}
process.exit(failed ? 1 : 0)
