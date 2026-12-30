/** `localStorage` throws where it is blocked. Everything works without it until a reload. */
export function storage<T>(action: () => T): T | undefined {
  try {
    return action()
  } catch {
    return undefined
  }
}

/** The key that makes this browser the host of a room created without an account. */
export const hostKeyName = (code: string) => `lf-host:${code.toLowerCase()}`
export const readHostKey = (code: string) => storage(() => localStorage.getItem(hostKeyName(code))) ?? undefined
export const saveHostKey = (code: string, key: string) => storage(() => localStorage.setItem(hostKeyName(code), key))

/** The part behind `#` never reaches a server, so the key stays out of every log. */
export const hostLink = (code: string, key: string) => `${window.location.origin}/room/${code}#host=${key}`

/** A host link: keep the key and take it out of the address bar. */
export function takeHostKey(code: string) {
  const key = new URLSearchParams(window.location.hash.slice(1)).get('host')
  if (!key) return
  saveHostKey(code, key)
  window.history.replaceState(window.history.state, '', window.location.pathname)
}
