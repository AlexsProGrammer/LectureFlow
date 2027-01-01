import { ROOM_CODE_PATTERN } from '@lectureflow/shared/limits'

/** What somebody typed or pasted: `K7M-PQ2`, `k7m pq2` or a whole link. */
export function parseRoomInput(input: string) {
  const text = input.trim()
  const link = /\/(?:room|j)\/([^/?#\s]+)/i.exec(text)
  const code = (link ? link[1] : text).replace(/[\s-]/g, '').toLowerCase()
  // A pasted host link keeps its rights.
  const hostKey = link ? /#(?:[^\s]*&)?host=([^&\s]+)/.exec(text)?.[1] : undefined
  return { code, hostKey, isLink: !!link, complete: ROOM_CODE_PATTERN.test(code) }
}

/** In groups of three, which is easier to copy from a wall. */
export const groupCode = (code: string) => code.toUpperCase().replace(/(.{3})(?=.)/g, '$1 ')

// This page was served under PUBLIC_URL: the server accepts no other origin.
/** What the QR code contains. Never a host key. */
export const joinLink = (code: string) => `${window.location.origin}/room/${code}`

/** The key goes behind `#`, which never reaches a server. */
export const presenterLink = (code: string, hostKey?: string) =>
  `/room/${code}/present${hostKey ? `#host=${hostKey}` : ''}`

/** Return link to the room control view, preserving a guest host key in `#`. */
export const roomLink = (code: string, hostKey?: string) =>
  `/room/${code}${hostKey ? `#host=${hostKey}` : ''}`
