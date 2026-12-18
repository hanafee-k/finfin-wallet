import { describe, expect, it } from 'vitest'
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
import {
  buildRecurringTransactionDate,
  buildUnifiedHistory,
  computeAccountBalances,
  computeBudgetStatuses,
  computeGoalProgress,
  computeGrabDailyProgress,
  computeGrabShift,
  computeGrabSummary,
  computeGrabWeekdayStats,
  computeIncomeOverview,
  computeInstallmentDetail,
  computeInstallmentPlan,
  computeInstallmentStats,
  computeMonthlyObligations,
  computeMonthlySpendBreakdown,
  computeMonthlySummary,
  computeRecurringInstanceUuid,
  computeYearlySummary,
  countGrabGoalDays,
  findDueRecurringItems,
  formatInstallmentNoteWithTotal,
  getDaysInMonth,
  GRAB_EXPENSE_CATEGORY_ID,
  parseInstallmentNoteMeta,
} from './calculations'

const baseMeta = {
  user_id: 'local',
  updated_at: '2026-12-07T00:00:00.000Z',
  deleted: false,
}

describe('computeGrabShift', () => {
  it('computes gross, cost, and net without floating point drift', () => {
    const result = computeGrabShift({
      fare: 850.1,
      tip: 40.2,
      bonus: 100.0,
      fuel_cost: 150.15,
      other_cost: 20.05,
    })

    expect(result.grossIncome).toBe(990.3)
    expect(result.totalCost).toBe(170.2)
    expect(result.netIncome).toBe(820.1)
  })
})

describe('computeGrabSummary', () => {
  it('returns zeroes for empty or deleted shifts', () => {
    const deletedShift: GrabShiftRecord = {
      ...baseMeta,
      id: 'g0',
      date: '2026-12-01',
      fare: 500,
      tip: 50,
      bonus: 0,
      trips: 10,
      hours: 5,
      fuel_cost: 100,
      other_cost: 0,
      note: '',
      deleted: true,
    }
    const summary = computeGrabSummary([deletedShift])
    expect(summary.shiftCount).toBe(0)
    expect(summary.totalNet).toBe(0)
    expect(summary.netPerHour).toBe(0)
  })

  it('computes net per day, hour, trip and average tip accurately', () => {
    const shifts: GrabShiftRecord[] = [
      {
        ...baseMeta,
        id: 'g1',
        date: '2026-12-01',
        fare: 800,
        tip: 60,
        bonus: 140,
        trips: 10,
        hours: 5,
        fuel_cost: 150,
        other_cost: 50,
        note: 'เช้า',
      },
      {
        ...baseMeta,
        id: 'g2',
        date: '2026-12-01',
        fare: 400,
        tip: 40,
        bonus: 0,
        trips: 5,
        hours: 3,
        fuel_cost: 40,
        other_cost: 0,
        note: 'เย็น',
      },
      {
        ...baseMeta,
        id: 'g3',
        date: '2026-12-02',
        fare: 1000,
        tip: 80,
        bonus: 120,
        trips: 15,
        hours: 7,
        fuel_cost: 180,
        other_cost: 20,
        note: '',
      },
    ]

    const summary = computeGrabSummary(shifts)
    expect(summary.shiftCount).toBe(3)
    expect(summary.activeDays).toBe(2)
    expect(summary.totalGross).toBe(2640)
    expect(summary.totalCost).toBe(440)
    expect(summary.totalNet).toBe(2200)
    expect(summary.netPerDay).toBe(1100)
    expect(summary.netPerHour).toBe(146.67)
    expect(summary.netPerTrip).toBe(73.33)
    expect(summary.avgTipPerShift).toBe(60)
    expect(summary.avgTipPerTrip).toBe(6)
  })
})

