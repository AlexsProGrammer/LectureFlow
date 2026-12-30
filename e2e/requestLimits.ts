import { execFileSync } from 'node:child_process'
import { Redis } from 'ioredis'
import { testEnv } from '../backend/test/testEnv.js'
import { EXTERNAL_URL } from './urls.js'

/** Resets the request counter per address of the HTTP API. */
export async function clearRequestLimits() {
  const pattern = 'fastify-rate-limit-*'
  if (EXTERNAL_URL) {
    const cli = 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli'
    const script = `${cli} --scan --pattern '${pattern}' | while read -r key; do ${cli} del "$key"; done`
    execFileSync('docker', ['compose', 'exec', '-T', 'redis', 'sh', '-c', script], {
      cwd: new URL('..', import.meta.url),
    })
    return
  }
  const redis = new Redis(testEnv.REDIS_URL)
  const keys = await redis.keys(pattern)
  if (keys.length) await redis.del(...keys)
  redis.disconnect()
}
