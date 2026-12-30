import { request } from '@playwright/test'
import { EXTERNAL_URL, PASSWORD, USERNAME } from './urls.js'

/** A fresh deployment has no account yet: create one through the first-time setup. */
export default async function setup() {
  if (!EXTERNAL_URL) return // local runs seed the database directly
  const api = await request.newContext({ baseURL: EXTERNAL_URL, extraHTTPHeaders: { origin: EXTERNAL_URL } })
  const res = await api.post('/api/setup/init', {
    data: { username: USERNAME, password: PASSWORD, token: process.env.E2E_SETUP_TOKEN },
  })
  // 403 with an existing account is fine: the login in the test decides.
  if (![201, 403].includes(res.status())) throw new Error(`setup failed with ${res.status()}`)
  await api.dispose()
}
