import { useEffect } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  Car,
  FolderKanban,
  PieChart,
  PlusCircle,
  Settings,
  Wallet,
} from 'lucide-react'
import { cn } from '../lib/format'
import { ensureDefaultCategories } from '../db/seed'
import { useAppStore } from '../store/useAppStore'
import { SyncBadge } from './SyncBadge'

const NAV_ITEMS = [
  { to: '/', label: 'จดบัญชี', Icon: PlusCircle, end: true },
  { to: '/grab', label: 'Grab', Icon: Car, end: false },
  { to: '/summary', label: 'สรุป', Icon: PieChart, end: false },
  { to: '/categories', label: 'หมวดหมู่', Icon: FolderKanban, end: false },
  { to: '/settings', label: 'ตั้งค่า', Icon: Settings, end: false },
] as const

export function Layout() {
  const setOnline = useAppStore((s) => s.setOnline)

  useEffect(() => {
    void ensureDefaultCategories()
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [setOnline])

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-slate-50 shadow-sm">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Wallet className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-base font-bold leading-tight text-slate-900">
              กระเป๋าตัง
            </h1>
            <p className="text-[11px] text-slate-500">รายรับรายจ่าย &amp; Grab</p>
          </div>
        </div>
        <SyncBadge />
      </header>

      <main className="flex-1 px-4 pb-24 pt-4">
        <Outlet />
      </main>

      <nav
        aria-label="เมนูหลัก"
        className="pb-safe fixed bottom-0 left-1/2 z-30 w-full max-w-md -translate-x-1/2 border-t border-slate-200 bg-white/95 backdrop-blur"
      >
        <ul className="grid grid-cols-5">
          {NAV_ITEMS.map(({ to, label, Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors',
                    isActive
                      ? 'text-emerald-600'
                      : 'text-slate-500 hover:text-slate-800',
                  )
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
