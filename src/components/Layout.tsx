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
import { SyncBadge } from './SyncBadge'

const NAV_ITEMS = [
  { to: '/', label: 'จดบัญชี', Icon: PlusCircle, end: true },
  { to: '/grab', label: 'Grab', Icon: Car, end: false },
  { to: '/summary', label: 'สรุป', Icon: PieChart, end: false },
  { to: '/categories', label: 'จัดการ', Icon: FolderKanban, end: false },
  { to: '/settings', label: 'ตั้งค่า', Icon: Settings, end: false },
] as const

export function Layout() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-[#F7F6F3] shadow-sm">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E5E7EB] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8622A] text-white shadow-sm">
            <Wallet className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-base font-bold leading-tight text-[#1A1A1A]">
              กระเป๋าตัง
            </h1>
            <p className="text-[11px] text-[#4B5563]">รายรับรายจ่าย &amp; Grab</p>
          </div>
        </div>
        <SyncBadge />
      </header>

      <main className="flex-1 px-4 pb-24 pt-4">
        <Outlet />
      </main>

      <nav
        aria-label="เมนูหลัก"
        className="pb-safe fixed bottom-0 left-1/2 z-30 w-full max-w-md -translate-x-1/2 border-t border-[#E5E7EB] bg-white/95 backdrop-blur"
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
                      ? 'text-[#E8622A]'
                      : 'text-[#4B5563] hover:text-[#1A1A1A]',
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
