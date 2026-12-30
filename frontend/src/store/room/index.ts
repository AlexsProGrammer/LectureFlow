import { create } from 'zustand'
import { createChatSlice } from './chat'
import { createConnectionSlice } from './connection'
import { createFeatureSlice } from './features'
import { createPollSlice } from './polls'
import { createPresentSlice } from './present'
import { createQuizSlice } from './quiz'
import type { RoomStore } from './store'

export const useRoomStore = create<RoomStore>()((...args) => ({
  ...createConnectionSlice(...args),
  ...createChatSlice(...args),
  ...createPollSlice(...args),
  ...createQuizSlice(...args),
  ...createPresentSlice(...args),
  ...createFeatureSlice(...args),
}))
