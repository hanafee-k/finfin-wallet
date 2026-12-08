import type {
  AccountRecord,
  BudgetRecord,
  CategoryRecord,
  GoalRecord,
  GrabShiftRecord,
  RecurringRecord,
  TransactionRecord,
} from '../db'
import { shiftYearMonth } from './format'

export const GRAB_EXPENSE_CATEGORY_ID = '__grab_expense__'

/** Convert Baht number to integer satang to prevent floating-point drift. */
export function toSatang(baht: number): number {
  if (!Number.isFinite(baht)) return 0
  return Math.round(baht * 100)
}

/** Convert integer satang back to Baht (2 decimal places). */
export function fromSatang(satang: number): number {
  return Math.round(satang) / 100
}

export interface GrabShiftComputed {
  grossIncome: number
  totalCost: number
  netIncome: number
}

export function computeGrabShift(
  shift: Pick<
    GrabShiftRecord,
    'fare' | 'tip' | 'bonus' | 'fuel_cost' | 'other_cost'
  >,
): GrabShiftComputed {
  const grossSatang =
    toSatang(shift.fare) + toSatang(shift.tip) + toSatang(shift.bonus)
  const costSatang = toSatang(shift.fuel_cost) + toSatang(shift.other_cost)
  return {
    grossIncome: fromSatang(grossSatang),
    totalCost: fromSatang(costSatang),
    netIncome: fromSatang(grossSatang - costSatang),
  }
}

export interface GrabSummaryStats {
  shiftCount: number
  activeDays: number
  totalGross: number
  totalCost: number
  totalNet: number
  totalTip: number
  totalTrips: number
  totalHours: number
  netPerDay: number
  netPerHour: number
  netPerTrip: number
  avgTipPerShift: number
  avgTipPerTrip: number
}

export function computeGrabSummary(
  shifts: readonly GrabShiftRecord[],
): GrabSummaryStats {
  const active = shifts.filter((s) => !s.deleted)
  if (active.length === 0) {
    return {
      shiftCount: 0,
      activeDays: 0,
      totalGross: 0,
      totalCost: 0,
      totalNet: 0,
      totalTip: 0,
      totalTrips: 0,
      totalHours: 0,
      netPerDay: 0,
      netPerHour: 0,
      netPerTrip: 0,
      avgTipPerShift: 0,
      avgTipPerTrip: 0,
    }
  }

  let grossSatang = 0
  let costSatang = 0
  let tipSatang = 0
  let totalTrips = 0
  let totalHours = 0
  const days = new Set<string>()

  for (const s of active) {
    grossSatang += toSatang(s.fare) + toSatang(s.tip) + toSatang(s.bonus)
    costSatang += toSatang(s.fuel_cost) + toSatang(s.other_cost)
    tipSatang += toSatang(s.tip)
    totalTrips += s.trips
    totalHours += s.hours
    days.add(s.date)
  }

  const netSatang = grossSatang - costSatang
  const totalNet = fromSatang(netSatang)
  const totalTip = fromSatang(tipSatang)
  const activeDays = days.size

  return {
    shiftCount: active.length,
    activeDays,
    totalGross: fromSatang(grossSatang),
    totalCost: fromSatang(costSatang),
    totalNet,
    totalTip,
    totalTrips,
    totalHours: Math.round(totalHours * 100) / 100,
    netPerDay: activeDays > 0 ? fromSatang(netSatang / activeDays) : 0,
    netPerHour: totalHours > 0 ? fromSatang(netSatang / totalHours) : 0,
    netPerTrip: totalTrips > 0 ? fromSatang(netSatang / totalTrips) : 0,
    avgTipPerShift: fromSatang(tipSatang / active.length),
    avgTipPerTrip: totalTrips > 0 ? fromSatang(tipSatang / totalTrips) : 0,
  }
}

export interface ExpenseCategoryBreakdownItem {
  categoryId: string
  name: string
  color: string
  amount: number
  percentage: number
  isGrabCost: boolean
  transactionIds: string[]
  grabShiftIds: string[]
}

export interface MonthlySummaryResult {
  month: string
  previousMonth: string
  transactionIncome: number
  grabGrossIncome: number
  totalIncome: number
  transactionExpense: number
  grabCostExpense: number
  totalExpense: number
  balance: number
  previousIncome: number
  previousExpense: number
  previousBalance: number
  incomeDiff: number
  expenseDiff: number
  balanceDiff: number
  expenseBreakdown: ExpenseCategoryBreakdownItem[]
}