describe('computeMonthlySummary', () => {
  const categories: CategoryRecord[] = [
    {
      ...baseMeta,
      id: 'c-food',
      name: 'อาหาร',
      type: 'expense',
      color: '#f97316',
      is_archived: false,
    },
    {
      ...baseMeta,
      id: 'c-home',
      name: 'ที่พัก',
      type: 'expense',
      color: '#3b82f6',
      is_archived: false,
    },
    {
      ...baseMeta,
      id: 'c-salary',
      name: 'เงินเดือน',
      type: 'income',
      color: '#10b981',
      is_archived: false,
    },
  ]

  it('includes Grab income and Grab costs in monthly summary and compares previous month', () => {
    const transactions: TransactionRecord[] = [
      {
        ...baseMeta,
        id: 't1',
        category_id: 'c-salary',
        type: 'income',
        amount: 5000,
        date: '2026-12-05',
        note: '',
      },
      {
        ...baseMeta,
        id: 't2',
        category_id: 'c-food',
        type: 'expense',
        amount: 600,
        date: '2026-12-06',
        note: 'ข้าว',
      },
      {
        ...baseMeta,
        id: 't3',
        category_id: 'c-home',
        type: 'expense',
        amount: 200,
        date: '2026-12-07',
        note: 'ค่าน้ำ',
      },
      {
        ...baseMeta,
        id: 't4-prev',
        category_id: 'c-food',
        type: 'expense',
        amount: 500,
        date: '2026-11-15',
        note: 'เดือนก่อน',
      },
      {
        ...baseMeta,
        id: 't5-deleted',
        category_id: 'c-food',
        type: 'expense',
        amount: 9999,
        date: '2026-12-07',
        note: 'ถูกลบ',
        deleted: true,
      },
    ]

    const grabShifts: GrabShiftRecord[] = [
      {
        ...baseMeta,
        id: 'g1',
        date: '2026-12-06',
        fare: 900,
        tip: 50,
        bonus: 50,
        trips: 12,
        hours: 6,
        fuel_cost: 150,
        other_cost: 50,
        note: '',
      },
      {
        ...baseMeta,
        id: 'g-prev',
        date: '2026-11-20',
        fare: 1000,
        tip: 0,
        bonus: 0,
        trips: 10,
        hours: 5,
        fuel_cost: 100,
        other_cost: 0,
        note: '',
      },
    ]

    const summary = computeMonthlySummary(
      '2026-12',
      transactions,
      grabShifts,
      categories,
    )

    expect(summary.totalIncome).toBe(6000)
    expect(summary.totalExpense).toBe(1000)
    expect(summary.balance).toBe(5000)
    expect(summary.previousMonth).toBe('2026-11')
    expect(summary.incomeDiff).toBe(5000)
    expect(summary.expenseDiff).toBe(400)
    expect(summary.balanceDiff).toBe(4600)

    expect(summary.expenseBreakdown).toHaveLength(3)
    expect(summary.expenseBreakdown[0]).toMatchObject({
      categoryId: 'c-food',
      name: 'อาหาร',
      amount: 600,
      percentage: 60,
      isGrabCost: false,
    })

    const grabItem = summary.expenseBreakdown.find(
      (b) => b.categoryId === GRAB_EXPENSE_CATEGORY_ID,
    )
    expect(grabItem).toMatchObject({
      amount: 200,
      percentage: 20,
      isGrabCost: true,
      grabShiftIds: ['g1'],
    })
  })
})

