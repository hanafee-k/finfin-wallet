import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileSpreadsheet,
  Trash2,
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
  type AccountRecord,
  type BudgetRecord,
  type CategoryRecord,
  type GoalRecord,
  type GrabShiftRecord,
  type TransactionRecord,
} from '../db'
import { deleteBudget, upsertBudget } from '../db/repository'
import {
  computeBudgetStatuses,
  computeGrabShift,
  computeMonthlySummary,
  computeYearlySummary,
} from '../lib/calculations'
import { buildWalletExcelWorkbook } from '../lib/excel'
import {
  cn,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthBangkok,
  shiftYearMonth,
  toBuddhistYear,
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
  const [searchParams, setSearchParams] = useSearchParams()
  const paramTab = searchParams.get('tab')
  const [tab, setTab] = useState<'overview' | 'budgets' | 'yearly'>(
    paramTab === 'budgets' || paramTab === 'yearly' ? paramTab : 'overview',
  )
  const [selectedMonth, setSelectedMonth] = useState(() =>
    getCurrentMonthBangkok(),
  )
  const [selectedYear, setSelectedYear] = useState(() =>
    Number(getCurrentMonthBangkok().slice(0, 4)),
  )
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(
    null,
  )

  const [budgetCategoryId, setBudgetCategoryId] = useState('')
  const [budgetLimit, setBudgetLimit] = useState('')
  const [budgetError, setBudgetError] = useState<string | null>(null)
  const [budgetFeedback, setBudgetFeedback] = useState<string | null>(null)

  useEffect(() => {
    const t = searchParams.get('tab')
    if (t === 'budgets' || t === 'overview' || t === 'yearly') {
      setTab(t)
    }
  }, [searchParams])

  function switchTab(next: 'overview' | 'budgets' | 'yearly') {
    setTab(next)
    setSearchParams(next === 'overview' ? {} : { tab: next }, {
      replace: true,
    })
  }

  const categories = useLiveQuery(
    () => db.categories.filter((c) => !c.deleted).toArray(),
    [],
    [] as CategoryRecord[],
  )
  const accounts = useLiveQuery(
    () => db.accounts.filter((a) => !a.deleted).toArray(),
    [],
    [] as AccountRecord[],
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
  const budgets = useLiveQuery(
    () => db.budgets.filter((b) => !b.deleted).toArray(),
    [],
    [] as BudgetRecord[],
  )
  const goals = useLiveQuery(
    () => db.goals.filter((g) => !g.deleted).toArray(),
    [],
    [] as GoalRecord[],
  )

  const expenseCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === 'expense' && !c.is_archived)
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [categories],
  )

  useEffect(() => {
    if (expenseCategories.length === 0) return
    if (!expenseCategories.some((c) => c.id === budgetCategoryId)) {
      setBudgetCategoryId(expenseCategories[0].id)
    }
  }, [expenseCategories, budgetCategoryId])

  const summary = useMemo(
    () =>
      computeMonthlySummary(selectedMonth, transactions, grabShifts, categories),
    [selectedMonth, transactions, grabShifts, categories],
  )

  const yearlySummary = useMemo(
    () => computeYearlySummary(selectedYear, transactions, grabShifts),
    [selectedYear, transactions, grabShifts],
  )

  const budgetStatuses = useMemo(
    () =>
      computeBudgetStatuses(selectedMonth, budgets, transactions, categories),
    [selectedMonth, budgets, transactions, categories],
  )

  const alertBudgets = useMemo(
    () =>
      budgetStatuses.filter(
        (b) => b.status === 'warning' || b.status === 'over',
      ),
    [budgetStatuses],
  )

  const prevMonthBudgets = useMemo(() => {
    const prev = shiftYearMonth(selectedMonth, -1)
    return budgets.filter((b) => !b.deleted && b.month === prev)
  }, [budgets, selectedMonth])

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

  const yearlyChartData = useMemo(
    () =>
      yearlySummary.months.map((m) => ({
        name: m.shortLabel,
        รายรับ: m.totalIncome,
        รายจ่าย: m.totalExpense,
      })),
    [yearlySummary],
  )

  async function handleSaveBudget(e: FormEvent) {
    e.preventDefault()
    setBudgetError(null)
    setBudgetFeedback(null)
    try {
      await upsertBudget({
        category_id: budgetCategoryId,
        month: selectedMonth,
        limit_amount: Number(budgetLimit),
      })
      setBudgetLimit('')
      setBudgetFeedback('ตั้งงบประมาณเรียบร้อย')
    } catch (err) {
      setBudgetError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  async function handleCopyPrevBudgets() {
    setBudgetError(null)
    for (const prev of prevMonthBudgets) {
      await upsertBudget({
        category_id: prev.category_id,
        month: selectedMonth,
        limit_amount: prev.limit_amount,
      })
    }
    setBudgetFeedback(`คัดลอกงบจากเดือนก่อนแล้ว ${prevMonthBudgets.length} หมวด`)
  }

  function handleExportExcel() {
    const bytes = buildWalletExcelWorkbook({
      year: selectedYear,
      categories,
      accounts,
      transactions,
      grabShifts,
      goals,
    })
    const safeBytes = new Uint8Array(bytes)
    const blob = new Blob([safeBytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `finfin-wallet-${toBuddhistYear(selectedYear)}.xlsx`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="space-y-4">
      {tab !== 'yearly' ? (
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
      ) : (
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y - 1)}
            className="rounded-xl p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label="ปีก่อนหน้า"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-slate-900">
            ปี พ.ศ. {toBuddhistYear(selectedYear)} ({selectedYear})
          </span>
          <button
            type="button"
            onClick={() => setSelectedYear((y) => y + 1)}
            className="rounded-xl p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label="ปีถัดไป"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => switchTab('overview')}
          className={cn(
            'rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'overview'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600',
          )}
        >
          รายเดือน
        </button>
        <button
          type="button"
          onClick={() => switchTab('budgets')}
          className={cn(
            'inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'budgets'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600',
          )}
        >
          <span>งบประมาณ</span>
          {alertBudgets.length > 0 && (
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
              {alertBudgets.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => switchTab('yearly')}
          className={cn(
            'rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'yearly'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600',
          )}
        >
          ทั้งปี &amp; Excel
        </button>
      </div>

      {tab !== 'yearly' && alertBudgets.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 shadow-sm">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              งบประมาณเดือนนี้ถึงเกณฑ์เตือน 80% ({alertBudgets.length} หมวด)
            </p>
            <p className="mt-0.5 text-[11px] text-amber-800">
              {alertBudgets
                .map(
                  (b) =>
                    `${b.categoryName}: ใช้ไป ${b.percentUsed}% (${formatBaht(b.spentAmount)} / ${formatBaht(b.limitAmount)})`,
                )
                .join(' · ')}
            </p>
          </div>
        </div>
      )}

      {tab === 'overview' && (
        <>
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
              <span className="text-[11px] text-slate-500">
                กดที่หมวดเพื่อดูรายการ
              </span>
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
                            setExpandedCategoryId(
                              isOpen ? null : item.categoryId,
                            )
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
                                          น้ำมัน {formatBaht(s.fuel_cost)} ·
                                          อื่นๆ {formatBaht(s.other_cost)}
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
                  <Tooltip
                    formatter={(value) => formatBaht(Number(value ?? 0))}
                  />
                  <Bar dataKey="รายรับ" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="รายจ่าย" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {tab === 'budgets' && (
        <>
          <form
            onSubmit={handleSaveBudget}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                ตั้งงบประมาณเดือน {formatThaiMonth(selectedMonth)}
              </h2>
              {budgetStatuses.length === 0 && prevMonthBudgets.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyPrevBudgets}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline"
                >
                  ใช้ค่าเดือนก่อน ({prevMonthBudgets.length})
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  หมวดรายจ่าย
                </label>
                <select
                  value={budgetCategoryId}
                  onChange={(e) => setBudgetCategoryId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500"
                >
                  {expenseCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  วงเงิน (บาท/เดือน)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="1"
                  value={budgetLimit}
                  onChange={(e) => setBudgetLimit(e.target.value)}
                  placeholder="3000"
                  required
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {budgetError && (
              <p className="text-xs font-medium text-rose-600">{budgetError}</p>
            )}
            {budgetFeedback && (
              <p className="text-xs font-medium text-emerald-700">
                {budgetFeedback}
              </p>
            )}

            <button
              type="submit"
              disabled={expenseCategories.length === 0}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              บันทึกงบประมาณ
            </button>
          </form>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">
              ติดตามงบประมาณ ({budgetStatuses.length} หมวด)
            </h3>

            {budgetStatuses.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                ยังไม่ได้ตั้งงบประมาณในเดือนนี้ (ตั้งไว้เพื่อรับแจ้งเตือนเมื่อใช้ถึง 80%)
              </p>
            ) : (
              <ul className="space-y-3">
                {budgetStatuses.map((b) => {
                  const barWidth = Math.min(100, b.percentUsed)
                  return (
                    <li
                      key={b.budgetId}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: b.categoryColor }}
                          />
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {b.categoryName}
                          </span>
                          {b.status === 'over' && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              เกินงบ
                            </span>
                          )}
                          {b.status === 'warning' && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              ถึง 80%
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('ลบงบประมาณหมวดนี้ใช่ไหม?')) {
                              void deleteBudget(b.budgetId)
                            }
                          }}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="ลบงบประมาณ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            b.status === 'over'
                              ? 'bg-rose-600'
                              : b.status === 'warning'
                                ? 'bg-amber-500'
                                : 'bg-emerald-600',
                          )}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600">
                        <span>
                          ใช้ไป {formatBaht(b.spentAmount)} /{' '}
                          {formatBaht(b.limitAmount)} ({b.percentUsed}%)
                        </span>
                        <span
                          className={cn(
                            'font-semibold',
                            b.remainingAmount < 0
                              ? 'text-rose-600'
                              : 'text-slate-700',
                          )}
                        >
                          {b.remainingAmount >= 0
                            ? `เหลือ ${formatBaht(b.remainingAmount)}`
                            : `เกิน ${formatBaht(Math.abs(b.remainingAmount))}`}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {tab === 'yearly' && (
        <>
          <div className="space-y-3 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 p-4 text-white shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs text-emerald-100">
                เงินเหลือทั้งปี พ.ศ. {toBuddhistYear(selectedYear)}
              </span>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                ส่งออก Excel
              </button>
            </div>
            <p className="text-2xl font-bold">
              {formatBaht(yearlySummary.totalBalance)}
            </p>
            <div className="grid grid-cols-3 gap-2 border-t border-white/20 pt-2.5 text-xs">
              <div>
                <span className="text-[11px] text-emerald-100">รายรับทั้งปี</span>
                <p className="font-bold">
                  {formatBaht(yearlySummary.totalIncome)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-emerald-100">รายจ่ายทั้งปี</span>
                <p className="font-bold">
                  {formatBaht(yearlySummary.totalExpense)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-emerald-100">สุทธิ Grab</span>
                <p className="font-bold">
                  {formatBaht(yearlySummary.grabNetIncome)}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">
              กราฟรายรับ-รายจ่าย 12 เดือน
            </h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={yearlyChartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={44} />
                  <Tooltip
                    formatter={(value) => formatBaht(Number(value ?? 0))}
                  />
                  <Bar dataKey="รายรับ" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="รายจ่าย" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">
              ตารางรายเดือนทั้งปี
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                    <th className="py-1.5">เดือน</th>
                    <th className="py-1.5 text-right">รายรับ</th>
                    <th className="py-1.5 text-right">รายจ่าย</th>
                    <th className="py-1.5 text-right">คงเหลือ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {yearlySummary.months.map((m) => (
                    <tr key={m.month}>
                      <td className="py-2 font-medium text-slate-700">
                        {m.shortLabel}
                      </td>
                      <td className="py-2 text-right text-emerald-700">
                        {formatBaht(m.totalIncome)}
                      </td>
                      <td className="py-2 text-right text-rose-600">
                        {formatBaht(m.totalExpense)}
                      </td>
                      <td
                        className={cn(
                          'py-2 text-right font-semibold',
                          m.balance >= 0 ? 'text-slate-900' : 'text-rose-600',
                        )}
                      >
                        {formatBaht(m.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
