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

/** Chat draft persistence per room (and optional reply parent). */
const draftKey = (code: string, parentId?: string) =>
  `lf-draft:${code.toLowerCase()}:${parentId ? `reply:${parentId}` : 'main'}`

export const readDraft = (code: string, parentId?: string): string =>
  code ? (storage(() => localStorage.getItem(draftKey(code, parentId))) ?? '') : ''

export function saveDraft(code: string, text: string, parentId?: string) {
  if (!code) return
  storage(() => {
    const key = draftKey(code, parentId)
    if (!text) {
      localStorage.removeItem(key)
      return
    }
    localStorage.setItem(key, text)
    // Keep draft storage bounded to ~10 rooms.
    const rooms = new Set<string>()
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith('lf-draft:')) rooms.add(k.split(':')[1] ?? '')
    }
    if (rooms.size > 10) {
      const current = code.toLowerCase()
      for (const room of rooms) {
        if (room !== current) {
          clearRoomDrafts(room)
          break
        }
      }
    }
  })
}

export const clearDraft = (code: string, parentId?: string) => saveDraft(code, '', parentId)

export function clearRoomDrafts(code: string) {
  if (!code) return
  storage(() => {
    const prefix = `lf-draft:${code.toLowerCase()}:`
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix)) localStorage.removeItem(key)
    }
  })
}

/** Tracks which quiz run already auto-switched this tab (survives reloads). */
const seenQuizKey = (code: string) => `lf-seen-quiz:${code.toLowerCase()}`
export const readSeenQuizRun = (code: string): string | null =>
  code ? (storage(() => sessionStorage.getItem(seenQuizKey(code))) ?? null) : null
export const saveSeenQuizRun = (code: string, runId: string) => {
  if (code) storage(() => sessionStorage.setItem(seenQuizKey(code), runId))
}

/** Tracks which poll already auto-switched this tab (survives reloads). */
const seenPollKey = (code: string) => `lf-seen-poll:${code.toLowerCase()}`
export const readSeenPollId = (code: string): string | null =>
  code ? (storage(() => sessionStorage.getItem(seenPollKey(code))) ?? null) : null
export const saveSeenPollId = (code: string, pollId: string) => {
  if (code) storage(() => sessionStorage.setItem(seenPollKey(code), pollId))
}

/** Local host preference to collapse the right panel (Quiz/Polls) for full-screen chat. */
const HOST_QUIZ_COLLAPSED_KEY = 'lf-host-quiz-collapsed'
export const readHostQuizCollapsed = () => storage(() => localStorage.getItem(HOST_QUIZ_COLLAPSED_KEY)) === '1'
export const saveHostQuizCollapsed = (collapsed: boolean) =>
  storage(() => localStorage.setItem(HOST_QUIZ_COLLAPSED_KEY, collapsed ? '1' : '0'))