describe('Phase 2: budgets, Grab goal & weekday stats, recurring', () => {
  const categories: CategoryRecord[] = [
    {
      ...baseMeta,
      id: 'c-food',
      name: 'อาหาร',
      type: 'expense',
      color: '#f97316',
      is_archived: false,
    },
    {
      ...baseMeta,
      id: 'c-travel',
      name: 'เดินทาง',
      type: 'expense',
      color: '#3b82f6',
      is_archived: false,
    },
    {
      ...baseMeta,
      id: 'c-bill',
      name: 'ค่าบิล',
      type: 'expense',
      color: '#8b5cf6',
      is_archived: false,
    },
  ]

  it('computes budget statuses with ok, warning (>=80%), and over (>100%)', () => {
    const budgets: BudgetRecord[] = [
      { ...baseMeta, id: 'b1', category_id: 'c-food', month: '2026-12', limit_amount: 1000 },
      { ...baseMeta, id: 'b2', category_id: 'c-travel', month: '2026-12', limit_amount: 500 },
      { ...baseMeta, id: 'b3', category_id: 'c-bill', month: '2026-12', limit_amount: 1000 },
    ]
    const txs: TransactionRecord[] = [
      { ...baseMeta, id: 't1', category_id: 'c-food', type: 'expense', amount: 800, date: '2026-12-05', note: '' },
      { ...baseMeta, id: 't2', category_id: 'c-travel', type: 'expense', amount: 550, date: '2026-12-06', note: '' },
      { ...baseMeta, id: 't3', category_id: 'c-bill', type: 'expense', amount: 300, date: '2026-12-06', note: '' },
    ]

    const statuses = computeBudgetStatuses('2026-12', budgets, txs, categories)
    expect(statuses).toHaveLength(3)
    expect(statuses[0]).toMatchObject({
      categoryId: 'c-travel',
      percentUsed: 110,
      remainingAmount: -50,
      status: 'over',
    })
    expect(statuses[1]).toMatchObject({
      categoryId: 'c-food',
      percentUsed: 80,
      remainingAmount: 200,
      status: 'warning',
    })
    expect(statuses[2]).toMatchObject({
      categoryId: 'c-bill',
      percentUsed: 30,
      remainingAmount: 700,
      status: 'ok',
    })
  })

  it('computes Grab daily goal progress and weekday best earner', () => {
    // 2026-12-05 is Saturday, 2026-12-07 is Monday
    const shifts: GrabShiftRecord[] = [
      { ...baseMeta, id: 'g1', date: '2026-12-05', fare: 1200, tip: 100, bonus: 200, trips: 15, hours: 6, fuel_cost: 200, other_cost: 0, note: '' },
      { ...baseMeta, id: 'g2', date: '2026-12-07', fare: 500, tip: 50, bonus: 0, trips: 8, hours: 4, fuel_cost: 100, other_cost: 0, note: '' },
      { ...baseMeta, id: 'g3', date: '2026-12-07', fare: 600, tip: 50, bonus: 100, trips: 9, hours: 4, fuel_cost: 100, other_cost: 0, note: '' },
    ]

    // Dec 5 net = 1300, Dec 7 net = 450 + 650 = 1100
    const progress = computeGrabDailyProgress(shifts, '2026-12-07', 1000)
    expect(progress.netToday).toBe(1100)
    expect(progress.achieved).toBe(true)
    expect(progress.remaining).toBe(0)

    const goalDays = countGrabGoalDays(shifts, '2026-12', 1200)
    expect(goalDays).toEqual({ hitDays: 1, totalDays: 2 })

    const analysis = computeGrabWeekdayStats(shifts)
    expect(analysis.bestDay?.weekday).toBe(6) // Saturday = 1300 > Monday = 1100
    expect(analysis.bestDay?.avgNetPerDay).toBe(1300)
  })

  it('clamps recurring date in short months and generates deterministic non-duplicating due items', () => {
    expect(buildRecurringTransactionDate('2026-02', 31)).toBe('2026-02-28')
    expect(buildRecurringTransactionDate('2026-04', 31)).toBe('2026-04-30')

    const idA = computeRecurringInstanceUuid('rec-1', '2026-12')
    const idB = computeRecurringInstanceUuid('rec-1', '2026-12')
    expect(idA).toBe(idB)
    expect(idA).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )

    const recurring: RecurringRecord[] = [
      { ...baseMeta, id: 'rec-1', category_id: 'c-bill', amount: 599, day_of_month: 5, note: 'ค่าเน็ต', active: true },
      { ...baseMeta, id: 'rec-2', category_id: 'c-bill', amount: 3000, day_of_month: 25, note: 'ค่างวด', active: true },
      { ...baseMeta, id: 'rec-3', category_id: 'c-bill', amount: 100, day_of_month: 1, note: 'ปิดไว้', active: false },
    ]

    // On 2026-12-08: rec-1 (day 5) is due, rec-2 (day 25) not yet due, rec-3 inactive
    const dueFirst = findDueRecurringItems(recurring, [], '2026-12-08')
    expect(dueFirst).toHaveLength(1)
    expect(dueFirst[0].recurring.id).toBe('rec-1')
    expect(dueFirst[0].dueDate).toBe('2026-12-05')

    // Once posted (even if soft-deleted later), it won't reappear as due
    const dueAfterPost = findDueRecurringItems(
      recurring,
      [{ id: dueFirst[0].instanceId }],
      '2026-12-08',
    )
    expect(dueAfterPost).toHaveLength(0)
  })
})

