import { create } from 'zustand'
import type { ErrorCode } from '@lectureflow/shared/errors'

export interface Toast {
  id: number
  /** Translation key. */
  key: string
}

interface ToastStore {
  toasts: Toast[]
  showError: (code: ErrorCode) => void
  /** For a success that shows nowhere else. */
  showNotice: (key: string) => void
  dismiss: (id: number) => void
}

const DURATION_MS = 5000
let nextId = 0

export const useToastStore = create<ToastStore>()((set, get) => ({
  toasts: [],
  showError: (code) => get().showNotice(`errors.${code}`),
  showNotice: (key) => {
    // The same message twice in a row is one.
    if (get().toasts.some((toast) => toast.key === key)) return
    const id = ++nextId
    set((state) => ({ toasts: [...state.toasts, { id, key }] }))
    setTimeout(() => get().dismiss(id), DURATION_MS)
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))
