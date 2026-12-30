import { create } from 'zustand'
import api from '../lib/api'

interface ConfigState {
  instanceName: string
  imprintUrl: string | null
  privacyUrl: string | null
  load: () => Promise<void>
}

export const useConfigStore = create<ConfigState>((set) => ({
  instanceName: 'LectureFlow',
  imprintUrl: null,
  privacyUrl: null,
  load: async () => {
    try {
      const { data } = await api.get('/config')
      set(data)
      document.title = data.instanceName
    } catch {
      // The defaults stay; the page works without them.
    }
  },
}))
