import type {
  AccountRecord,
  AllocationSpendRecord,
  BudgetRecord,
  CategoryRecord,
  FixedExpenseRecord,
  GoalRecord,
  GrabShiftRecord,
  InstallmentRecord,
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
  allocationSpendIds: string[]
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
  allocationSpends: readonly AllocationSpendRecord[] = [],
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

  for (const spend of allocationSpends) {
    if (spend.deleted || !spend.date.startsWith(month)) continue
    txExpenseSatang += toSatang(spend.amount)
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
  allocationSpends: readonly AllocationSpendRecord[] = [],
): MonthlySummaryResult {
  const previousMonth = shiftYearMonth(month, -1)
  const curr = sumMonthTotals(month, transactions, grabShifts, allocationSpends)
  const prev = sumMonthTotals(
    previousMonth,
    transactions,
    grabShifts,
    allocationSpends,
  )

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
      allocationSpendIds: string[]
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
        allocationSpendIds: [],
        grabShiftIds: [],
      })
    }
  }

  for (const spend of allocationSpends) {
    if (spend.deleted || !spend.date.startsWith(month)) continue
    const cat = categoryMap.get(spend.category_id)
    const key = spend.category_id
    const existing = grouped.get(key)
    const satang = toSatang(spend.amount)
    if (existing) {
      existing.satang += satang
      existing.allocationSpendIds.push(spend.id)
    } else {
      grouped.set(key, {
        name: cat?.name ?? 'ไม่ระบุหมวดหมู่',
        color: cat?.color ?? '#64748b',
        satang,
        isGrabCost: false,
        transactionIds: [],
        allocationSpendIds: [spend.id],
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
      color: '#C15F37',
      satang: curr.grabCostSatang,
      isGrabCost: true,
      transactionIds: [],
      allocationSpendIds: [],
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
      allocationSpendIds: item.allocationSpendIds,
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
  allocationSpends: readonly AllocationSpendRecord[] = [],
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

  for (const spend of allocationSpends) {
    if (spend.deleted || !spend.date.startsWith(month)) continue
    const prev = spentSatangByCat.get(spend.category_id) ?? 0
    spentSatangByCat.set(spend.category_id, prev + toSatang(spend.amount))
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
  allocationSpends: readonly AllocationSpendRecord[] = [],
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

  for (const spend of allocationSpends) {
    if (spend.deleted || !spend.date.startsWith(yearPrefix)) continue
    const mIdx = Number(spend.date.slice(5, 7)) - 1
    if (mIdx < 0 || mIdx > 11) continue
    monthBuckets[mIdx].txExpenseSatang += toSatang(spend.amount)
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

const INSTALLMENT_TOTAL_META_REGEX = /\s*\[ยอดรวม:(\d+(?:\.\d{1,2})?)\]\s*$/

export function parseInstallmentNoteMeta(note: string): {
  cleanNote: string
  totalAmount: number | null
} {
  const match = INSTALLMENT_TOTAL_META_REGEX.exec(note)
  if (!match) {
    return { cleanNote: note.trim(), totalAmount: null }
  }
  const parsed = Number(match[1])
  const cleanNote = note.replace(INSTALLMENT_TOTAL_META_REGEX, '').trim()
  return {
    cleanNote,
    totalAmount: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
  }
}

export function formatInstallmentNoteWithTotal(
  cleanNote: string,
  totalAmount: number | null,
): string {
  const trimmed = cleanNote.replace(INSTALLMENT_TOTAL_META_REGEX, '').trim()
  if (totalAmount === null || !Number.isFinite(totalAmount) || totalAmount <= 0) {
    return trimmed
  }
  const normalized = fromSatang(toSatang(totalAmount))
  return trimmed ? `${trimmed} [ยอดรวม:${normalized}]` : `[ยอดรวม:${normalized}]`
}

export interface InstallmentPlanPreview {
  mode: 'auto' | 'custom'
  totalAmount: number
  totalInstallments: number
  monthlyAmount: number
  lastInstallmentAmount: number
  estimatedPayoffMonths: number
  isExactEven: boolean
}

export function computeInstallmentPlan(params: {
  mode: 'auto' | 'custom'
  totalAmount: number
  totalInstallments: number
  customMonthlyAmount?: number
}): InstallmentPlanPreview | null {
  const totalInstallments = Math.round(params.totalInstallments)
  const totalSatang = toSatang(params.totalAmount)
  if (!Number.isFinite(totalInstallments) || totalInstallments < 1) return null
  if (totalSatang <= 0) return null

  if (params.mode === 'auto') {
    const monthlySatang = Math.round(totalSatang / totalInstallments)
    if (monthlySatang <= 0) return null
    const precedingSatang = monthlySatang * Math.max(0, totalInstallments - 1)
    let lastSatang = totalSatang - precedingSatang
    // If rounding up caused preceding payments to exceed total, floor instead
    const effectiveMonthlySatang =
      lastSatang < 0 ? Math.floor(totalSatang / totalInstallments) : monthlySatang
    lastSatang =
      totalSatang - effectiveMonthlySatang * Math.max(0, totalInstallments - 1)

    return {
      mode: 'auto',
      totalAmount: fromSatang(totalSatang),
      totalInstallments,
      monthlyAmount: fromSatang(effectiveMonthlySatang),
      lastInstallmentAmount: fromSatang(lastSatang),
      estimatedPayoffMonths: totalInstallments,
      isExactEven: lastSatang === effectiveMonthlySatang,
    }
  }

  const customMonthlySatang = toSatang(params.customMonthlyAmount ?? 0)
  if (customMonthlySatang <= 0) return null

  const estimatedPayoffMonths = Math.max(
    1,
    Math.ceil(totalSatang / customMonthlySatang),
  )
  const scheduledPreceding =
    customMonthlySatang * Math.max(0, totalInstallments - 1)
  const rawLastSatang = totalSatang - scheduledPreceding
  const lastSatang =
    rawLastSatang >= 0
      ? rawLastSatang
      : totalSatang -
        customMonthlySatang * Math.max(0, estimatedPayoffMonths - 1)

  return {
    mode: 'custom',
    totalAmount: fromSatang(totalSatang),
    totalInstallments,
    monthlyAmount: fromSatang(customMonthlySatang),
    lastInstallmentAmount: fromSatang(Math.max(0, lastSatang)),
    estimatedPayoffMonths,
    isExactEven:
      estimatedPayoffMonths === totalInstallments &&
      lastSatang === customMonthlySatang,
  }
}

export interface InstallmentStats {
  remainingInstallments: number
  remainingAmount: number
  isCompleted: boolean
  progressPercent: number
}

export interface InstallmentDetail extends InstallmentStats {
  cleanNote: string
  totalAmount: number
  paidAmount: number
  nextPaymentAmount: number
  lastInstallmentAmount: number
  hasCustomTotal: boolean
}

export function computeInstallmentDetail(
  item: Pick<
    InstallmentRecord,
    'monthly_amount' | 'total_installments' | 'paid_installments' | 'note'
  >,
  payments: readonly Pick<AllocationSpendRecord, 'amount' | 'deleted'>[] = [],
): InstallmentDetail {
  const { cleanNote, totalAmount: metaTotal } = parseInstallmentNoteMeta(
    item.note ?? '',
  )
  const total = Math.max(1, Math.round(item.total_installments))
  const activePayments = payments.filter((p) => !p.deleted)
  const paid = Math.max(
    0,
    Math.min(total, Math.max(Math.round(item.paid_installments), activePayments.length)),
  )
  const remainingInstallments = Math.max(0, total - paid)
  const monthlySatang = toSatang(item.monthly_amount)
  const totalSatang =
    metaTotal !== null ? toSatang(metaTotal) : total * monthlySatang

  let paidAmountSatang = 0
  if (activePayments.length > 0) {
    for (const p of activePayments) {
      paidAmountSatang += toSatang(p.amount)
    }
    // If legacy paid_installments is higher than recorded payment rows,
    // account for the unrecorded earlier installments at monthly_amount.
    const unrecordedCount = Math.max(0, paid - activePayments.length)
    paidAmountSatang += unrecordedCount * monthlySatang
  } else {
    paidAmountSatang = paid * monthlySatang
  }

  const remainingSatang =
    remainingInstallments === 0 ? 0 : Math.max(0, totalSatang - paidAmountSatang)

  const lastInstallmentSatang =
    remainingInstallments <= 1
      ? remainingSatang
      : Math.max(
          0,
          remainingSatang - monthlySatang * (remainingInstallments - 1),
        )

  const nextPaymentSatang =
    remainingInstallments === 0
      ? 0
      : remainingInstallments === 1
        ? remainingSatang
        : Math.min(monthlySatang, remainingSatang)

  return {
    cleanNote,
    totalAmount: fromSatang(totalSatang),
    paidAmount: fromSatang(paidAmountSatang),
    remainingInstallments,
    remainingAmount: fromSatang(remainingSatang),
    nextPaymentAmount: fromSatang(nextPaymentSatang),
    lastInstallmentAmount: fromSatang(lastInstallmentSatang),
    hasCustomTotal: metaTotal !== null,
    isCompleted: remainingInstallments === 0,
    progressPercent: Math.round((paid / total) * 1000) / 10,
  }
}

export function computeInstallmentStats(
  item: Pick<
    InstallmentRecord,
    'monthly_amount' | 'total_installments' | 'paid_installments'
  >,
): InstallmentStats {
  const total = Math.max(1, Math.round(item.total_installments))
  const paid = Math.max(0, Math.min(total, Math.round(item.paid_installments)))
  const remainingInstallments = Math.max(0, total - paid)
  const remainingAmount = fromSatang(
    remainingInstallments * toSatang(item.monthly_amount),
  )
  return {
    remainingInstallments,
    remainingAmount,
    isCompleted: remainingInstallments === 0,
    progressPercent: Math.round((paid / total) * 1000) / 10,
  }
}

export type UnifiedHistoryKind = 'transaction' | 'allocation_spend' | 'grab'

export interface UnifiedHistoryItem {
  id: string
  kind: UnifiedHistoryKind
  type: 'income' | 'expense'
  date: string
  month: string
  title: string
  subtitle: string
  categoryColor: string
  amount: number
  updatedAt: string
}

export interface UnifiedHistoryMonthGroup {
  month: string
  totalIncome: number
  totalExpense: number
  items: UnifiedHistoryItem[]
}

export function buildUnifiedHistory(params: {
  transactions: readonly TransactionRecord[]
  allocationSpends: readonly AllocationSpendRecord[]
  grabShifts: readonly GrabShiftRecord[]
  categories: readonly CategoryRecord[]
  accounts?: readonly AccountRecord[]
  filterType?: 'all' | 'income' | 'expense'
  searchQuery?: string
}): UnifiedHistoryMonthGroup[] {
  const {
    transactions,
    allocationSpends,
    grabShifts,
    categories,
    accounts = [],
    filterType = 'all',
    searchQuery = '',
  } = params

  const catMap = new Map(categories.map((c) => [c.id, c]))
  const accMap = new Map(accounts.map((a) => [a.id, a]))
  const items: UnifiedHistoryItem[] = []

  for (const tx of transactions) {
    if (tx.deleted) continue
    const cat = catMap.get(tx.category_id)
    const acc = tx.account_id ? accMap.get(tx.account_id) : undefined
    items.push({
      id: tx.id,
      kind: 'transaction',
      type: tx.type,
      date: tx.date,
      month: tx.date.slice(0, 7),
      title: cat?.name ?? 'ไม่ระบุหมวดหมู่',
      subtitle: [acc?.name, tx.note].filter(Boolean).join(' · '),
      categoryColor: cat?.color ?? '#9CA3AF',
      amount: tx.amount,
      updatedAt: tx.updated_at,
    })
  }

  for (const spend of allocationSpends) {
    if (spend.deleted) continue
    const cat = catMap.get(spend.category_id)
    const sourceBadge =
      spend.source_type === 'fixed_expense'
        ? 'จ่ายประจำ'
        : spend.source_type === 'installment'
          ? 'ผ่อนชำระ'
          : 'หักจากกระเป๋า'
    items.push({
      id: spend.id,
      kind: 'allocation_spend',
      type: 'expense',
      date: spend.date,
      month: spend.date.slice(0, 7),
      title: cat?.name ?? 'หักจากกระเป๋า',
      subtitle: [sourceBadge, spend.note].filter(Boolean).join(' · '),
      categoryColor: cat?.color ?? '#C15F37',
      amount: spend.amount,
      updatedAt: spend.updated_at,
    })
  }

  for (const shift of grabShifts) {
    if (shift.deleted) continue
    const calc = computeGrabShift(shift)
    if (calc.grossIncome > 0) {
      items.push({
        id: shift.id,
        kind: 'grab',
        type: 'income',
        date: shift.date,
        month: shift.date.slice(0, 7),
        title: 'รายได้ขับ Grab',
        subtitle: [
          `ค่ารอบ ฿${shift.fare}`,
          shift.tip > 0 ? `ทิป ฿${shift.tip}` : '',
          shift.bonus > 0 ? `โบนัส ฿${shift.bonus}` : '',
          shift.note,
        ]
          .filter(Boolean)
          .join(' · '),
        categoryColor: '#10b981',
        amount: calc.grossIncome,
        updatedAt: shift.updated_at,
      })
    }
    if (calc.totalCost > 0) {
      items.push({
        id: `${shift.id}:cost`,
        kind: 'grab',
        type: 'expense',
        date: shift.date,
        month: shift.date.slice(0, 7),
        title: 'ค่าใช้จ่ายขับ Grab',
        subtitle: [
          shift.fuel_cost > 0 ? `น้ำมัน ฿${shift.fuel_cost}` : '',
          shift.other_cost > 0 ? `อื่นๆ ฿${shift.other_cost}` : '',
          shift.note,
        ]
          .filter(Boolean)
          .join(' · '),
        categoryColor: '#C15F37',
        amount: calc.totalCost,
        updatedAt: shift.updated_at,
      })
    }
  }

  const q = searchQuery.trim().toLowerCase()
  const filtered = items.filter((item) => {
    if (filterType !== 'all' && item.type !== filterType) return false
    if (!q) return true
    return (
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      String(item.amount).includes(q) ||
      item.date.includes(q)
    )
  })

  filtered.sort((a, b) => {
    const d = b.date.localeCompare(a.date)
    return d !== 0 ? d : b.updatedAt.localeCompare(a.updatedAt)
  })

  const groupMap = new Map<
    string,
    { incomeSatang: number; expenseSatang: number; items: UnifiedHistoryItem[] }
  >()

  for (const item of filtered) {
    const existing = groupMap.get(item.month) ?? {
      incomeSatang: 0,
      expenseSatang: 0,
      items: [],
    }
    if (item.type === 'income') {
      existing.incomeSatang += toSatang(item.amount)
    } else {
      existing.expenseSatang += toSatang(item.amount)
    }
    existing.items.push(item)
    groupMap.set(item.month, existing)
  }

  return Array.from(groupMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, g]) => ({
      month,
      totalIncome: fromSatang(g.incomeSatang),
      totalExpense: fromSatang(g.expenseSatang),
      items: g.items,
    }))
}

export function getDaysInMonth(yearMonth: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim())
  if (!match) return 30
  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) return 30
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export interface IncomeOverviewMonthRow {
  month: string
  recordedDays: number
  daysInMonth: number
  totalIncome: number
  avgPerDay: number
  progressPercent: number
}

export interface IncomeOverviewResult {
  totalRecordedDays: number
  totalIncome: number
  avgPerDay: number
  monthCount: number
  months: IncomeOverviewMonthRow[]
}

export function computeIncomeOverview(
  transactions: readonly TransactionRecord[],
  grabShifts: readonly GrabShiftRecord[],
): IncomeOverviewResult {
  const allDates = new Set<string>()
  const byMonth = new Map<
    string,
    { dates: Set<string>; incomeSatang: number }
  >()
  let totalSatang = 0

  const addIncomeEntry = (date: string, amountSatang: number) => {
    if (amountSatang <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const month = date.slice(0, 7)
    allDates.add(date)
    totalSatang += amountSatang
    let bucket = byMonth.get(month)
    if (!bucket) {
      bucket = { dates: new Set<string>(), incomeSatang: 0 }
      byMonth.set(month, bucket)
    }
    bucket.dates.add(date)
    bucket.incomeSatang += amountSatang
  }

  for (const tx of transactions) {
    if (tx.deleted || tx.type !== 'income') continue
    addIncomeEntry(tx.date, toSatang(tx.amount))
  }

  for (const shift of grabShifts) {
    if (shift.deleted) continue
    const grossSatang =
      toSatang(shift.fare) + toSatang(shift.tip) + toSatang(shift.bonus)
    addIncomeEntry(shift.date, grossSatang)
  }

  const totalRecordedDays = allDates.size
  const totalIncome = fromSatang(totalSatang)
  const avgPerDay =
    totalRecordedDays > 0
      ? fromSatang(Math.round(totalSatang / totalRecordedDays))
      : 0

  const months: IncomeOverviewMonthRow[] = Array.from(byMonth.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, bucket]) => {
      const recordedDays = bucket.dates.size
      const daysInMonth = getDaysInMonth(month)
      const monthIncome = fromSatang(bucket.incomeSatang)
      const monthAvg =
        recordedDays > 0
          ? fromSatang(Math.round(bucket.incomeSatang / recordedDays))
          : 0
      const progressPercent =
        daysInMonth > 0
          ? Math.min(100, Math.round((recordedDays / daysInMonth) * 1000) / 10)
          : 0

      return {
        month,
        recordedDays,
        daysInMonth,
        totalIncome: monthIncome,
        avgPerDay: monthAvg,
        progressPercent,
      }
    })

  return {
    totalRecordedDays,
    totalIncome,
    avgPerDay,
    monthCount: months.length,
    months,
  }
}

export interface MonthlyObligationItem {
  kind: 'fixed' | 'installment'
  id: string
  name: string
  categoryId: string
  dueDay: number
  scheduledAmount: number
  paidAmount: number
  isPaid: boolean
  note: string
  fixedExpense?: FixedExpenseRecord
  installment?: InstallmentRecord
  paidInstallments?: number
  totalInstallments?: number
  remainingInstallments?: number
  remainingAmount?: number
}

export interface MonthlyObligationsResult {
  month: string
  items: MonthlyObligationItem[]
  unpaidItems: MonthlyObligationItem[]
  paidItems: MonthlyObligationItem[]
  totalScheduled: number
  totalPaid: number
  totalRemaining: number
  totalCount: number
  paidCount: number
  unpaidCount: number
  progressPercent: number
}

export function computeMonthlyObligations(
  month: string,
  fixedExpenses: readonly FixedExpenseRecord[],
  installments: readonly InstallmentRecord[],
  allocationSpends: readonly AllocationSpendRecord[],
): MonthlyObligationsResult {
  const fixedMonthSpends = new Map<string, number>()
  const installmentMonthSpends = new Map<string, number>()
  const installmentAllPayments = new Map<string, AllocationSpendRecord[]>()

  for (const spend of allocationSpends) {
    if (spend.deleted || !spend.source_id) continue
    const spendMonth = spend.date.slice(0, 7)
    if (spend.source_type === 'fixed_expense') {
      if (spendMonth === month) {
        fixedMonthSpends.set(
          spend.source_id,
          (fixedMonthSpends.get(spend.source_id) ?? 0) + toSatang(spend.amount),
        )
      }
    } else if (spend.source_type === 'installment') {
      const list = installmentAllPayments.get(spend.source_id) ?? []
      list.push(spend)
      installmentAllPayments.set(spend.source_id, list)
      if (spendMonth === month) {
        installmentMonthSpends.set(
          spend.source_id,
          (installmentMonthSpends.get(spend.source_id) ?? 0) +
            toSatang(spend.amount),
        )
      }
    }
  }

  const items: MonthlyObligationItem[] = []

  for (const fixed of fixedExpenses) {
    if (fixed.deleted) continue
    const monthSpendSatang = fixedMonthSpends.get(fixed.id)
    const hasMonthSpend = monthSpendSatang !== undefined
    const isPaid = hasMonthSpend || fixed.last_paid_month === month
    const paidAmount = hasMonthSpend
      ? fromSatang(monthSpendSatang)
      : isPaid
        ? (fixed.last_paid_amount ?? fixed.amount)
        : 0

    items.push({
      kind: 'fixed',
      id: fixed.id,
      name: fixed.name,
      categoryId: fixed.category_id,
      dueDay: fixed.due_day,
      scheduledAmount: fixed.amount,
      paidAmount,
      isPaid,
      note: fixed.note,
      fixedExpense: fixed,
    })
  }

  for (const inst of installments) {
    if (inst.deleted) continue
    const instPayments = installmentAllPayments.get(inst.id) ?? []
    const paidInstallments = Math.max(
      inst.paid_installments,
      instPayments.length,
    )
    const monthSpendSatang = installmentMonthSpends.get(inst.id)
    const hasMonthSpend = monthSpendSatang !== undefined
    const isPaidInMonth = hasMonthSpend || inst.last_paid_month === month
    const isCompleted = paidInstallments >= inst.total_installments

    // Show active (unfinished) installments in every month until completed,
    // and keep completed installments visible only in the month they were paid.
    if (isCompleted && !isPaidInMonth) continue

    const detail = computeInstallmentDetail(
      {
        ...inst,
        paid_installments: paidInstallments,
      },
      instPayments,
    )
    const paidAmount = hasMonthSpend
      ? fromSatang(monthSpendSatang)
      : isPaidInMonth
        ? inst.monthly_amount
        : 0
    const scheduledAmount = isPaidInMonth
      ? paidAmount
      : detail.nextPaymentAmount > 0
        ? detail.nextPaymentAmount
        : inst.monthly_amount

    items.push({
      kind: 'installment',
      id: inst.id,
      name: inst.name,
      categoryId: inst.category_id,
      dueDay: inst.due_day,
      scheduledAmount,
      paidAmount,
      isPaid: isPaidInMonth,
      note: detail.cleanNote,
      installment: inst,
      paidInstallments,
      totalInstallments: inst.total_installments,
      remainingInstallments: detail.remainingInstallments,
      remainingAmount: detail.remainingAmount,
    })
  }

  const sortByDue = (a: MonthlyObligationItem, b: MonthlyObligationItem) =>
    a.dueDay - b.dueDay || a.name.localeCompare(b.name, 'th')

  const unpaidItems = items.filter((item) => !item.isPaid).sort(sortByDue)
  const paidItems = items.filter((item) => item.isPaid).sort(sortByDue)

  let totalScheduledSatang = 0
  let totalPaidSatang = 0
  let totalRemainingSatang = 0

  for (const item of items) {
    totalScheduledSatang += toSatang(item.scheduledAmount)
    if (item.isPaid) {
      totalPaidSatang += toSatang(item.paidAmount)
    } else {
      totalRemainingSatang += toSatang(item.scheduledAmount)
    }
  }

  const totalCount = items.length
  const paidCount = paidItems.length
  const unpaidCount = unpaidItems.length
  const progressPercent =
    totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 0

  return {
    month,
    items: [...unpaidItems, ...paidItems],
    unpaidItems,
    paidItems,
    totalScheduled: fromSatang(totalScheduledSatang),
    totalPaid: fromSatang(totalPaidSatang),
    totalRemaining: fromSatang(totalRemainingSatang),
    totalCount,
    paidCount,
    unpaidCount,
    progressPercent,
  }
}

export function computeMonthlySpendBreakdown(
  month: string,
  allocationSpends: readonly AllocationSpendRecord[],
): {
  manual: number
  fixedExpense: number
  installment: number
  total: number
} {
  let manualSatang = 0
  let fixedSatang = 0
  let installmentSatang = 0

  for (const spend of allocationSpends) {
    if (spend.deleted || !spend.date.startsWith(month)) continue
    const satang = toSatang(spend.amount)
    if (spend.source_type === 'fixed_expense') {
      fixedSatang += satang
    } else if (spend.source_type === 'installment') {
      installmentSatang += satang
    } else {
      manualSatang += satang
    }
  }

  return {
    manual: fromSatang(manualSatang),
    fixedExpense: fromSatang(fixedSatang),
    installment: fromSatang(installmentSatang),
    total: fromSatang(manualSatang + fixedSatang + installmentSatang),
  }
}
