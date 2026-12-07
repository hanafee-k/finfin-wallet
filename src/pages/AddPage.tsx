import { formatBaht, formatThaiDate, getTodayBangkokISO } from '../lib/format'

export function AddPage() {
  const today = getTodayBangkokISO()

  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-700 p-4 text-white shadow-sm">
        <p className="text-xs text-emerald-100">ยอดคงเหลือเดือนนี้ (ตัวอย่าง)</p>
        <p className="mt-1 text-2xl font-bold">{formatBaht(0)}</p>
        <p className="mt-1 text-xs text-emerald-100">
          วันนี้ {formatThaiDate(today)}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">
          จดรายรับ - รายจ่าย
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          โครงสร้างหน้าหลักพร้อมใช้งานแล้ว — ขั้นถัดไปจะเชื่อมต่อฟอร์มบันทึกกับ
          IndexedDB (Dexie) แบบออฟไลน์
        </p>
      </div>
    </section>
  )
}
