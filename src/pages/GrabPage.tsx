import { useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import confetti from 'canvas-confetti'
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Target,
  Trash2,
  Trophy,
  X,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { db, type GrabShiftRecord } from '../db'
import {
  addGrabShift,
  deleteGrabShift,
  updateGrabShift,
} from '../db/repository'
import {
  computeGrabDailyProgress,
  computeGrabShift,
  computeGrabSummary,
  computeGrabWeekdayStats,
  countGrabGoalDays,
} from '../lib/calculations'
import {
  cn,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthBangkok,
  getTodayBangkokISO,
  shiftYearMonth,
} from '../lib/format'
import { supabase } from '../lib/supabase'
import { useAppStore } from '../store/useAppStore'

export function GrabPage() {
  const todayISO = getTodayBangkokISO()
  const grabDailyTarget = useAppStore((s) => s.grabDailyTarget)
  const setGrabDailyTarget = useAppStore((s) => s.setGrabDailyTarget)
  const user = useAppStore((s) => s.user)

  const [selectedMonth, setSelectedMonth] = useState(() =>
    getCurrentMonthBangkok(),
  )
  const [editingGoal, setEditingGoal] = useState(false)
  const [goalDraft, setGoalDraft] = useState(() =>
    grabDailyTarget > 0 ? String(grabDailyTarget) : '',
  )
  const [weekdayScope, setWeekdayScope] = useState<'all' | 'month'>('all')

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

  const dailyGoalProgress = useMemo(
    () => computeGrabDailyProgress(allShifts, todayISO, grabDailyTarget),
    [allShifts, todayISO, grabDailyTarget],
  )

  const monthGoalDays = useMemo(
    () => countGrabGoalDays(allShifts, selectedMonth, grabDailyTarget),
    [allShifts, selectedMonth, grabDailyTarget],
  )

  const weekdayAnalysis = useMemo(
    () =>
      computeGrabWeekdayStats(weekdayScope === 'all' ? allShifts : monthShifts),
    [weekdayScope, allShifts, monthShifts],
  )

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

  async function handleSaveGoal(e: FormEvent) {
    e.preventDefault()
    const num = Math.max(0, Math.round(Number(goalDraft) || 0))
    setGrabDailyTarget(num)
    setEditingGoal(false)
    if (user && supabase) {
      void supabase.auth.updateUser({ data: { grab_daily_target: num } })
    }
  }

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

    const wasAchieved = dailyGoalProgress.achieved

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

      if (
        !wasAchieved &&
        date === todayISO &&
        grabDailyTarget > 0 &&
        dailyGoalProgress.netToday + livePreview.netIncome >= grabDailyTarget
      ) {
        void confetti({ particleCount: 55, spread: 60, origin: { y: 0.7 } })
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
      <div className="flex items-center justify-between rounded-2xl border border-[#E5E7EB] bg-white px-3 py-2 shadow-sm">
        <button
          type="button"
          onClick={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
          className="rounded-xl p-1.5 text-[#4B5563] hover:bg-gray-50"
          aria-label="เดือนก่อนหน้า"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="text-sm font-semibold text-[#1A1A1A]">
          {formatThaiMonth(selectedMonth)}
        </span>
        <button
          type="button"
          onClick={() => setSelectedMonth((m) => shiftYearMonth(m, 1))}
          className="rounded-xl p-1.5 text-[#4B5563] hover:bg-gray-50"
          aria-label="เดือนถัดไป"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="rounded-2xl border border-[#ff7043] bg-[#ff7043] p-4 shadow-sm">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-[#3B241D]">
            รายได้สุทธิ Grab เดือนนี้ ({stats.activeDays} วัน ·{' '}
            {stats.totalTrips} เที่ยว)
          </span>
        </div>
        <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
          {formatBaht(stats.totalNet)}
        </p>
        <p className="mt-0.5 text-[11px] text-[#3B241D]">
          รับรวม {formatBaht(stats.totalGross)} − ค่าใช้จ่าย{' '}
          {formatBaht(stats.totalCost)}
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#FFD0BA] pt-3 text-xs">
          <div className="rounded-xl bg-[#FFF3E9] p-2.5">
            <span className="text-[11px] text-[#3B241D]">สุทธิ / วัน</span>
            <p className="mt-0.5 font-bold text-[#1A1A1A]">
              {formatBaht(stats.netPerDay)}
            </p>
          </div>
          <div className="rounded-xl bg-[#FFF3E9] p-2.5">
            <span className="text-[11px] text-[#3B241D]">สุทธิ / ชั่วโมง</span>
            <p className="mt-0.5 font-bold text-[#1A1A1A]">
              {formatBaht(stats.netPerHour)}
            </p>
          </div>
          <div className="rounded-xl bg-[#FFF3E9] p-2.5">
            <span className="text-[11px] text-[#3B241D]">สุทธิ / เที่ยว</span>
            <p className="mt-0.5 font-bold text-[#1A1A1A]">
              {formatBaht(stats.netPerTrip)}
            </p>
          </div>
          <div className="rounded-xl bg-[#FFF3E9] p-2.5">
            <span className="text-[11px] text-[#3B241D]">
              ทิปเฉลี่ย / เที่ยว (ต่อกะ)
            </span>
            <p className="mt-0.5 font-bold text-[#1A1A1A]">
              {formatBaht(stats.avgTipPerTrip)} (
              {formatBaht(stats.avgTipPerShift)})
            </p>
          </div>
        </div>
      </div>

      {/* เป้าหมายรายได้ Grab รายวัน */}
      <div className="space-y-2.5 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[#C15F37]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#1A1A1A]">
              เป้าหมายรายได้สุทธิวันนี้
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setGoalDraft(grabDailyTarget > 0 ? String(grabDailyTarget) : '')
              setEditingGoal((v) => !v)
            }}
            className="text-xs font-semibold text-[#C15F37] hover:underline"
          >
            {editingGoal
              ? 'ปิด'
              : grabDailyTarget > 0
                ? 'แก้เป้า'
                : 'ตั้งเป้า'}
          </button>
        </div>

        {editingGoal && (
          <form onSubmit={handleSaveGoal} className="flex gap-2">
            <input
              type="number"
              inputMode="numeric"
              min="0"
              step="50"
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              placeholder="เช่น 1200"
              className="flex-1 rounded-xl border border-[#E5E7EB] px-3 py-1.5 text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#C15F37] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#A84D2C]"
            >
              บันทึก
            </button>
          </form>
        )}

        {grabDailyTarget <= 0 ? (
          <p className="text-xs text-[#4B5563]">
            ยังไม่ได้ตั้งเป้าหมายรายวัน กด “ตั้งเป้า” เพื่อดูความคืบหน้าระหว่างวิ่งงาน
          </p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-semibold text-[#1A1A1A]">
                วันนี้ {formatBaht(dailyGoalProgress.netToday)} /{' '}
                {formatBaht(dailyGoalProgress.target)} (
                {dailyGoalProgress.percent}%)
              </span>
              <span
                className={cn(
                  'font-semibold',
                  dailyGoalProgress.achieved
                    ? 'text-emerald-600'
                    : 'text-[#4B5563]',
                )}
              >
                {dailyGoalProgress.achieved
                  ? 'ถึงเป้าแล้ว!'
                  : `อีก ${formatBaht(dailyGoalProgress.remaining)}`}
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  dailyGoalProgress.achieved ? 'bg-emerald-500' : 'bg-[#C15F37]',
                )}
                style={{ width: `${dailyGoalProgress.percent}%` }}
              />
            </div>

            <p className="text-[11px] text-[#4B5563]">
              เดือนนี้ทำถึงเป้าแล้ว {monthGoalDays.hitDays} /{' '}
              {monthGoalDays.totalDays} วันที่ขับ
            </p>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#1A1A1A]">
            {editingId ? 'แก้ไขรอบขับ Grab' : 'จดรายได้ขับ Grab รายวัน'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg bg-gray-50 px-2.5 py-1 text-xs font-medium text-[#4B5563]"
            >
              <X className="h-3.5 w-3.5" />
              ยกเลิก
            </button>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#4B5563]">
            วันที่
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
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
              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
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
              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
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
              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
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
              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-sm text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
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
              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-sm text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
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
              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-sm text-rose-600 outline-none focus:border-[#C15F37]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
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
              className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-sm text-rose-600 outline-none focus:border-[#C15F37]"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#4B5563]">
            โน้ต (ไม่บังคับ)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เช่น วิ่งโซนเมือง กะเย็น"
            className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
          />
        </div>

        <div className="flex items-center justify-between rounded-xl bg-[#FBF1EC] px-3 py-2 text-xs">
          <span className="text-[#4B5563]">
            สุทธิรอบนี้ (รับ {formatBaht(livePreview.grossIncome)} − จ่าย{' '}
            {formatBaht(livePreview.totalCost)})
          </span>
          <span className="font-bold text-emerald-600">
            {formatBaht(livePreview.netIncome)}
          </span>
        </div>

        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
        {feedback && (
          <p className="text-xs font-medium text-emerald-700">{feedback}</p>
        )}

        <button
          type="submit"
          className="w-full rounded-xl bg-[#C15F37] py-2.5 text-sm font-semibold text-white hover:bg-[#A84D2C]"
        >
          {editingId ? 'บันทึกการแก้ไขรอบขับ' : 'บันทึกรอบขับ Grab'}
        </button>
      </form>

      {/* สรุปวันไหนในสัปดาห์ทำเงินดีสุด */}
      <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#1A1A1A]">
              วันทำเงินดีสุดในสัปดาห์
            </h3>
          </div>
          <div className="flex rounded-lg bg-gray-50 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setWeekdayScope('all')}
              className={cn(
                'rounded-md px-2 py-0.5',
                weekdayScope === 'all'
                  ? 'bg-white text-[#1A1A1A] shadow-sm'
                  : 'text-[#4B5563]',
              )}
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => setWeekdayScope('month')}
              className={cn(
                'rounded-md px-2 py-0.5',
                weekdayScope === 'month'
                  ? 'bg-white text-[#1A1A1A] shadow-sm'
                  : 'text-[#4B5563]',
              )}
            >
              เดือนนี้
            </button>
          </div>
        </div>

        {!weekdayAnalysis.bestDay ? (
          <p className="py-4 text-center text-xs text-[#9CA3AF]">
            ยังไม่มีข้อมูลรอบขับเพียงพอสำหรับวิเคราะห์รายวัน
          </p>
        ) : (
          <>
            <div className="rounded-xl bg-[#FBF1EC] p-3 text-xs text-[#1A1A1A]">
              <p className="font-semibold">
                {weekdayAnalysis.bestDay.fullLabel} ทำเงินเฉลี่ยดีที่สุด:{' '}
                <span className="text-[#A84D2C]">
                  {formatBaht(weekdayAnalysis.bestDay.avgNetPerDay)}/วัน
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#4B5563]">
                เก็บข้อมูลแล้ว {weekdayAnalysis.bestDay.activeDays} วัน · เฉลี่ย{' '}
                {weekdayAnalysis.bestDay.avgTripsPerDay} เที่ยว/วัน ·{' '}
                {weekdayAnalysis.bestDay.avgHoursPerDay} ชม./วัน
              </p>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekdayAnalysis.days}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="shortLabel" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={46} />
                  <Tooltip
                    formatter={(value) => [
                      `${formatBaht(Number(value ?? 0))}/วัน`,
                      'เฉลี่ยสุทธิ',
                    ]}
                  />
                  <Bar dataKey="avgNetPerDay" radius={[6, 6, 0, 0]}>
                    {weekdayAnalysis.days.map((d) => (
                      <Cell
                        key={d.weekday}
                        fill={
                          d.weekday === weekdayAnalysis.bestDay?.weekday
                            ? '#C15F37'
                            : '#CBD5E1'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-[#1A1A1A]">
          ประวัติรอบขับเดือนนี้ ({monthShifts.length})
        </h3>

        {monthShifts.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#9CA3AF]">
            ยังไม่มีรายการขับ Grab ในเดือนนี้
          </p>
        ) : (
          <ul className="divide-y divide-[#E5E7EB]">
            {monthShifts.map((shift) => {
              const calc = computeGrabShift(shift)
              return (
                <li
                  key={shift.id}
                  className="flex items-start justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1A1A1A]">
                      {formatThaiDate(shift.date)}
                    </p>
                    <p className="text-[11px] text-[#4B5563]">
                      รับ {formatBaht(calc.grossIncome)} · จ่าย{' '}
                      {formatBaht(calc.totalCost)} · {shift.trips} เที่ยว ·{' '}
                      {shift.hours} ชม.
                    </p>
                    {shift.tip > 0 && (
                      <p className="text-[11px] text-emerald-600">
                        ทิป {formatBaht(shift.tip)}
                        {shift.bonus > 0
                          ? ` · โบนัส ${formatBaht(shift.bonus)}`
                          : ''}
                      </p>
                    )}
                    {shift.note && (
                      <p className="mt-0.5 truncate text-[11px] text-[#9CA3AF]">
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
                      className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-gray-50 hover:text-[#1A1A1A]"
                      aria-label="แก้ไขรอบขับ"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(shift)}
                      className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-rose-50 hover:text-rose-600"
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
