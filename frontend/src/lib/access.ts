/** What to show. The server decides on its own; hiding is only for comfort. */
import type { PublicConfig } from '@lectureflow/shared/access'
import type { User } from '../store/useAuthStore'

export function canCreateRooms(user: User | null, { roomCreation }: Pick<PublicConfig, 'roomCreation'>): boolean {
  if (!user) return roomCreation === 'guests'
  return user.role !== 'user' || roomCreation !== 'admin'
}
