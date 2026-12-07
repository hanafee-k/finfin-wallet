import { describe, expect, it } from 'vitest'
import type {
  CategoryRecord,
  GrabShiftRecord,
  TransactionRecord,
} from '../db'
import {
  computeGrabShift,
  computeGrabSummary,
  computeMonthlySummary,
  GRAB_EXPENSE_CATEGORY_ID,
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
    // Shift 1 net: 1000 - 200 = 800
    // Shift 2 net: 440 - 40 = 400
    // Shift 3 net: 1200 - 200 = 1000
    // Total net = 2200, activeDays = 2, hours = 15, trips = 30, tip = 180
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

    // Dec: income = 5000 + 1000 = 6000; expense = 600 + 200 + 200 = 1000; balance = 5000
    // Nov: income = 1000; expense = 500 + 100 = 600; balance = 400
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