describe('Phase 3: accounts, goals, and yearly summary', () => {
  it('computes current account balances accurately', () => {
    const accounts: AccountRecord[] = [
      { ...baseMeta, id: 'a1', name: 'เงินสด', type: 'cash', initial_balance: 1000 },
      { ...baseMeta, id: 'a2', name: 'ธนาคาร', type: 'bank', initial_balance: 5000 },
    ]
    const txs: TransactionRecord[] = [
      { ...baseMeta, id: 't1', category_id: 'c1', account_id: 'a1', type: 'expense', amount: 250.5, date: '2026-12-01', note: '' },
      { ...baseMeta, id: 't2', category_id: 'c2', account_id: 'a2', type: 'income', amount: 1500, date: '2026-12-02', note: '' },
    ]
    const balances = computeAccountBalances(accounts, txs)
    expect(balances[0].currentBalance).toBe(749.5)
    expect(balances[1].currentBalance).toBe(6500)
  })

  it('computes saving goal progress and completion', () => {
    const goal: GoalRecord = {
      ...baseMeta,
      id: 'goal1',
      name: 'กองทุนซ่อมรถ',
      target_amount: 5000,
      saved_amount: 3500,
      deadline: '2026-12-31',
    }
    expect(computeGoalProgress(goal)).toEqual({
      percent: 70,
      remaining: 1500,
      isCompleted: false,
    })
  })

  it('aggregates yearly summary across 12 months including Grab', () => {
    const txs: TransactionRecord[] = [
      { ...baseMeta, id: 't1', category_id: 'c1', type: 'income', amount: 10000, date: '2026-01-15', note: '' },
      { ...baseMeta, id: 't2', category_id: 'c2', type: 'expense', amount: 2500, date: '2026-12-01', note: '' },
    ]
    const shifts: GrabShiftRecord[] = [
      { ...baseMeta, id: 'g1', date: '2026-12-05', fare: 800, tip: 50, bonus: 150, trips: 10, hours: 5, fuel_cost: 200, other_cost: 0, note: '' },
    ]
    const yearly = computeYearlySummary(2026, txs, shifts)
    expect(yearly.months).toHaveLength(12)
    expect(yearly.totalIncome).toBe(11000)
    expect(yearly.totalExpense).toBe(2700)
    expect(yearly.totalBalance).toBe(8300)
    expect(yearly.grabNetIncome).toBe(800)
    expect(yearly.grabTrips).toBe(10)
  })
})

