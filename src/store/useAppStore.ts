import { create } from 'zustand'

export type SyncStatus = 'synced' | 'pending' | 'offline' | 'error'

interface AppState {
  isOnline: boolean
  syncStatus: SyncStatus
  lastSyncedAt: string | null
  setOnline: (online: boolean) => void
  setSyncStatus: (status: SyncStatus) => void
  setLastSyncedAt: (timestamp: string | null) => void
}

export const useAppStore = create<AppState>((set) => ({
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncStatus:
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced',
  lastSyncedAt: null,
  setOnline: (isOnline) =>
    set((state) => ({
      isOnline,
      syncStatus: !isOnline
        ? 'offline'
        : state.syncStatus === 'offline'
          ? 'synced'
          : state.syncStatus,
    })),
  setSyncStatus: (syncStatus) => set({ syncStatus }),
  setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),
}))
