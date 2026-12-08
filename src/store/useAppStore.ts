import { create } from 'zustand'

export type SyncStatus = 'synced' | 'pending' | 'offline' | 'error'

export interface AuthUser {
  id: string
  email: string | null
}

const GRAB_DAILY_TARGET_KEY = 'finfin_grab_daily_target'

function readStoredGrabDailyTarget(): number {
  try {
    const raw = localStorage.getItem(GRAB_DAILY_TARGET_KEY)
    const num = Number(raw)
    return Number.isFinite(num) && num >= 0 ? num : 0
  } catch {
    return 0
  }
}

export function writeStoredGrabDailyTarget(target: number): void {
  try {
    localStorage.setItem(GRAB_DAILY_TARGET_KEY, String(Math.max(0, target)))
  } catch {
    // ignore storage errors
  }
}

interface AppState {
  user: AuthUser | null
  authReady: boolean
  isOnline: boolean
  syncStatus: SyncStatus
  syncError: string | null
  lastSyncedAt: string | null
  grabDailyTarget: number
  setUser: (user: AuthUser | null) => void
  setAuthReady: (ready: boolean) => void
  setOnline: (online: boolean) => void
  setSyncStatus: (status: SyncStatus, error?: string | null) => void
  setLastSyncedAt: (timestamp: string | null) => void
  setGrabDailyTarget: (target: number) => void
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  authReady: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncStatus:
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced',
  syncError: null,
  lastSyncedAt: null,
  grabDailyTarget:
    typeof window !== 'undefined' ? readStoredGrabDailyTarget() : 0,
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
  setGrabDailyTarget: (target) => {
    const safe = Number.isFinite(target) && target >= 0 ? target : 0
    writeStoredGrabDailyTarget(safe)
    set({ grabDailyTarget: safe })
  },
}))
