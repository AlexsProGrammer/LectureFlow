import type { PulseState, PulseSummary, RoomFeatures } from '@lectureflow/shared/events'
import { FEATURES, PULSE_KINDS, type PulseKind } from '@lectureflow/shared/limits'
import { emit, type RoomSocket } from './socket'
import type { SetRoom, Slice } from './store'

export interface Pulse {
  /** The buttons participants see. */
  kinds: PulseKind[]
  /** Until when each of the own presses counts, by the clock of this device. */
  mine: Partial<Record<PulseKind, number>>
  /** For the host only. */
  summary?: PulseSummary
}

export interface FeatureSlice {
  features: RoomFeatures
  pulse: Pulse
  setFeatures: (change: Partial<RoomFeatures>) => Promise<boolean>
  pressPulse: (kind: PulseKind) => Promise<boolean>
  setPulseKinds: (kinds: PulseKind[]) => Promise<boolean>
  resetPulse: () => Promise<boolean>
}

export const allFeatures = Object.fromEntries(FEATURES.map((feature) => [feature, true])) as RoomFeatures
export const noPulse: Pulse = { kinds: [...PULSE_KINDS], mine: {} }

const until = (left: PulseState['mine']) =>
  Object.fromEntries(Object.entries(left).map(([kind, ms]) => [kind, Date.now() + ms])) as Pulse['mine']

export const pulseFrom = ({ mine, ...state }: PulseState): Pulse => ({ ...state, mine: until(mine) })

export const createFeatureSlice: Slice<FeatureSlice> = () => ({
  features: allFeatures,
  pulse: noPulse,
  setFeatures: (change) => emit('room:setFeatures', change),
  pressPulse: (kind) => emit('pulse:press', { kind }),
  setPulseKinds: (kinds) => emit('pulse:setKinds', { kinds }),
  resetPulse: () => emit('pulse:reset', {}),
})

export function listenToFeatures(socket: RoomSocket, set: SetRoom) {
  socket.on('room:features', ({ features, pulseKinds }) =>
    set(({ pulse }) => ({ features, pulse: { ...pulse, kinds: pulseKinds } })),
  )
  socket.on('pulse:state', (summary) => set(({ pulse }) => ({ pulse: { ...pulse, summary } })))
  socket.on('pulse:mine', ({ mine }) => set(({ pulse }) => ({ pulse: { ...pulse, mine: until(mine) } })))
  socket.on('pulse:cleared', () => set(({ pulse }) => ({ pulse: { ...pulse, mine: {} } })))
}