function sumMonthTotals(
  month: string,
  transactions: readonly TransactionRecord[],
  grabShifts: readonly GrabShiftRecord[],
) {
  let txIncomeSatang = 0
  let txExpenseSatang = 0
  let grabGrossSatang = 0
  let grabCostSatang = 0

  for (const tx of transactions) {
    if (tx.deleted || !tx.date.startsWith(month)) continue
    if (tx.type === 'income') {
      txIncomeSatang += toSatang(tx.amount)
    } else {
      txExpenseSatang += toSatang(tx.amount)
    }
  }

  for (const shift of grabShifts) {
    if (shift.deleted || !shift.date.startsWith(month)) continue
    grabGrossSatang +=
      toSatang(shift.fare) + toSatang(shift.tip) + toSatang(shift.bonus)
    grabCostSatang += toSatang(shift.fuel_cost) + toSatang(shift.other_cost)
  }

  const totalIncomeSatang = txIncomeSatang + grabGrossSatang
  const totalExpenseSatang = txExpenseSatang + grabCostSatang

  return {
    txIncomeSatang,
    txExpenseSatang,
    grabGrossSatang,
    grabCostSatang,
    totalIncomeSatang,
    totalExpenseSatang,
    balanceSatang: totalIncomeSatang - totalExpenseSatang,
  }
}

export function computeMonthlySummary(
  month: string,
  transactions: readonly TransactionRecord[],
  grabShifts: readonly GrabShiftRecord[],
  categories: readonly CategoryRecord[],
): MonthlySummaryResult {
  const previousMonth = shiftYearMonth(month, -1)
  const curr = sumMonthTotals(month, transactions, grabShifts)
  const prev = sumMonthTotals(previousMonth, transactions, grabShifts)

  const categoryMap = new Map<string, CategoryRecord>()
  for (const cat of categories) {
    categoryMap.set(cat.id, cat)
  }

  const grouped = new Map<
    string,
    {
      name: string
      color: string
      satang: number
      isGrabCost: boolean
      transactionIds: string[]
      grabShiftIds: string[]
    }
  >()

  for (const tx of transactions) {
    if (tx.deleted || tx.type !== 'expense' || !tx.date.startsWith(month)) {
      continue
    }
    const cat = categoryMap.get(tx.category_id)
    const key = tx.category_id
    const existing = grouped.get(key)
    const satang = toSatang(tx.amount)
    if (existing) {
      existing.satang += satang
      existing.transactionIds.push(tx.id)
    } else {
      grouped.set(key, {
        name: cat?.name ?? 'ไม่ระบุหมวดหมู่',
        color: cat?.color ?? '#64748b',
        satang,
        isGrabCost: false,
        transactionIds: [tx.id],
        grabShiftIds: [],
      })
    }
  }

  if (curr.grabCostSatang > 0) {
    const grabShiftIds = grabShifts
      .filter(
        (s) =>
          !s.deleted &&
          s.date.startsWith(month) &&
          toSatang(s.fuel_cost) + toSatang(s.other_cost) > 0,
      )
      .map((s) => s.id)

    grouped.set(GRAB_EXPENSE_CATEGORY_ID, {
      name: 'ค่าใช้จ่ายขับ Grab',
      color: '#E8622A',
      satang: curr.grabCostSatang,
      isGrabCost: true,
      transactionIds: [],
      grabShiftIds,
    })
  }

  const totalExpenseSatang = curr.totalExpenseSatang
  const expenseBreakdown: ExpenseCategoryBreakdownItem[] = Array.from(
    grouped.entries(),
  )
    .map(([categoryId, item]) => ({
      categoryId,
      name: item.name,
      color: item.color,
      amount: fromSatang(item.satang),
      percentage:
        totalExpenseSatang > 0
          ? Math.round((item.satang / totalExpenseSatang) * 1000) / 10
          : 0,
      isGrabCost: item.isGrabCost,
      transactionIds: item.transactionIds,
      grabShiftIds: item.grabShiftIds,
    }))
    .sort((a, b) => b.amount - a.amount)

  return {
    month,
    previousMonth,
    transactionIncome: fromSatang(curr.txIncomeSatang),
    grabGrossIncome: fromSatang(curr.grabGrossSatang),
    totalIncome: fromSatang(curr.totalIncomeSatang),
    transactionExpense: fromSatang(curr.txExpenseSatang),
    grabCostExpense: fromSatang(curr.grabCostSatang),
    totalExpense: fromSatang(curr.totalExpenseSatang),
    balance: fromSatang(curr.balanceSatang),
    previousIncome: fromSatang(prev.totalIncomeSatang),
    previousExpense: fromSatang(prev.totalExpenseSatang),
    previousBalance: fromSatang(prev.balanceSatang),
    incomeDiff: fromSatang(curr.totalIncomeSatang - prev.totalIncomeSatang),
    expenseDiff: fromSatang(curr.totalExpenseSatang - prev.totalExpenseSatang),
    balanceDiff: fromSatang(curr.balanceSatang - prev.balanceSatang),
    expenseBreakdown,
  }
}

