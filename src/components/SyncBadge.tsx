import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  LogIn,
  RefreshCw,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { syncWithSupabase } from '../db/sync'
import { cn } from '../lib/format'
import { isSupabaseConfigured } from '../lib/supabase'
import { useAppStore, type SyncStatus } from '../store/useAppStore'

const STATUS_CONFIG: Record<
  SyncStatus,
  { label: string; className: string; Icon: typeof CheckCircle2 }
> = {
  synced: {
    label: 'ซิงค์แล้ว',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: CheckCircle2,
  },
  pending: {
    label: 'รอซิงค์',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    Icon: RefreshCw,
  },
  offline: {
    label: 'ออฟไลน์',
    className: 'bg-gray-50 text-[#4B5563] border-[#E5E7EB]',
    Icon: CloudOff,
  },
  error: {
    label: 'ซิงค์ไม่สำเร็จ',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    Icon: AlertCircle,
  },
}

export function SyncBadge() {
  const user = useAppStore((s) => s.user)
  const syncStatus = useAppStore((s) => s.syncStatus)
  const syncError = useAppStore((s) => s.syncError)

  if (!user) {
    return (
      <Link
        to="/login"
        className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#FFF4EF] px-2.5 py-1 text-xs font-medium text-[#1A1A1A] hover:bg-orange-50"
      >
        <LogIn className="h-3.5 w-3.5 text-[#E8622A]" aria-hidden="true" />
        <span>{isSupabaseConfigured ? 'เข้าสู่ระบบ' : 'โหมดเครื่อง'}</span>
      </Link>
    )
  }

  const { label, className, Icon } = STATUS_CONFIG[syncStatus]

  return (
    <button
      type="button"
      onClick={() => void syncWithSupabase(user.id)}
      title={syncError ?? 'กดเพื่อซิงค์ข้อมูล'}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-opacity hover:opacity-80',
        className,
      )}
    >
      <Icon
        className={cn(
          'h-3.5 w-3.5',
          syncStatus === 'pending' && 'animate-spin',
        )}
        aria-hidden="true"
      />
      <span>{label}</span>
    </button>
  )
}