describe('Allocation spends, installments, and unified history', () => {
  const categories: CategoryRecord[] = [
    {
      ...baseMeta,
      id: 'c-bill',
      name: 'ค่าบิล & ที่พัก',
      type: 'expense',
      color: '#C15F37',
      is_archived: false,
    },
    {
      ...baseMeta,
      id: 'c-sal',
      name: 'เงินเดือน',
      type: 'income',
      color: '#10b981',
      is_archived: false,
    },
  ]

  it('deducts allocationSpends from category budget remaining and restores when deleted', () => {
    const budgets: BudgetRecord[] = [
      { ...baseMeta, id: 'b1', category_id: 'c-bill', month: '2026-12', limit_amount: 1000 },
    ]
    const spends: AllocationSpendRecord[] = [
      { ...baseMeta, id: 's1', category_id: 'c-bill', amount: 320, date: '2026-12-08', note: 'ค่าไฟ', source_type: 'fixed_expense', source_id: 'f1' },
      { ...baseMeta, id: 's2', category_id: 'c-bill', amount: 500, date: '2026-12-08', note: 'ค่าน้ำ', source_type: 'manual', source_id: null },
    ]
    const activeStatus = computeBudgetStatuses('2026-12', budgets, [], categories, spends)
    expect(activeStatus[0].spentAmount).toBe(820)
    expect(activeStatus[0].remainingAmount).toBe(180)
    expect(activeStatus[0].status).toBe('warning')

    // Soft-delete s2 (refund)
    const refundedSpends = [spends[0], { ...spends[1], deleted: true }]
    const refundedStatus = computeBudgetStatuses('2026-12', budgets, [], categories, refundedSpends)
    expect(refundedStatus[0].spentAmount).toBe(320)
    expect(refundedStatus[0].remainingAmount).toBe(680)
    expect(refundedStatus[0].status).toBe('ok')
  })

  it('computes installment remaining terms, remaining balance, and completed status', () => {
    const activeItem: InstallmentRecord = {
      ...baseMeta,
      id: 'i1',
      name: 'iPhone ผ่อน 0%',
      monthly_amount: 1500,
      total_installments: 10,
      paid_installments: 4,
      due_day: 5,
      category_id: 'c-bill',
      note: '',
      last_paid_month: '2026-12',
    }
    expect(computeInstallmentStats(activeItem)).toEqual({
      remainingInstallments: 6,
      remainingAmount: 9000,
      isCompleted: false,
      progressPercent: 40,
    })

    const doneItem: InstallmentRecord = {
      ...activeItem,
      paid_installments: 10,
    }
    expect(computeInstallmentStats(doneItem)).toEqual({
      remainingInstallments: 0,
      remainingAmount: 0,
      isCompleted: true,
      progressPercent: 100,
    })
  })

  it('tracks the remaining balance for a six-month installment plan', () => {
    const item: InstallmentRecord = {
      ...baseMeta,
      id: 'credit-tiktok',
      name: 'Credit TikTok',
      monthly_amount: 476,
      total_installments: 6,
      paid_installments: 2,
      due_day: 5,
      category_id: 'c-bill',
      note: '',
      last_paid_month: '2026-12',
    }

    expect(computeInstallmentStats(item)).toEqual({
      remainingInstallments: 4,
      remainingAmount: 1904,
      isCompleted: false,
      progressPercent: 33.3,
    })
  })

  it('builds searchable month-grouped unified history across income, expense, and allocation spends', () => {
    const txs: TransactionRecord[] = [
      { ...baseMeta, id: 't1', category_id: 'c-sal', type: 'income', amount: 15000, date: '2026-12-01', note: 'เงินเดือน ธ.ค.' },
      { ...baseMeta, id: 't2', category_id: 'c-bill', type: 'expense', amount: 200, date: '2026-11-20', note: 'ค่าเดินทาง' },
    ]
    const spends: AllocationSpendRecord[] = [
      { ...baseMeta, id: 's1', category_id: 'c-bill', amount: 320, date: '2026-12-08', note: 'ค่าไฟ', source_type: 'fixed_expense', source_id: 'f1' },
    ]
    const groups = buildUnifiedHistory({
      transactions: txs,
      allocationSpends: spends,
      grabShifts: [],
      categories,
      filterType: 'all',
    })
    expect(groups).toHaveLength(2)
    expect(groups[0].month).toBe('2026-12')
    expect(groups[0].totalIncome).toBe(15000)
    expect(groups[0].totalExpense).toBe(320)
    expect(groups[1].month).toBe('2026-11')

    const searched = buildUnifiedHistory({
      transactions: txs,
      allocationSpends: spends,
      grabShifts: [],
      categories,
      searchQuery: 'ค่าไฟ',
    })
    expect(searched).toHaveLength(1)
    expect(searched[0].items[0].amount).toBe(320)
  })
})

