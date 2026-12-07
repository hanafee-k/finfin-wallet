import { create } from 'zustand'

export type SyncStatus = 'synced' | 'pending' | 'offline' | 'error'

export interface AuthUser {
  id: string
  email: string | null
}

interface AppState {
  user: AuthUser | null
  authReady: boolean
  isOnline: boolean
  syncStatus: SyncStatus
  syncError: string | null
  lastSyncedAt: string | null
  setUser: (user: AuthUser | null) => void
  setAuthReady: (ready: boolean) => void
  setOnline: (online: boolean) => void
  setSyncStatus: (status: SyncStatus, error?: string | null) => void
  setLastSyncedAt: (timestamp: string | null) => void
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  authReady: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncStatus:
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced',
  syncError: null,
  lastSyncedAt: null,
  setUser: (user) => set({ user }),
  setAuthReady: (authReady) => set({ authReady }),
  setOnline: (isOnline) =>
    set((state) => ({
      isOnline,
      syncStatus: !isOnline
        ? 'offline'
        : state.syncStatus === 'offline'
          ? 'synced'
          : state.syncStatus,
    })),
  setSyncStatus: (syncStatus, error = null) =>
    set({ syncStatus, syncError: error }),
  setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),
}))
