import type { ClientEvents, PresentState } from '@lectureflow/shared/events'
import { emit, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'

export interface PresentSlice {
  /** What the projector shows. Only known to the host and the projector. */
  present: PresentState | null
  setPresent: (change: ClientEvents['present:set'][0]) => Promise<boolean>
}

export const createPresentSlice: Slice<PresentSlice> = () => ({
  present: null,
  setPresent: (change) => emit('present:set', change),
})

export function listenToPresent(socket: RoomSocket, set: SetRoom) {
  socket.on('present:state', (present) => set({ present }))
}