describe('computeIncomeOverview', () => {
  it('computes calendar days in month including leap years', () => {
    expect(getDaysInMonth('2026-11')).toBe(30)
    expect(getDaysInMonth('2026-12')).toBe(31)
    expect(getDaysInMonth('2026-02')).toBe(28)
    expect(getDaysInMonth('2024-02')).toBe(29)
  })

  it('aggregates all-time recorded income days, total income, daily avg, and monthly cards newest-first', () => {
    const txs: TransactionRecord[] = [
      { ...baseMeta, id: 't1', category_id: 'c-sal', type: 'income', amount: 500, date: '2026-11-10', note: '' },
      // Same date as grab shift g1 -> should count as 1 unique day in Dec
      { ...baseMeta, id: 't2', category_id: 'c-sal', type: 'income', amount: 100, date: '2026-12-04', note: '' },
      // Expense must not count as income day
      { ...baseMeta, id: 't3', category_id: 'c-bill', type: 'expense', amount: 150, date: '2026-11-12', note: '' },
      // Deleted income must be ignored
      { ...baseMeta, id: 't4', category_id: 'c-sal', type: 'income', amount: 999, date: '2026-10-01', note: '', deleted: true },
    ]
    const shifts: GrabShiftRecord[] = [
      { ...baseMeta, id: 'g1', date: '2026-12-04', fare: 428, tip: 10, bonus: 0, trips: 0, hours: 0, fuel_cost: 0, other_cost: 0, note: '' },
      { ...baseMeta, id: 'g2', date: '2026-11-28', fare: 461, tip: 20, bonus: 0, trips: 0, hours: 0, fuel_cost: 0, other_cost: 0, note: '' },
    ]

    const overview = computeIncomeOverview(txs, shifts)
    // Unique days: 2026-12-04, 2026-11-10, 2026-11-28 = 3 days
    // Total income: (100 + 438) + 500 + 481 = 1519
    // Avg/day = Math.round(151900 / 3) satang = 506.33 baht
    expect(overview.totalRecordedDays).toBe(3)
    expect(overview.totalIncome).toBe(1519)
    expect(overview.avgPerDay).toBe(506.33)
    expect(overview.monthCount).toBe(2)

    expect(overview.months[0]).toMatchObject({
      month: '2026-12',
      recordedDays: 1,
      daysInMonth: 31,
      totalIncome: 538,
      avgPerDay: 538,
    })
    expect(overview.months[1]).toMatchObject({
      month: '2026-11',
      recordedDays: 2,
      daysInMonth: 30,
      totalIncome: 981,
      avgPerDay: 490.5,
    })
  })
})

