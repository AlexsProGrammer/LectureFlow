/** A quick check that nothing broke: a quiz with 100 participants against a throwaway server. */
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { applyTestEnv, testEnv } from '../backend/test/testEnv.js'

const PORT = 53100
const url = `http://127.0.0.1:${PORT}`
const root = fileURLToPath(new URL('..', import.meta.url))

applyTestEnv()
const env = { ...process.env, ...testEnv, APP_PORT: String(PORT) }
const prepared = spawnSync('pnpm', ['--filter', '@lectureflow/backend', 'test:prepare'], { cwd: root, env, stdio: 'inherit' })
if (prepared.status !== 0) process.exit(1)

const server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
  cwd: `${root}backend`,
  env,
  stdio: ['ignore', 'ignore', 'inherit'],
})
let status = 1
try {
  for (let i = 0; i < 100 && !(await fetch(`${url}/ready`).then((r) => r.ok, () => false)); i++) await sleep(200)
  status = spawnSync(
    process.execPath,
    [
      '--import', 'tsx', 'run.ts',
      '--url', url, '--allow', `127.0.0.1:${PORT}`, '--origin', testEnv.PUBLIC_URL,
      '--scenario', 'quiz', '--participants', '100', '--ramp', '5',
    ],
    {
      cwd: `${root}loadtest`,
      env: { ...env, LOADTEST_USER: 'e2e-host', LOADTEST_PASSWORD: 'e2e-password' },
      stdio: 'inherit',
    },
  ).status ?? 1
} finally {
  server.kill()
}
process.exit(status)
