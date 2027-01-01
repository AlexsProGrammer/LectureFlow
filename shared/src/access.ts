/** Who may do what on this server, and the accounts behind it. */
export const REGISTRATION_MODES = ['closed', 'invite', 'domain', 'open'] as const
export const ROOM_CREATION_MODES = ['admin', 'users', 'guests'] as const
export const ROOM_JOIN_MODES = ['guests', 'users'] as const

export type RegistrationMode = (typeof REGISTRATION_MODES)[number]
export type RoomCreation = (typeof ROOM_CREATION_MODES)[number]
export type RoomJoin = (typeof ROOM_JOIN_MODES)[number]

export type UserRole = 'superadmin' | 'admin' | 'user'

/** What anybody may know about the settings, before logging in. */
export interface PublicConfig {
  instanceName: string
  imprintUrl: string | null
  privacyUrl: string | null
  loginEnabled: boolean
  registrationMode: RegistrationMode
  roomCreation: RoomCreation
  roomJoin: RoomJoin
  uploadsEnabled: boolean
  maxUploadMb: number
  /** Whether the server can send mail: decides about addresses and "Forgot password". */
  mailEnabled: boolean
}

export interface ManagedUser {
  id: string
  username: string
  email: string | null
  role: UserRole
  isActive: boolean
  /** Registered, but the address is not confirmed yet. */
  pending: boolean
  createdAt: string
  /** Deleted together with the account. */
  quizCount: number
  resultCount: number
}

export interface Invite {
  id: string
  role: 'user' | 'admin'
  expiresAt: string
}

/** Explicit non-secret server settings for admins. Never add secrets here. */
export interface AdminServerInfo {
  version: string
  instanceName: string
  publicUrl: string
  nodeEnv: 'development' | 'test' | 'production'
  imprintUrl: string | null
  privacyUrl: string | null
  loginEnabled: boolean
  registrationMode: RegistrationMode
  allowedEmailDomains: string[]
  roomCreation: RoomCreation
  roomJoin: RoomJoin
  registrationLimitPerHour: number
  roomTtlHours: number
  maxRoomsPerUser: number
  maxParticipantsPerRoom: number
  pulseMinParticipants: number
  uploadsEnabled: boolean
  maxUploadMb: number
  resultRetentionDays: number
  mailEnabled: boolean
  mailFrom: string | null
  trustedProxyConfigured: boolean
}
