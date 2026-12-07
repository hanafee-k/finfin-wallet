import type {
  CategoryRecord,
  GrabShiftRecord,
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

export function computeGrabShift(shift: Pick<
  GrabShiftRecord,
  'fare' | 'tip' | 'bonus' | 'fuel_cost' | 'other_cost'
>): GrabShiftComputed {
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
      color: '#059669',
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
