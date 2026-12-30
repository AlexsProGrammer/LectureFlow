/** Every limit both sides have to agree on. */
export const LIMITS = {
  chatMessage: 1000,
  /** The character counter appears from this length on. */
  chatCounterFrom: 800,
  chatQuestions: 500,
  chatRepliesPerQuestion: 50,
  pollsPerRoom: 20,
  pollQuestion: 300,
  pollOption: 150,
  pollOptionsMax: 10,
  openAnswer: 2000,
  openAnswersPerQuestion: 1000,
  quizAddSeconds: 30,
  quizTitle: 200,
  quizQuestions: 100,
  questionContent: 5000,
  quizOption: 500,
  quizOptionsMax: 10,
  imageAlt: 300,
  explanation: 5000,
  /** Seconds. */
  timeLimitMin: 5,
  timeLimitMax: 3600,
  roomName: 80,
  roomExtendHoursMax: 7 * 24,
} as const

/** What the projector can show. */
export const PRESENT_VIEWS = ['join', 'quiz', 'poll', 'chat', 'blank'] as const
/** Steps of the text size on the projector, to both sides of 0. */
export const PRESENT_ZOOM_MAX = 3

export const ROOM_CODE_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz'
export const ROOM_CODE_LENGTH = 6
export const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`)

/** The step of "extend". How long a new room lasts is the setting `ROOM_TTL_HOURS`. */
export const ROOM_EXTEND_HOURS = 24
/** A room can never end further in the future than this. */
export const ROOM_MAX_HOURS = 7 * 24
