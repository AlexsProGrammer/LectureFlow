import { create } from 'zustand'

interface Question {
  message: string
  /** Names what happens, such as "Delete". */
  confirmLabel: string
  danger?: boolean
}

interface ConfirmStore {
  pending: (Question & { resolve: (yes: boolean) => void }) | null
  answer: (yes: boolean) => void
}

export const useConfirmStore = create<ConfirmStore>()((set, get) => ({
  pending: null,
  answer: (yes) => {
    get().pending?.resolve(yes)
    set({ pending: null })
  },
}))

/** Asks before something that cannot be undone. Replaces `window.confirm`. */
export const confirm = (question: Question) =>
  new Promise<boolean>((resolve) => {
    useConfirmStore.getState().answer(false)
    useConfirmStore.setState({ pending: { ...question, resolve } })
  })
