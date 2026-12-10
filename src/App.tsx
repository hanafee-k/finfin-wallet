import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ensureDefaultCategories, LOCAL_USER_ID } from './db/seed'
import { syncWithSupabase } from './db/sync'
import { checkAndFireEveningReminder } from './lib/notifications'
import { isAllowedEmail, isSupabaseConfigured, supabase } from './lib/supabase'
import { AddPage } from './pages/AddPage'
import { CategoriesPage } from './pages/CategoriesPage'
import { GrabPage } from './pages/GrabPage'
import { LoginPage } from './pages/LoginPage'
import { SettingsPage } from './pages/SettingsPage'
import { SummaryPage } from './pages/SummaryPage'
import { useAppStore } from './store/useAppStore'

export function App() {
  useEffect(() => {
    const store = useAppStore.getState()

    const handleOnline = () => {
      useAppStore.getState().setOnline(true)
      const currentUser = useAppStore.getState().user
      if (currentUser) {
        void syncWithSupabase(currentUser.id)
      }
    }
    const handleOffline = () => useAppStore.getState().setOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkAndFireEveningReminder()
        const state = useAppStore.getState()
        if (state.user && state.isOnline) {
          const lastMs = state.lastSyncedAt ? Date.parse(state.lastSyncedAt) : 0
          if (
            state.syncStatus !== 'synced' ||
            Date.now() - lastMs > 15_000
          ) {
            void syncWithSupabase(state.user.id)
          }
        }
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    void checkAndFireEveningReminder()

    if (!isSupabaseConfigured || !supabase) {
      store.setAuthReady(true)
      void ensureDefaultCategories(LOCAL_USER_ID, false)
      return () => {
        window.removeEventListener('online', handleOnline)
        window.removeEventListener('offline', handleOffline)
        document.removeEventListener('visibilitychange', handleVisibility)
      }
    }

    const client = supabase

    const applySession = async (
      session: {
        user: {
          id: string
          email?: string
          user_metadata?: Record<string, unknown>
        }
      } | null,
    ) => {
      if (!session) {
        useAppStore.getState().setUser(null)
        useAppStore.getState().setAuthReady(true)
        await ensureDefaultCategories(LOCAL_USER_ID, false)
        return
      }

      if (!isAllowedEmail(session.user.email)) {
        await client.auth.signOut()
        useAppStore.getState().setUser(null)
        useAppStore.getState().setAuthReady(true)
        useAppStore
          .getState()
          .setSyncStatus('error', 'อีเมลนี้ไม่ได้รับอนุญาตให้เข้าใช้งาน')
        return
      }

      const metaTarget = Number(session.user.user_metadata?.grab_daily_target)
      if (Number.isFinite(metaTarget) && metaTarget > 0) {
        useAppStore.getState().setGrabDailyTarget(metaTarget)
      }

      useAppStore.getState().setUser({
        id: session.user.id,
        email: session.user.email ?? null,
      })
      useAppStore.getState().setAuthReady(true)
      await syncWithSupabase(session.user.id)
    }

    void client.auth.getSession().then(({ data }) => {
      void applySession(data.session)
    })

    const { data: authListener } = client.auth.onAuthStateChange(
      (_event, session) => {
        void applySession(session)
      },
    )

    return () => {
      authListener.subscription.unsubscribe()
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<Layout />}>
          <Route index element={<AddPage />} />
          <Route path="/grab" element={<GrabPage />} />
          <Route path="/summary" element={<SummaryPage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
