import { useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { Download, Upload, FileSpreadsheet, FileJson } from 'lucide-react'
import { db } from '../db'
import {
  importCsvTransactionsToDb,
  importJsonBackupToDb,
} from '../db/repository'
import {
  buildGrabShiftsCsv,
  buildJsonBackup,
  buildTransactionsCsv,
  parseJsonBackup,
  parseTransactionsCsv,
} from '../lib/backup'
import { getTodayBangkokISO } from '../lib/format'

function triggerDownload(filename: string, content: string, mimeType: string) {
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
  const jsonInputRef = useRef<HTMLInputElement>(null)
  const csvInputRef = useRef<HTMLInputElement>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleExportJson() {
    setErrorMessage(null)
    const [categories, transactions, grabShifts] = await Promise.all([
      db.categories.toArray(),
      db.transactions.toArray(),
      db.grab_shifts.toArray(),
    ])
    const json = buildJsonBackup(categories, transactions, grabShifts)
    triggerDownload(
      `finfin-wallet-backup-${getTodayBangkokISO()}.json`,
      json,
      'application/json;charset=utf-8',
    )
    setStatusMessage('ส่งออกไฟล์สำรอง JSON เรียบร้อยแล้ว')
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
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">
          บัญชีผู้ใช้และการซิงค์
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          ตอนนี้ข้อมูลเก็บในเครื่องแบบออฟไลน์ (IndexedDB) — จะเชื่อม Google
          Login + Supabase Sync ในขั้นถัดไป
        </p>
        <div className="mt-3">
          <Link
            to="/login"
            className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            ดูหน้าเข้าสู่ระบบ
          </Link>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">
          ส่งออกไฟล์สำรองข้อมูล
        </h2>
        <div className="grid gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <FileJson className="h-4 w-4 text-emerald-600" />
              ส่งออกทั้งหมดเป็น JSON (แนะนำสำหรับสำรอง/ย้ายเครื่อง)
            </span>
            <Download className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={handleExportTransactionsCsv}
            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-blue-600" />
              ส่งออกรายรับ-รายจ่ายเป็น CSV
            </span>
            <Download className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={handleExportGrabCsv}
            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              ส่งออกรอบขับ Grab เป็น CSV
            </span>
            <Download className="h-4 w-4 text-slate-400" />
          </button>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">นำเข้าข้อมูล</h2>
        <p className="text-[11px] text-slate-500">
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
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-emerald-600" />
            นำเข้า JSON
          </button>
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-blue-600" />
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
    </section>
  )
}