describe('computeMonthlyObligations', () => {
  it('combines fixed expenses and active installments, splits paid/unpaid, and carries unfinished installments to next month', () => {
    const fixed: FixedExpenseRecord[] = [
      {
        ...baseMeta,
        id: 'f1',
        name: 'ค่าหอ',
        preset_type: 'ค่าหอ',
        amount: 2000,
        due_day: 5,
        category_id: 'c-bill',
        note: '',
        last_paid_month: '2026-12',
        last_paid_amount: 1950,
      },
      {
        ...baseMeta,
        id: 'f2',
        name: 'ค่าเน็ต',
        preset_type: 'ค่าเน็ต',
        amount: 500,
        due_day: 20,
        category_id: 'c-bill',
        note: '',
        last_paid_month: null,
        last_paid_amount: null,
      },
    ]

    const installments: InstallmentRecord[] = [
      {
        ...baseMeta,
        id: 'i1',
        name: 'ผ่อนมือถือ',
        monthly_amount: 1000,
        total_installments: 6,
        paid_installments: 2,
        due_day: 10,
        category_id: 'c-bill',
        note: '',
        last_paid_month: '2026-12',
      },
      {
        ...baseMeta,
        id: 'i2',
        name: 'ผ่อนเสร็จแล้วเดือนนี้',
        monthly_amount: 300,
        total_installments: 3,
        paid_installments: 3,
        due_day: 15,
        category_id: 'c-bill',
        note: '',
        last_paid_month: '2026-12',
      },
      {
        ...baseMeta,
        id: 'i3',
        name: 'ผ่อนครบเดือนก่อน',
        monthly_amount: 400,
        total_installments: 2,
        paid_installments: 2,
        due_day: 12,
        category_id: 'c-bill',
        note: '',
        last_paid_month: '2026-11',
      },
    ]

    const spends: AllocationSpendRecord[] = [
      {
        ...baseMeta,
        id: 's-f1',
        category_id: 'c-bill',
        amount: 1950,
        date: '2026-12-05',
        note: 'ค่าหอ',
        source_type: 'fixed_expense',
        source_id: 'f1',
      },
      {
        ...baseMeta,
        id: 's-i1',
        category_id: 'c-bill',
        amount: 1000,
        date: '2026-12-10',
        note: 'ผ่อนมือถือ (งวด 2/6)',
        source_type: 'installment',
        source_id: 'i1',
      },
      {
        ...baseMeta,
        id: 's-i2',
        category_id: 'c-bill',
        amount: 300,
        date: '2026-12-15',
        note: 'ผ่อนเสร็จแล้วเดือนนี้ (งวด 3/3)',
        source_type: 'installment',
        source_id: 'i2',
      },
    ]

    const dec = computeMonthlyObligations('2026-12', fixed, installments, spends)
    // Included: f1 (paid 1950), f2 (unpaid 500), i1 (paid 1000), i2 (paid 300). i3 excluded (completed in Nov).
    expect(dec.totalCount).toBe(4)
    expect(dec.paidCount).toBe(3)
    expect(dec.unpaidCount).toBe(1)
    expect(dec.totalScheduled).toBe(3800)
    expect(dec.totalPaid).toBe(3250)
    expect(dec.totalRemaining).toBe(500)
    expect(dec.progressPercent).toBe(75)
    expect(dec.unpaidItems.map((i) => i.id)).toEqual(['f2'])
    expect(dec.paidItems.map((i) => i.id)).toEqual(['f1', 'i1', 'i2'])

    const jan = computeMonthlyObligations('2027-01', fixed, installments, spends)
    // Included in Jan: f1 (unpaid 2000), i1 (unpaid 1000, unfinished), f2 (unpaid 500).
    // i2 and i3 are completed and not paid in Jan -> excluded!
    expect(jan.totalCount).toBe(3)
    expect(jan.paidCount).toBe(0)
    expect(jan.unpaidCount).toBe(3)
    expect(jan.totalScheduled).toBe(3500)
    expect(jan.totalPaid).toBe(0)
    expect(jan.totalRemaining).toBe(3500)
    expect(jan.unpaidItems.map((i) => i.id)).toEqual(['f1', 'i1', 'f2'])
  })

  it('breaks down allocation spends by source type without affecting income', () => {
    const spends: AllocationSpendRecord[] = [
      { ...baseMeta, id: 's1', category_id: 'c-bill', amount: 100, date: '2026-12-01', note: '', source_type: 'manual', source_id: null },
      { ...baseMeta, id: 's2', category_id: 'c-bill', amount: 500, date: '2026-12-05', note: '', source_type: 'fixed_expense', source_id: 'f1' },
      { ...baseMeta, id: 's3', category_id: 'c-bill', amount: 1000, date: '2026-12-10', note: '', source_type: 'installment', source_id: 'i1' },
      { ...baseMeta, id: 's4', category_id: 'c-bill', amount: 999, date: '2026-11-10', note: '', source_type: 'installment', source_id: 'i1' },
    ]

    expect(computeMonthlySpendBreakdown('2026-12', spends)).toEqual({
      manual: 100,
      fixedExpense: 500,
      installment: 1000,
      total: 1600,
    })
  })
})

