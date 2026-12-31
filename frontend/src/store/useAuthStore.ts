import { create } from 'zustand'
import api, { setUnauthorizedHandler } from '../lib/api'

export interface User {
  id: string
  username: string
  role: 'superadmin' | 'admin' | 'user'
}

interface AuthState {
  user: User | null
  status: 'loading' | 'ready' | 'error'
  /** Asks the server who is logged in. */
  load: () => Promise<void>
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  logoutAll: () => Promise<void>
}

// Nothing is persisted: the server is the only one who knows about logins.
export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  status: 'loading',
  load: async () => {
    set({ status: 'loading' })
    try {
      const { data } = await api.get<{ user: User | null }>('/auth/me')
      set({ user: data.user, status: 'ready' })
    } catch {
      set({ status: 'error' })
    }
  },
  login: async (username, password) => {
    const { data } = await api.post<{ user: User }>('/auth/login', { username, password })
    set({ user: data.user, status: 'ready' })
  },
  logout: async () => {
    await api.post('/auth/logout')
    set({ user: null })
  },
  logoutAll: async () => {
    await api.post('/auth/logout-all')
    set({ user: null })
  },
}))

setUnauthorizedHandler(() => useAuthStore.setState({ user: null }))
