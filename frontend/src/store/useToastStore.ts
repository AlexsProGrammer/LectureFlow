import { create } from 'zustand'
import type { ErrorCode } from '@lectureflow/shared/errors'

export interface Toast {
  id: number
  code: ErrorCode
}

interface ToastStore {
  toasts: Toast[]
  showError: (code: ErrorCode) => void
  dismiss: (id: number) => void
}

const DURATION_MS = 5000
let nextId = 0

export const useToastStore = create<ToastStore>()((set, get) => ({
  toasts: [],
  showError: (code) => {
    // The same problem twice in a row is one message.
    if (get().toasts.some((toast) => toast.code === code)) return
    const id = ++nextId
    set((state) => ({ toasts: [...state.toasts, { id, code }] }))
    setTimeout(() => get().dismiss(id), DURATION_MS)
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))
