import { create } from 'zustand'
import api from '../lib/api'

interface SetupState {
  hasSuperAdmin: boolean | null
  failed: boolean
  checkStatus: () => Promise<void>
}

export const useSetupStore = create<SetupState>((set) => ({
  hasSuperAdmin: null,
  failed: false,
  checkStatus: async () => {
    set({ failed: false })
    try {
      const { data } = await api.get('/setup/status')
      set({ hasSuperAdmin: data.hasSuperAdmin })
    } catch {
      set({ failed: true })
    }
  },
}))
