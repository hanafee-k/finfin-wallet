import { useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  Download,
  FileJson,
  FileSpreadsheet,
  LogOut,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react'
import { db } from '../db'
import {
  importCsvTransactionsToDb,
  importJsonBackupToDb,
} from '../db/repository'
import { ensureDefaultCategories, LOCAL_USER_ID } from '../db/seed'
import {
  clearLastSyncTimestamp,
  clearLocalDatabase,
  syncWithSupabase,
} from '../db/sync'
import {
  buildGrabShiftsCsv,
  buildJsonBackup,
  buildTransactionsCsv,
  parseJsonBackup,
  parseTransactionsCsv,
} from '../lib/backup'
import { buildWalletExcelWorkbook } from '../lib/excel'
import {
  getCurrentMonthBangkok,
  getTodayBangkokISO,
  toBuddhistYear,
} from '../lib/format'
import {
  getReminderSettings,
  isNotificationSupported,
  isStandalonePWA,
  saveReminderSettings,
  showWalletNotification,
} from '../lib/notifications'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useAppStore } from '../store/useAppStore'

function triggerDownload(
  filename: string,
  content: BlobPart,
  mimeType: string,
) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function SettingsPage() {
  const user = useAppStore((s) => s.user)
  const syncStatus = useAppStore((s) => s.syncStatus)
  const syncError = useAppStore((s) => s.syncError)
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt)

  const jsonInputRef = useRef<HTMLInputElement>(null)
  const csvInputRef = useRef<HTMLInputElement>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const initialReminder = getReminderSettings()
  const [reminderEnabled, setReminderEnabled] = useState(
    initialReminder.enabled,
  )
  const [reminderTime, setReminderTime] = useState(initialReminder.time)
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    isNotificationSupported() ? Notification.permission : 'unsupported',
  )

  async function handleToggleReminder(nextEnabled: boolean) {
    setErrorMessage(null)
    if (nextEnabled && isNotificationSupported()) {
      const perm = await Notification.requestPermission()
      setNotifPermission(perm)
      if (perm !== 'granted') {
        setErrorMessage(
          'กรุณาอนุญาตการแจ้งเตือนใน Safari/เบราว์เซอร์ (บน iPhone ต้องติดตั้งลงหน้าจอหลักก่อน)',
        )
        return
      }
    }
    setReminderEnabled(nextEnabled)
    saveReminderSettings({ enabled: nextEnabled, time: reminderTime })
    setStatusMessage(
      nextEnabled
        ? `เปิดการแจ้งเตือนตอนเย็นเวลา ${reminderTime} น. แล้ว`
        : 'ปิดการแจ้งเตือนตอนเย็นแล้ว',
    )
  }

  function handleReminderTimeChange(nextTime: string) {
    setReminderTime(nextTime)
    saveReminderSettings({ enabled: reminderEnabled, time: nextTime })
  }

  async function handleTestNotification() {
    setErrorMessage(null)
    if (!isNotificationSupported()) {
      setErrorMessage(
        'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน (บน iPhone ต้องใช้ iOS 16.4+ และติดตั้งลงหน้าจอหลักก่อน)',
      )
      return
    }
    const perm = await Notification.requestPermission()
    setNotifPermission(perm)
    if (perm !== 'granted') {
      setErrorMessage('ยังไม่ได้รับสิทธิ์การแจ้งเตือน')
      return
    }
    const ok = await showWalletNotification(
      'กระเป๋าตัง (ทดสอบแจ้งเตือน)',
      'อย่าลืมจดรายรับ-รายจ่ายและรอบขับ Grab วันนี้นะครับ',
    )
    if (ok) {
      setStatusMessage('ส่งการแจ้งเตือนทดสอบแล้ว')
    } else {
      setErrorMessage('ไม่สามารถส่งการแจ้งเตือนได้')
    }
  }

  async function handleManualSync() {
    if (!user) return
    setStatusMessage(null)
    setErrorMessage(null)
    await syncWithSupabase(user.id)
    if (useAppStore.getState().syncStatus === 'synced') {
      setStatusMessage('ซิงค์ข้อมูลกับ Cloud สำเร็จ')
    }
  }

  async function handleSignOut() {
    if (!supabase) return
    setBusy(true)
    await supabase.auth.signOut()
    useAppStore.getState().setUser(null)
    setBusy(false)
    setStatusMessage('ออกจากระบบเรียบร้อยแล้ว')
  }

  async function handleDeleteAccount() {
    if (!supabase || !user) return
    const confirmed = window.confirm(
      'คำเตือน: การลบบัญชีจะลบข้อมูลทั้งหมดทั้งบน Cloud และในเครื่องนี้ถาวร ต้องการดำเนินการต่อหรือไม่?',
    )
    if (!confirmed) return

    setBusy(true)
    setErrorMessage(null)
    setStatusMessage(null)

    const { error } = await supabase.rpc('delete_my_account_data')
    if (error) {
      setBusy(false)
      setErrorMessage(`ลบบัญชีไม่สำเร็จ: ${error.message}`)
      return
    }

    clearLastSyncTimestamp(user.id)
    await clearLocalDatabase()
    await supabase.auth.signOut()
    useAppStore.getState().setUser(null)
    useAppStore.getState().setLastSyncedAt(null)
    await ensureDefaultCategories(LOCAL_USER_ID, false)
    setBusy(false)
    setStatusMessage('ลบบัญชีและข้อมูลทั้งหมดเรียบร้อยแล้ว')
  }

  async function handleExportJson() {
    setErrorMessage(null)
    const [
      categories,
      accounts,
      transactions,
      grabShifts,
      budgets,
      recurring,
      goals,
      allocationSpends,
      fixedExpenses,
      installments,
    ] = await Promise.all([
      db.categories.toArray(),
      db.accounts.toArray(),
      db.transactions.toArray(),
      db.grab_shifts.toArray(),
      db.budgets.toArray(),
      db.recurring.toArray(),
      db.goals.toArray(),
      db.allocation_spends.toArray(),
      db.fixed_expenses.toArray(),
      db.installments.toArray(),
    ])
    const json = buildJsonBackup(
      categories,
      transactions,
      grabShifts,
      new Date(),
      budgets,
      recurring,
      accounts,
      goals,
      allocationSpends,
      fixedExpenses,
      installments,
    )
    triggerDownload(
      `finfin-wallet-backup-${getTodayBangkokISO()}.json`,
      json,
      'application/json;charset=utf-8',
    )
    setStatusMessage('ส่งออกไฟล์สำรอง JSON เรียบร้อยแล้ว')
  }

  async function handleExportExcel() {
    setErrorMessage(null)
    const year = Number(getCurrentMonthBangkok().slice(0, 4))
    const [categories, accounts, transactions, grabShifts, goals] =
      await Promise.all([
        db.categories.toArray(),
        db.accounts.toArray(),
        db.transactions.toArray(),
        db.grab_shifts.toArray(),
        db.goals.toArray(),
      ])
    const bytes = buildWalletExcelWorkbook({
      year,
      categories,
      accounts,
      transactions,
      grabShifts,
      goals,
    })
    triggerDownload(
      `finfin-wallet-${toBuddhistYear(year)}.xlsx`,
      new Uint8Array(bytes),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    setStatusMessage(`ส่งออกไฟล์ Excel ปี ${toBuddhistYear(year)} แล้ว`)
  }

  async function handleExportTransactionsCsv() {
    setErrorMessage(null)
    const [categories, transactions] = await Promise.all([
      db.categories.toArray(),
      db.transactions.toArray(),
    ])
    const csv = buildTransactionsCsv(transactions, categories)
    triggerDownload(
      `finfin-wallet-transactions-${getTodayBangkokISO()}.csv`,
      csv,
      'text/csv;charset=utf-8',
    )
    setStatusMessage('ส่งออกไฟล์ CSV รายรับ-รายจ่ายแล้ว')
  }

  async function handleExportGrabCsv() {
    setErrorMessage(null)
    const grabShifts = await db.grab_shifts.toArray()
    const csv = buildGrabShiftsCsv(grabShifts)
    triggerDownload(
      `finfin-wallet-grab-${getTodayBangkokISO()}.csv`,
      csv,
      'text/csv;charset=utf-8',
    )
    setStatusMessage('ส่งออกไฟล์ CSV รายได้ Grab แล้ว')
  }

  async function handleImportJson(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const text = await file.text()
      const payload = parseJsonBackup(text)
      const count = await importJsonBackupToDb(payload)
      setStatusMessage(
        `นำเข้า JSON สำเร็จ: หมวดหมู่ ${count.categories}, บัญชี ${count.transactions}, Grab ${count.grabShifts} รายการ`,
      )
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'นำเข้าไฟล์ JSON ไม่สำเร็จ',
      )
    }
  }

  async function handleImportCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const text = await file.text()
      const rows = parseTransactionsCsv(text)
      const count = await importCsvTransactionsToDb(rows)
      setStatusMessage(`นำเข้า CSV สำเร็จ ${count} รายการ`)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'นำเข้าไฟล์ CSV ไม่สำเร็จ',
      )
    }
  }

  return (
    <section className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-[#1A1A1A]">
          บัญชีผู้ใช้และการซิงค์
        </h2>

        {user ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-emerald-50 p-3 text-xs">
              <p className="font-semibold text-emerald-900">
                เข้าสู่ระบบแล้ว: {user.email ?? user.id}
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-700">
                {lastSyncedAt
                  ? `ซิงค์ล่าสุด: ${new Date(lastSyncedAt).toLocaleString('th-TH')}`
                  : 'ยังไม่ได้ซิงค์ในรอบนี้'}
              </p>
            </div>

            {syncError && (
              <p className="rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700">
                ข้อผิดพลาดการซิงค์: {syncError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || syncStatus === 'pending'}
                onClick={handleManualSync}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#CE6B42] px-3 py-2 text-xs font-semibold text-white hover:bg-[#B85A33] disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                ซิงค์ตอนนี้
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSignOut}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#1A1A1A] hover:bg-gray-50 disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                ออกจากระบบ
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[#4B5563]">
              {isSupabaseConfigured
                ? 'ยังไม่เข้าสู่ระบบ — ข้อมูลตอนนี้ถูกเก็บในเครื่องและจะซิงค์ให้อัตโนมัติเมื่อล็อกอินด้วย Gmail'
                : 'ทำงานในโหมดออฟไลน์ในเครื่อง (ยังไม่ได้ตั้งค่าคีย์ Supabase)'}
            </p>
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-xl bg-[#CE6B42] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B85A33]"
            >
              เข้าสู่ระบบด้วย Gmail
            </Link>
          </div>
        )}
      </div>

      {/* แจ้งเตือนตอนเย็น (iOS 16.4+ PWA) */}
      <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#CE6B42]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#1A1A1A]">
              แจ้งเตือนตอนเย็นจดบัญชี
            </h2>
          </div>
          <span className="rounded-full bg-gray-50 px-2 py-0.5 text-[10px] font-medium text-[#4B5563]">
            {isStandalonePWA() ? 'โหมดแอปหน้าจอหลัก' : 'โหมดเบราว์เซอร์'}
          </span>
        </div>

        <p className="text-[11px] text-[#4B5563]">
          บน iPhone ต้องใช้ iOS 16.4 ขึ้นไป และติดตั้งแอปลงหน้าจอหลัก (Add to
          Home Screen) ก่อนจึงจะเปิดรับแจ้งเตือนได้ (สถานะสิทธิ์:{' '}
          <strong>{notifPermission}</strong>)
        </p>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-[#1A1A1A]">
              เวลาเตือน
            </label>
            <input
              type="time"
              value={reminderTime}
              onChange={(e) => handleReminderTimeChange(e.target.value)}
              className="rounded-xl border border-[#E5E7EB] px-2.5 py-1 text-xs text-[#1A1A1A] outline-none focus:border-[#CE6B42]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTestNotification}
              className="rounded-xl border border-[#E5E7EB] px-2.5 py-1.5 text-xs font-medium text-[#1A1A1A] hover:bg-gray-50"
            >
              ทดสอบ
            </button>
            <button
              type="button"
              onClick={() => void handleToggleReminder(!reminderEnabled)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold text-white ${
                reminderEnabled
                  ? 'bg-[#CE6B42] hover:bg-[#B85A33]'
                  : 'bg-[#9CA3AF] hover:bg-[#4B5563]'
              }`}
            >
              {reminderEnabled ? 'เปิดอยู่' : 'ปิดอยู่'}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-[#1A1A1A]">
          ส่งออกไฟล์สำรองข้อมูล &amp; Excel
        </h2>
        <div className="grid gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex items-center justify-between rounded-xl border border-[#CE6B42]/30 bg-[#FBF1EC] px-3 py-2.5 text-left text-xs font-semibold text-[#1A1A1A] hover:bg-orange-50"
          >
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[#CE6B42]" />
              ส่งออกรายงานทั้งปีเป็น Excel (.xlsx)
            </span>
            <Download className="h-4 w-4 text-[#CE6B42]" />
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center justify-between rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-left text-xs font-medium text-[#1A1A1A] hover:bg-gray-50"
          >
            <span className="flex items-center gap-2">
              <FileJson className="h-4 w-4 text-[#CE6B42]" />
              ส่งออกทั้งหมดเป็น JSON (แนะนำสำหรับสำรอง/ย้ายเครื่อง)
            </span>
            <Download className="h-4 w-4 text-[#9CA3AF]" />
          </button>

          <button
            type="button"
            onClick={handleExportTransactionsCsv}
            className="flex items-center justify-between rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-left text-xs font-medium text-[#1A1A1A] hover:bg-gray-50"
          >
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              ส่งออกรายรับ-รายจ่ายเป็น CSV
            </span>
            <Download className="h-4 w-4 text-[#9CA3AF]" />
          </button>

          <button
            type="button"
            onClick={handleExportGrabCsv}
            className="flex items-center justify-between rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-left text-xs font-medium text-[#1A1A1A] hover:bg-gray-50"
          >
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              ส่งออกรอบขับ Grab เป็น CSV
            </span>
            <Download className="h-4 w-4 text-[#9CA3AF]" />
          </button>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-[#1A1A1A]">นำเข้าข้อมูล</h2>
        <p className="text-[11px] text-[#4B5563]">
          รองรับไฟล์ JSON ที่ส่งออกจากแอปนี้ หรือไฟล์ CSV ที่มีหัวตาราง{' '}
          <code>date,type,category,amount,note</code>
        </p>

        <input
          ref={jsonInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportJson}
          className="hidden"
        />
        <input
          ref={csvInputRef}
          type="file"
          accept="text/csv,.csv"
          onChange={handleImportCsv}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-xs font-semibold text-[#1A1A1A] hover:bg-gray-50"
          >
            <Upload className="h-4 w-4 text-[#CE6B42]" />
            นำเข้า JSON
          </button>
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-xs font-semibold text-[#1A1A1A] hover:bg-gray-50"
          >
            <Upload className="h-4 w-4 text-[#CE6B42]" />
            นำเข้า CSV
          </button>
        </div>

        {statusMessage && (
          <p className="rounded-xl bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800">
            {statusMessage}
          </p>
        )}
        {errorMessage && (
          <p className="rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-700">
            {errorMessage}
          </p>
        )}
      </div>

      {user && (
        <div className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
          <h2 className="text-sm font-semibold text-rose-800">พื้นที่อันตราย</h2>
          <p className="text-[11px] text-rose-700">
            ลบบัญชีและข้อมูลทั้งหมดที่ซิงค์อยู่บน Cloud และในเครื่องนี้อย่างถาวร
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={handleDeleteAccount}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            ลบบัญชีและข้อมูลทั้งหมด
          </button>
        </div>
      )}
    </section>
  )
}
