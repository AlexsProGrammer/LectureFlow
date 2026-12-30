import type { StateCreator } from 'zustand'
import type { ChatSlice } from './chat'
import type { ConnectionSlice } from './connection'
import type { FeatureSlice } from './features'
import type { PollSlice } from './polls'
import type { PresentSlice } from './present'
import type { QuizSlice } from './quiz'

export type RoomStore = ConnectionSlice & ChatSlice & PollSlice & QuizSlice & PresentSlice & FeatureSlice
export type Slice<T> = StateCreator<RoomStore, [], [], T>
export type SetRoom = Parameters<Slice<unknown>>[0]
