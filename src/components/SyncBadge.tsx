import { AlertCircle, CheckCircle2, CloudOff, RefreshCw } from 'lucide-react'
import { useAppStore, type SyncStatus } from '../store/useAppStore'
import { cn } from '../lib/format'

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
    className: 'bg-slate-100 text-slate-600 border-slate-200',
    Icon: CloudOff,
  },
  error: {
    label: 'ซิงค์ไม่สำเร็จ',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    Icon: AlertCircle,
  },
}

export function SyncBadge() {
  const syncStatus = useAppStore((s) => s.syncStatus)
  const { label, className, Icon } = STATUS_CONFIG[syncStatus]

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