describe('computeInstallmentPlan and computeInstallmentDetail', () => {
  it('computes auto-average plan matching 1,465 / 6 = 244.17 with adjusted final installment', () => {
    const plan = computeInstallmentPlan({
      mode: 'auto',
      totalAmount: 1465,
      totalInstallments: 6,
    })
    expect(plan).toEqual({
      mode: 'auto',
      totalAmount: 1465,
      totalInstallments: 6,
      monthlyAmount: 244.17,
      lastInstallmentAmount: 244.15,
      estimatedPayoffMonths: 6,
      isExactEven: false,
    })
  })

  it('computes custom monthly plan with remaining and final installment', () => {
    const plan = computeInstallmentPlan({
      mode: 'custom',
      totalAmount: 1465,
      totalInstallments: 6,
      customMonthlyAmount: 250,
    })
    expect(plan).toEqual({
      mode: 'custom',
      totalAmount: 1465,
      totalInstallments: 6,
      monthlyAmount: 250,
      lastInstallmentAmount: 215,
      estimatedPayoffMonths: 6,
      isExactEven: false,
    })
  })

  it('encodes and parses totalAmount metadata cleanly without breaking existing notes', () => {
    const encoded = formatInstallmentNoteWithTotal('ผ่อน 0%', 1465)
    expect(encoded).toBe('ผ่อน 0% [ยอดรวม:1465]')
    expect(parseInstallmentNoteMeta(encoded)).toEqual({
      cleanNote: 'ผ่อน 0%',
      totalAmount: 1465,
    })
    expect(parseInstallmentNoteMeta('หมายเหตุเดิม')).toEqual({
      cleanNote: 'หมายเหตุเดิม',
      totalAmount: null,
    })
  })

  it('tracks remaining debt from actual payments and defaults last installment to exact remaining balance', () => {
    const item: InstallmentRecord = {
      ...baseMeta,
      id: 'inst-1',
      name: 'Credit TikTok',
      monthly_amount: 244.17,
      total_installments: 6,
      paid_installments: 5,
      due_day: 15,
      category_id: 'c-bill',
      note: formatInstallmentNoteWithTotal('ผ่อน 0%', 1465),
      last_paid_month: '2026-11',
    }
    const payments: AllocationSpendRecord[] = Array.from({ length: 5 }, (_, idx) => ({
      ...baseMeta,
      id: `p-${idx + 1}`,
      category_id: 'c-bill',
      amount: 244.17,
      date: `2026-0${idx + 7}-15`,
      note: `Credit TikTok (งวด ${idx + 1}/6)`,
      source_type: 'installment',
      source_id: 'inst-1',
    }))

    const detail = computeInstallmentDetail(item, payments)
    expect(detail.cleanNote).toBe('ผ่อน 0%')
    expect(detail.totalAmount).toBe(1465)
    expect(detail.paidAmount).toBe(1220.85)
    expect(detail.remainingAmount).toBe(244.15)
    expect(detail.remainingInstallments).toBe(1)
    expect(detail.nextPaymentAmount).toBe(244.15)
    expect(detail.lastInstallmentAmount).toBe(244.15)
  })
})
