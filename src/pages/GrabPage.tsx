import { useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Pencil, Trash2, X } from 'lucide-react'
import { db, type GrabShiftRecord } from '../db'
import {
  addGrabShift,
  deleteGrabShift,
  updateGrabShift,
} from '../db/repository'
import { computeGrabShift, computeGrabSummary } from '../lib/calculations'
import {
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthBangkok,
  getTodayBangkokISO,
  shiftYearMonth,
} from '../lib/format'

export function GrabPage() {
  const [selectedMonth, setSelectedMonth] = useState(() =>
    getCurrentMonthBangkok(),
  )
  const [date, setDate] = useState(() => getTodayBangkokISO())
  const [fare, setFare] = useState('')
  const [tip, setTip] = useState('')
  const [bonus, setBonus] = useState('')
  const [trips, setTrips] = useState('')
  const [hours, setHours] = useState('')
  const [fuelCost, setFuelCost] = useState('')
  const [otherCost, setOtherCost] = useState('')
  const [note, setNote] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const allShifts = useLiveQuery(
    () => db.grab_shifts.filter((g) => !g.deleted).toArray(),
    [],
    [] as GrabShiftRecord[],
  )

  const monthShifts = useMemo(
    () =>
      allShifts
        .filter((s) => s.date.startsWith(selectedMonth))
        .sort((a, b) => {
          const d = b.date.localeCompare(a.date)
          return d !== 0 ? d : b.updated_at.localeCompare(a.updated_at)
        }),
    [allShifts, selectedMonth],
  )

  const stats = useMemo(() => computeGrabSummary(monthShifts), [monthShifts])

  const livePreview = useMemo(
    () =>
      computeGrabShift({
        fare: Number(fare) || 0,
        tip: Number(tip) || 0,
        bonus: Number(bonus) || 0,
        fuel_cost: Number(fuelCost) || 0,
        other_cost: Number(otherCost) || 0,
      }),
    [fare, tip, bonus, fuelCost, otherCost],
  )

  function resetForm() {
    setDate(getTodayBangkokISO())
    setFare('')
    setTip('')
    setBonus('')
    setTrips('')
    setHours('')
    setFuelCost('')
    setOtherCost('')
    setNote('')
    setEditingId(null)
    setError(null)
  }

  function startEdit(shift: GrabShiftRecord) {
    setEditingId(shift.id)
    setDate(shift.date)
    setFare(shift.fare ? String(shift.fare) : '')
    setTip(shift.tip ? String(shift.tip) : '')
    setBonus(shift.bonus ? String(shift.bonus) : '')
    setTrips(shift.trips ? String(shift.trips) : '')
    setHours(shift.hours ? String(shift.hours) : '')
    setFuelCost(shift.fuel_cost ? String(shift.fuel_cost) : '')
    setOtherCost(shift.other_cost ? String(shift.other_cost) : '')
    setNote(shift.note)
    setError(null)
    setFeedback(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setFeedback(null)

    const payload = {
      date,
      fare: Number(fare) || 0,
      tip: Number(tip) || 0,
      bonus: Number(bonus) || 0,
      trips: Number(trips) || 0,
      hours: Number(hours) || 0,
      fuel_cost: Number(fuelCost) || 0,
      other_cost: Number(otherCost) || 0,
      note,
    }

    try {
      if (editingId) {
        await updateGrabShift(editingId, payload)
        setFeedback('แก้ไขรอบขับ Grab เรียบร้อย')
      } else {
        await addGrabShift(payload)
        setFeedback('บันทึกรอบขับ Grab แล้ว')
      }
      setSelectedMonth(date.slice(0, 7))
      resetForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  async function handleDelete(shift: GrabShiftRecord) {
    if (!window.confirm('ต้องการลบรอบขับ Grab นี้ใช่ไหม?')) return
    await deleteGrabShift(shift.id)
    if (editingId === shift.id) resetForm()
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <button
          type="button"
          onClick={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
          className="rounded-xl p-1.5 text-slate-600 hover:bg-slate-100"
          aria-label="เดือนก่อนหน้า"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="text-sm font-semibold text-slate-900">
          {formatThaiMonth(selectedMonth)}
        </span>
        <button
          type="button"
          onClick={() => setSelectedMonth((m) => shiftYearMonth(m, 1))}
          className="rounded-xl p-1.5 text-slate-600 hover:bg-slate-100"
          aria-label="เดือนถัดไป"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 p-4 text-white shadow-sm">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-emerald-100">
            รายได้สุทธิ Grab เดือนนี้ ({stats.activeDays} วัน · {stats.totalTrips} เที่ยว)
          </span>
        </div>
        <p className="mt-1 text-2xl font-bold">{formatBaht(stats.totalNet)}</p>
        <p className="mt-0.5 text-[11px] text-emerald-100">
          รับรวม {formatBaht(stats.totalGross)} − ค่าใช้จ่าย{' '}
          {formatBaht(stats.totalCost)}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/20 pt-3 text-xs">
          <div className="rounded-xl bg-white/10 p-2.5">
            <span className="text-[11px] text-emerald-100">สุทธิ / วัน</span>
            <p className="mt-0.5 font-bold">{formatBaht(stats.netPerDay)}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2.5">
            <span className="text-[11px] text-emerald-100">สุทธิ / ชั่วโมง</span>
            <p className="mt-0.5 font-bold">{formatBaht(stats.netPerHour)}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2.5">
            <span className="text-[11px] text-emerald-100">สุทธิ / เที่ยว</span>
            <p className="mt-0.5 font-bold">{formatBaht(stats.netPerTrip)}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2.5">
            <span className="text-[11px] text-emerald-100">
              ทิปเฉลี่ย / เที่ยว (ต่อกะ)
            </span>
            <p className="mt-0.5 font-bold">
              {formatBaht(stats.avgTipPerTrip)} ({formatBaht(stats.avgTipPerShift)})
            </p>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {editingId ? 'แก้ไขรอบขับ Grab' : 'จดรายได้ขับ Grab รายวัน'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
              ยกเลิก
            </button>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            วันที่
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              ค่ารอบ (฿)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={fare}
              onChange={(e) => setFare(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              ทิป (฿)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={tip}
              onChange={(e) => setTip(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              โบนัส (฿)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={bonus}
              onChange={(e) => setBonus(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              จำนวนเที่ยว
            </label>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={trips}
              onChange={(e) => setTrips(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              ชั่วโมงขับ
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.25"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              ค่าน้ำมัน/ชาร์จ (฿)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={fuelCost}
              onChange={(e) => setFuelCost(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm text-rose-700 outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              ค่าใช้จ่ายอื่น (฿)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={otherCost}
              onChange={(e) => setOtherCost(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm text-rose-700 outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            โน้ต (ไม่บังคับ)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เช่น วิ่งโซนเมือง กะเย็น"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
          <span className="text-slate-600">
            สุทธิรอบนี้ (รับ {formatBaht(livePreview.grossIncome)} − จ่าย{' '}
            {formatBaht(livePreview.totalCost)})
          </span>
          <span className="font-bold text-emerald-700">
            {formatBaht(livePreview.netIncome)}
          </span>
        </div>

        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
        {feedback && (
          <p className="text-xs font-medium text-emerald-700">{feedback}</p>
        )}

        <button
          type="submit"
          className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          {editingId ? 'บันทึกการแก้ไขรอบขับ' : 'บันทึกรอบขับ Grab'}
        </button>
      </form>

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-900">
          ประวัติรอบขับเดือนนี้ ({monthShifts.length})
        </h3>

        {monthShifts.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            ยังไม่มีรายการขับ Grab ในเดือนนี้
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {monthShifts.map((shift) => {
              const calc = computeGrabShift(shift)
              return (
                <li
                  key={shift.id}
                  className="flex items-start justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {formatThaiDate(shift.date)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      รับ {formatBaht(calc.grossIncome)} · จ่าย{' '}
                      {formatBaht(calc.totalCost)} · {shift.trips} เที่ยว ·{' '}
                      {shift.hours} ชม.
                    </p>
                    {shift.tip > 0 && (
                      <p className="text-[11px] text-emerald-700">
                        ทิป {formatBaht(shift.tip)}
                        {shift.bonus > 0
                          ? ` · โบนัส ${formatBaht(shift.bonus)}`
                          : ''}
                      </p>
                    )}
                    {shift.note && (
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {shift.note}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-sm font-bold text-emerald-600">
                      {formatBaht(calc.netIncome)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(shift)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label="แก้ไขรอบขับ"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(shift)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="ลบรอบขับ"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
