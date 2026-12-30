/**
 * Every error code the server or the client can report. Each one needs a text in
 * both translation files; a test checks that.
 */
export const ERROR_CODES = [
  'ALREADY_VOTED',
  'BAD_ORIGIN',
  'BAD_REQUEST',
  'CHAT_BLOCKED',
  'CHAT_PAUSED',
  'CHAT_REPLIES_HOST_ONLY',
  'FORBIDDEN',
  'INTERNAL',
  'INVALID_CREDENTIALS',
  'INVALID_OPTION',
  'INVALID_SETUP_TOKEN',
  'MESSAGE_NOT_FOUND',
  'NOT_JOINED',
  'PAYLOAD_TOO_LARGE',
  'POLL_CLOSED',
  'POLL_LIMIT',
  'POLL_NOT_FOUND',
  'QUESTION_NOT_ACTIVE',
  'QUESTION_NOT_FOUND',
  'QUIZ_EMPTY',
  'QUIZ_NOT_ACTIVE',
  'QUIZ_NOT_FOUND',
  'ROOM_CODE_UNAVAILABLE',
  'ROOM_NOT_FOUND',
  'SUPER_ADMIN_EXISTS',
  'TOO_MANY_ATTEMPTS',
  'TOO_MANY_REQUESTS',
  'UNAUTHORIZED',
  'UNREACHABLE',
  'USERNAME_TAKEN',
  'VALIDATION_FAILED',
  'WRONG_PASSWORD',
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]