export type BudgetHealthStatus = 'ok' | 'warning' | 'over'

export interface BudgetStatusItem {
  budgetId: string
  categoryId: string
  categoryName: string
  categoryColor: string
  month: string
  limitAmount: number
  spentAmount: number
  remainingAmount: number
  percentUsed: number
  status: BudgetHealthStatus
}

export function computeBudgetStatuses(
  month: string,
  budgets: readonly BudgetRecord[],
  transactions: readonly TransactionRecord[],
  categories: readonly CategoryRecord[],
): BudgetStatusItem[] {
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const spentSatangByCat = new Map<string, number>()

  for (const tx of transactions) {
    if (tx.deleted || tx.type !== 'expense' || !tx.date.startsWith(month)) {
      continue
    }
    const prev = spentSatangByCat.get(tx.category_id) ?? 0
    spentSatangByCat.set(tx.category_id, prev + toSatang(tx.amount))
  }

  return budgets
    .filter((b) => !b.deleted && b.month === month && b.limit_amount > 0)
    .map((b) => {
      const cat = categoryMap.get(b.category_id)
      const limitSatang = toSatang(b.limit_amount)
      const spentSatang = spentSatangByCat.get(b.category_id) ?? 0
      const percentUsed =
        limitSatang > 0
          ? Math.round((spentSatang / limitSatang) * 1000) / 10
          : 0
      const status: BudgetHealthStatus =
        spentSatang > limitSatang
          ? 'over'
          : percentUsed >= 80
            ? 'warning'
            : 'ok'

      return {
        budgetId: b.id,
        categoryId: b.category_id,
        categoryName: cat?.name ?? 'ไม่ระบุหมวดหมู่',
        categoryColor: cat?.color ?? '#64748b',
        month: b.month,
        limitAmount: fromSatang(limitSatang),
        spentAmount: fromSatang(spentSatang),
        remainingAmount: fromSatang(limitSatang - spentSatang),
        percentUsed,
        status,
      }
    })
    .sort((a, b) => b.percentUsed - a.percentUsed)
}

export interface GrabDailyGoalProgress {
  date: string
  target: number
  netToday: number
  remaining: number
  percent: number
  achieved: boolean
}

export function computeGrabDailyProgress(
  shifts: readonly GrabShiftRecord[],
  dateISO: string,
  dailyTarget: number,
): GrabDailyGoalProgress {
  let netSatang = 0
  for (const s of shifts) {
    if (s.deleted || s.date !== dateISO) continue
    netSatang +=
      toSatang(s.fare) +
      toSatang(s.tip) +
      toSatang(s.bonus) -
      toSatang(s.fuel_cost) -
      toSatang(s.other_cost)
  }

  const targetSatang = toSatang(Math.max(0, dailyTarget))
  const netToday = fromSatang(netSatang)
  const target = fromSatang(targetSatang)
  const remaining = fromSatang(Math.max(0, targetSatang - netSatang))
  const percent =
    targetSatang > 0
      ? Math.min(100, Math.round((netSatang / targetSatang) * 1000) / 10)
      : 0

  return {
    date: dateISO,
    target,
    netToday,
    remaining,
    percent,
    achieved: targetSatang > 0 && netSatang >= targetSatang,
  }
}

