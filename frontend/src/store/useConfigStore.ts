import { create } from 'zustand'
import type { PublicConfig } from '@lectureflow/shared/access'
import api from '../lib/api'

interface ConfigState extends PublicConfig {
  /** Until then nothing that depends on a setting is shown. */
  loaded: boolean
  load: () => Promise<void>
}

export const useConfigStore = create<ConfigState>((set) => ({
  instanceName: 'LectureFlow',
  imprintUrl: null,
  privacyUrl: null,
  loginEnabled: true,
  registrationMode: 'closed',
  roomCreation: 'admin',
  roomJoin: 'guests',
  uploadsEnabled: true,
  maxUploadMb: 10,
  mailEnabled: false,
  loaded: false,
  load: async () => {
    try {
      const { data } = await api.get<PublicConfig>('/config')
      set({ ...data, loaded: true })
      document.title = data.instanceName
    } catch {
      // The strict defaults stay; the page works without them.
      set({ loaded: true })
    }
  },
}))
