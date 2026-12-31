export const API_PORT = 53100
export const WEB_PORT = 54173
/** Set to test a running deployment (Docker Compose) instead of starting local servers. */
export const EXTERNAL_URL = process.env.E2E_BASE_URL
export const WEB_URL = EXTERNAL_URL ?? `http://localhost:${WEB_PORT}`
export const API_URL = EXTERNAL_URL ?? `http://127.0.0.1:${API_PORT}`
export const USERNAME = EXTERNAL_URL ? 'e2e-super' : 'e2e-host'
export const PASSWORD = 'e2e-password'