export function countGrabGoalDays(
  shifts: readonly GrabShiftRecord[],
  month: string,
  dailyTarget: number,
): { hitDays: number; totalDays: number } {
  const targetSatang = toSatang(Math.max(0, dailyTarget))
  const dayNetMap = new Map<string, number>()

  for (const s of shifts) {
    if (s.deleted || !s.date.startsWith(month)) continue
    const net =
      toSatang(s.fare) +
      toSatang(s.tip) +
      toSatang(s.bonus) -
      toSatang(s.fuel_cost) -
      toSatang(s.other_cost)
    dayNetMap.set(s.date, (dayNetMap.get(s.date) ?? 0) + net)
  }

  let hitDays = 0
  if (targetSatang > 0) {
    for (const net of dayNetMap.values()) {
      if (net >= targetSatang) hitDays++
    }
  }

  return {
    hitDays,
    totalDays: dayNetMap.size,
  }
}

const WEEKDAY_META: Record<number, { short: string; full: string }> = {
  1: { short: 'จ.', full: 'วันจันทร์' },
  2: { short: 'อ.', full: 'วันอังคาร' },
  3: { short: 'พ.', full: 'วันพุธ' },
  4: { short: 'พฤ.', full: 'วันพฤหัสบดี' },
  5: { short: 'ศ.', full: 'วันศุกร์' },
  6: { short: 'ส.', full: 'วันเสาร์' },
  0: { short: 'อา.', full: 'วันอาทิตย์' },
}

const WEEKDAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

export interface WeekdayGrabStat {
  weekday: number
  shortLabel: string
  fullLabel: string
  activeDays: number
  totalNet: number
  avgNetPerDay: number
  avgTripsPerDay: number
  avgHoursPerDay: number
}

export interface GrabWeekdayAnalysis {
  days: WeekdayGrabStat[]
  bestDay: WeekdayGrabStat | null
}

function getWeekdayFromISODate(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return null
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  )
  return dt.getUTCDay()
}

export function computeGrabWeekdayStats(
  shifts: readonly GrabShiftRecord[],
): GrabWeekdayAnalysis {
  // Aggregate by calendar date first so multiple shifts on the same day count as 1 active day
  const byDate = new Map<
    string,
    { netSatang: number; trips: number; hours: number; weekday: number }
  >()

  for (const s of shifts) {
    if (s.deleted) continue
    const weekday = getWeekdayFromISODate(s.date)
    if (weekday === null) continue
    const netSatang =
      toSatang(s.fare) +
      toSatang(s.tip) +
      toSatang(s.bonus) -
      toSatang(s.fuel_cost) -
      toSatang(s.other_cost)
    const prev = byDate.get(s.date)
    if (prev) {
      prev.netSatang += netSatang
      prev.trips += s.trips
      prev.hours += s.hours
    } else {
      byDate.set(s.date, {
        netSatang,
        trips: s.trips,
        hours: s.hours,
        weekday,
      })
    }
  }

  const byWeekday = new Map<
    number,
    { activeDays: number; netSatang: number; trips: number; hours: number }
  >()

  for (const day of byDate.values()) {
    const prev = byWeekday.get(day.weekday)
    if (prev) {
      prev.activeDays += 1
      prev.netSatang += day.netSatang
      prev.trips += day.trips
      prev.hours += day.hours
    } else {
      byWeekday.set(day.weekday, {
        activeDays: 1,
        netSatang: day.netSatang,
        trips: day.trips,
        hours: day.hours,
      })
    }
  }

  let bestDay: WeekdayGrabStat | null = null
  const days: WeekdayGrabStat[] = WEEKDAY_DISPLAY_ORDER.map((weekday) => {
    const meta = WEEKDAY_META[weekday]
    const agg = byWeekday.get(weekday)
    const activeDays = agg?.activeDays ?? 0
    const totalNet = fromSatang(agg?.netSatang ?? 0)
    const avgNetPerDay =
      activeDays > 0 && agg ? fromSatang(agg.netSatang / activeDays) : 0
    const avgTripsPerDay =
      activeDays > 0 && agg
        ? Math.round((agg.trips / activeDays) * 10) / 10
        : 0
    const avgHoursPerDay =
      activeDays > 0 && agg
        ? Math.round((agg.hours / activeDays) * 10) / 10
        : 0

    const stat: WeekdayGrabStat = {
      weekday,
      shortLabel: meta.short,
      fullLabel: meta.full,
      activeDays,
      totalNet,
      avgNetPerDay,
      avgTripsPerDay,
      avgHoursPerDay,
    }

    if (
      activeDays > 0 &&
      (!bestDay || stat.avgNetPerDay > bestDay.avgNetPerDay)
    ) {
      bestDay = stat
    }
    return stat
  })

  return { days, bestDay }
}

