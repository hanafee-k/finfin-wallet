import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  db,
  type CategoryRecord,
  type GrabShiftRecord,
  type TransactionRecord,
} from '../db'
import { computeGrabShift, computeMonthlySummary } from '../lib/calculations'
import {
  cn,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthBangkok,
  shiftYearMonth,
} from '../lib/format'

function DiffText({ diff, invert = false }: { diff: number; invert?: boolean }) {
  if (diff === 0) {
    return <span className="text-[11px] text-slate-400">เท่าเดือนก่อน</span>
  }
  const positive = diff > 0
  const good = invert ? !positive : positive
  return (
    <span
      className={cn(
        'text-[11px] font-medium',
        good ? 'text-emerald-600' : 'text-rose-600',
      )}
    >
      {positive ? '+' : ''}
      {formatBaht(diff)} เทียบเดือนก่อน
    </span>
  )
}

export function SummaryPage() {
  const [selectedMonth, setSelectedMonth] = useState(() =>
    getCurrentMonthBangkok(),
  )
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(
    null,
  )

  const categories = useLiveQuery(
    () => db.categories.filter((c) => !c.deleted).toArray(),
    [],
    [] as CategoryRecord[],
  )
  const transactions = useLiveQuery(
    () => db.transactions.filter((t) => !t.deleted).toArray(),
    [],
    [] as TransactionRecord[],
  )
  const grabShifts = useLiveQuery(
    () => db.grab_shifts.filter((g) => !g.deleted).toArray(),
    [],
    [] as GrabShiftRecord[],
  )

  const summary = useMemo(
    () =>
      computeMonthlySummary(selectedMonth, transactions, grabShifts, categories),
    [selectedMonth, transactions, grabShifts, categories],
  )

  const txMap = useMemo(
    () => new Map(transactions.map((t) => [t.id, t])),
    [transactions],
  )
  const shiftMap = useMemo(
    () => new Map(grabShifts.map((s) => [s.id, s])),
    [grabShifts],
  )

  const comparisonData = useMemo(
    () => [
      {
        name: formatThaiMonth(summary.previousMonth),
        รายรับ: summary.previousIncome,
        รายจ่าย: summary.previousExpense,
      },
      {
        name: formatThaiMonth(summary.month),
        รายรับ: summary.totalIncome,
        รายจ่าย: summary.totalExpense,
      },
    ],
    [summary],
  )

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <button
          type="button"
          onClick={() => {
            setSelectedMonth((m) => shiftYearMonth(m, -1))
            setExpandedCategoryId(null)
          }}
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
          onClick={() => {
            setSelectedMonth((m) => shiftYearMonth(m, 1))
            setExpandedCategoryId(null)
          }}
          className="rounded-xl p-1.5 text-slate-600 hover:bg-slate-100"
          aria-label="เดือนถัดไป"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">เงินเหลือเดือนนี้</p>
            <p
              className={cn(
                'text-2xl font-bold',
                summary.balance >= 0 ? 'text-emerald-700' : 'text-rose-600',
              )}
            >
              {formatBaht(summary.balance)}
            </p>
          </div>
          <DiffText diff={summary.balanceDiff} />
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
          <div className="rounded-xl bg-emerald-50/70 p-3">
            <p className="text-xs text-emerald-800">รายรับรวม</p>
            <p className="mt-0.5 text-base font-bold text-emerald-700">
              {formatBaht(summary.totalIncome)}
            </p>
            <p className="mt-0.5 text-[10px] text-emerald-700/80">
              ทั่วไป {formatBaht(summary.transactionIncome)} · Grab{' '}
              {formatBaht(summary.grabGrossIncome)}
            </p>
            <div className="mt-1">
              <DiffText diff={summary.incomeDiff} />
            </div>
          </div>

          <div className="rounded-xl bg-rose-50/70 p-3">
            <p className="text-xs text-rose-800">รายจ่ายรวม</p>
            <p className="mt-0.5 text-base font-bold text-rose-700">
              {formatBaht(summary.totalExpense)}
            </p>
            <p className="mt-0.5 text-[10px] text-rose-700/80">
              ทั่วไป {formatBaht(summary.transactionExpense)} · Grab{' '}
              {formatBaht(summary.grabCostExpense)}
            </p>
            <div className="mt-1">
              <DiffText diff={summary.expenseDiff} invert />
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            รายจ่ายแยกตามหมวดหมู่
          </h2>
          <span className="text-[11px] text-slate-500">กดที่หมวดเพื่อดูรายการ</span>
        </div>

        {summary.expenseBreakdown.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            ยังไม่มีรายจ่ายในเดือนนี้
          </p>
        ) : (
          <>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={summary.expenseBreakdown}
                    dataKey="amount"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {summary.expenseBreakdown.map((entry) => (
                      <Cell key={entry.categoryId} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatBaht(Number(value ?? 0))}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <ul className="divide-y divide-slate-100">
              {summary.expenseBreakdown.map((item) => {
                const isOpen = expandedCategoryId === item.categoryId
                const itemCount = item.isGrabCost
                  ? item.grabShiftIds.length
                  : item.transactionIds.length

                return (
                  <li key={item.categoryId} className="py-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCategoryId(isOpen ? null : item.categoryId)
                      }
                      className="flex w-full items-center justify-between gap-2 py-1 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate text-sm font-medium text-slate-800">
                          {item.name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          ({itemCount})
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <div className="text-right">
                          <p className="text-sm font-semibold text-slate-900">
                            {formatBaht(item.amount)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {item.percentage}%
                          </p>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="mt-2 space-y-1.5 rounded-xl bg-slate-50 p-2.5 text-xs">
                        {item.isGrabCost
                          ? item.grabShiftIds.map((id) => {
                              const s = shiftMap.get(id)
                              if (!s) return null
                              const calc = computeGrabShift(s)
                              return (
                                <div
                                  key={id}
                                  className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5 last:border-b-0 last:pb-0"
                                >
                                  <div className="min-w-0">
                                    <p className="font-medium text-slate-700">
                                      {formatThaiDate(s.date)}
                                    </p>
                                    <p className="truncate text-[11px] text-slate-500">
                                      น้ำมัน {formatBaht(s.fuel_cost)} · อื่นๆ{' '}
                                      {formatBaht(s.other_cost)}
                                      {s.note ? ` · ${s.note}` : ''}
                                    </p>
                                  </div>
                                  <span className="shrink-0 font-semibold text-rose-600">
                                    {formatBaht(calc.totalCost)}
                                  </span>
                                </div>
                              )
                            })
                          : item.transactionIds.map((id) => {
                              const tx = txMap.get(id)
                              if (!tx) return null
                              return (
                                <div
                                  key={id}
                                  className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-1.5 last:border-b-0 last:pb-0"
                                >
                                  <div className="min-w-0">
                                    <p className="font-medium text-slate-700">
                                      {formatThaiDate(tx.date)}
                                    </p>
                                    {tx.note && (
                                      <p className="truncate text-[11px] text-slate-500">
                                        {tx.note}
                                      </p>
                                    )}
                                  </div>
                                  <span className="shrink-0 font-semibold text-rose-600">
                                    {formatBaht(tx.amount)}
                                  </span>
                                </div>
                              )
                            })}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">
          เปรียบเทียบกับเดือนก่อนหน้า
        </h2>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={comparisonData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} width={48} />
              <Tooltip formatter={(value) => formatBaht(Number(value ?? 0))} />
              <Bar dataKey="รายรับ" fill="#10b981" radius={[6, 6, 0, 0]} />
              <Bar dataKey="รายจ่าย" fill="#f43f5e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  )
}