/** Clamp recurring day_of_month to the last valid calendar day of YYYY-MM. */
export function buildRecurringTransactionDate(
  yearMonth: string,
  dayOfMonth: number,
): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim())
  if (!match) return `${yearMonth}-01`
  const year = Number(match[1])
  const month = Number(match[2])
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const clampedDay = Math.max(1, Math.min(Math.round(dayOfMonth), lastDay))
  return `${yearMonth}-${String(clampedDay).padStart(2, '0')}`
}

function fnv1a32(input: string, seed: number): number {
  let h = seed >>> 0
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Deterministic UUID v4-formatted ID for a recurring item in a given YYYY-MM month. */
export function computeRecurringInstanceUuid(
  recurringId: string,
  yearMonth: string,
): string {
  const key = `${recurringId}:${yearMonth}`
  const p1 = fnv1a32(`a:${key}`, 0x811c9dc5)
  const p2 = fnv1a32(`b:${key}`, 0x9e3779b9)
  const p3 = fnv1a32(`c:${key}`, 0x85ebca6b)
  const p4 = fnv1a32(`d:${key}`, 0xc2b2ae35)

  const bytes = new Uint8Array(16)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, p1)
  view.setUint32(4, p2)
  view.setUint32(8, p3)
  view.setUint32(12, p4)

  bytes[6] = (bytes[6] & 0x0f) | 0x40 // UUID version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // RFC 4122 variant

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

export interface DueRecurringItem {
  recurring: RecurringRecord
  instanceId: string
  dueDate: string
}

export function findDueRecurringItems(
  recurringList: readonly RecurringRecord[],
  existingTransactions: readonly Pick<TransactionRecord, 'id'>[],
  todayISO: string,
): DueRecurringItem[] {
  const month = todayISO.slice(0, 7)
  const existingIds = new Set(existingTransactions.map((t) => t.id))
  const due: DueRecurringItem[] = []

  for (const item of recurringList) {
    if (item.deleted || !item.active) continue
    const dueDate = buildRecurringTransactionDate(month, item.day_of_month)
    if (dueDate > todayISO) continue
    const instanceId = computeRecurringInstanceUuid(item.id, month)
    if (existingIds.has(instanceId)) continue
    due.push({ recurring: item, instanceId, dueDate })
  }

  return due.sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

export interface AccountBalanceItem {
  account: AccountRecord
  income: number
  expense: number
  currentBalance: number
}

export function computeAccountBalances(
  accounts: readonly AccountRecord[],
  transactions: readonly TransactionRecord[],
): AccountBalanceItem[] {
  const incomeSatangByAcc = new Map<string, number>()
  const expenseSatangByAcc = new Map<string, number>()

  for (const tx of transactions) {
    if (tx.deleted || !tx.account_id) continue
    const satang = toSatang(tx.amount)
    if (tx.type === 'income') {
      incomeSatangByAcc.set(
        tx.account_id,
        (incomeSatangByAcc.get(tx.account_id) ?? 0) + satang,
      )
    } else {
      expenseSatangByAcc.set(
        tx.account_id,
        (expenseSatangByAcc.get(tx.account_id) ?? 0) + satang,
      )
    }
  }

  return accounts
    .filter((a) => !a.deleted)
    .map((account) => {
      const initSatang = toSatang(account.initial_balance)
      const inSatang = incomeSatangByAcc.get(account.id) ?? 0
      const outSatang = expenseSatangByAcc.get(account.id) ?? 0
      return {
        account,
        income: fromSatang(inSatang),
        expense: fromSatang(outSatang),
        currentBalance: fromSatang(initSatang + inSatang - outSatang),
      }
    })
}

export interface GoalProgressInfo {
  percent: number
  remaining: number
  isCompleted: boolean
}

export function computeGoalProgress(
  goal: Pick<GoalRecord, 'target_amount' | 'saved_amount'>,
): GoalProgressInfo {
  const targetSatang = toSatang(Math.max(0, goal.target_amount))
  const savedSatang = toSatang(Math.max(0, goal.saved_amount))
  const percent =
    targetSatang > 0
      ? Math.min(100, Math.round((savedSatang / targetSatang) * 1000) / 10)
      : 0
  return {
    percent,
    remaining: fromSatang(Math.max(0, targetSatang - savedSatang)),
    isCompleted: targetSatang > 0 && savedSatang >= targetSatang,
  }
}

export interface YearlyMonthRow {
  month: string
  shortLabel: string
  txIncome: number
  grabIncome: number
  totalIncome: number
  txExpense: number
  grabCost: number
  totalExpense: number
  balance: number
}

export interface YearlySummaryResult {
  year: number
  totalIncome: number
  totalExpense: number
  totalBalance: number
  grabGrossIncome: number
  grabCostExpense: number
  grabNetIncome: number
  grabTrips: number
  grabHours: number
  months: YearlyMonthRow[]
}

const SHORT_MONTH_LABELS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const

export function computeYearlySummary(
  year: number,
  transactions: readonly TransactionRecord[],
  grabShifts: readonly GrabShiftRecord[],
): YearlySummaryResult {
  const yearPrefix = `${year}-`
  const monthBuckets = Array.from({ length: 12 }, () => ({
    txIncomeSatang: 0,
    txExpenseSatang: 0,
    grabIncomeSatang: 0,
    grabCostSatang: 0,
  }))

  let grabTrips = 0
  let grabHours = 0

  for (const tx of transactions) {
    if (tx.deleted || !tx.date.startsWith(yearPrefix)) continue
    const mIdx = Number(tx.date.slice(5, 7)) - 1
    if (mIdx < 0 || mIdx > 11) continue
    const satang = toSatang(tx.amount)
    if (tx.type === 'income') {
      monthBuckets[mIdx].txIncomeSatang += satang
    } else {
      monthBuckets[mIdx].txExpenseSatang += satang
    }
  }

  for (const shift of grabShifts) {
    if (shift.deleted || !shift.date.startsWith(yearPrefix)) continue
    const mIdx = Number(shift.date.slice(5, 7)) - 1
    if (mIdx < 0 || mIdx > 11) continue
    monthBuckets[mIdx].grabIncomeSatang +=
      toSatang(shift.fare) + toSatang(shift.tip) + toSatang(shift.bonus)
    monthBuckets[mIdx].grabCostSatang +=
      toSatang(shift.fuel_cost) + toSatang(shift.other_cost)
    grabTrips += shift.trips
    grabHours += shift.hours
  }

  let totalIncomeSatang = 0
  let totalExpenseSatang = 0
  let grabGrossSatang = 0
  let grabCostSatang = 0

  const months: YearlyMonthRow[] = monthBuckets.map((b, idx) => {
    const incSatang = b.txIncomeSatang + b.grabIncomeSatang
    const expSatang = b.txExpenseSatang + b.grabCostSatang
    totalIncomeSatang += incSatang
    totalExpenseSatang += expSatang
    grabGrossSatang += b.grabIncomeSatang
    grabCostSatang += b.grabCostSatang

    return {
      month: `${year}-${String(idx + 1).padStart(2, '0')}`,
      shortLabel: SHORT_MONTH_LABELS[idx],
      txIncome: fromSatang(b.txIncomeSatang),
      grabIncome: fromSatang(b.grabIncomeSatang),
      totalIncome: fromSatang(incSatang),
      txExpense: fromSatang(b.txExpenseSatang),
      grabCost: fromSatang(b.grabCostSatang),
      totalExpense: fromSatang(expSatang),
      balance: fromSatang(incSatang - expSatang),
    }
  })

  return {
    year,
    totalIncome: fromSatang(totalIncomeSatang),
    totalExpense: fromSatang(totalExpenseSatang),
    totalBalance: fromSatang(totalIncomeSatang - totalExpenseSatang),
    grabGrossIncome: fromSatang(grabGrossSatang),
    grabCostExpense: fromSatang(grabCostSatang),
    grabNetIncome: fromSatang(grabGrossSatang - grabCostSatang),
    grabTrips,
    grabHours: Math.round(grabHours * 100) / 100,
    months,
  }
}
