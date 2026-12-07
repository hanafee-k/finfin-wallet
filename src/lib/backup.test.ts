import { describe, expect, it } from 'vitest'
import type {
  CategoryRecord,
  GrabShiftRecord,
  TransactionRecord,
} from '../db'
import {
  buildGrabShiftsCsv,
  buildJsonBackup,
  buildTransactionsCsv,
  parseJsonBackup,
  parseTransactionsCsv,
} from './backup'

const meta = {
  user_id: 'local',
  updated_at: '2026-12-07T00:00:00.000Z',
  deleted: false,
}

describe('backup helpers', () => {
  const categories: CategoryRecord[] = [
    {
      ...meta,
      id: 'c1',
      name: 'อาหาร',
      type: 'expense',
      color: '#f97316',
      is_archived: false,
    },
  ]

  const transactions: TransactionRecord[] = [
    {
      ...meta,
      id: 't1',
      category_id: 'c1',
      type: 'expense',
      amount: 120.5,
      date: '2026-12-07',
      note: 'ก๋วยเตี๋ยว, น้ำ',
    },
  ]

  const grabShifts: GrabShiftRecord[] = [
    {
      ...meta,
      id: 'g1',
      date: '2026-12-07',
      fare: 650,
      tip: 30,
      bonus: 50,
      trips: 10,
      hours: 4.5,
      fuel_cost: 100,
      other_cost: 0,
      note: 'รอบเย็น',
    },
  ]

  it('round-trips JSON backup cleanly', () => {
    const json = buildJsonBackup(categories, transactions, grabShifts)
    const parsed = parseJsonBackup(json)
    expect(parsed.version).toBe(1)
    expect(parsed.categories).toHaveLength(1)
    expect(parsed.transactions[0].amount).toBe(120.5)
    expect(parsed.grab_shifts[0].fare).toBe(650)
  })

  it('exports and parses transactions CSV with commas in note', () => {
    const csv = buildTransactionsCsv(transactions, categories)
    const rows = parseTransactionsCsv(csv)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({
      date: '2026-12-07',
      type: 'expense',
      categoryName: 'อาหาร',
      amount: 120.5,
      note: 'ก๋วยเตี๋ยว, น้ำ',
    })
  })

  it('exports Grab shifts CSV with UTF-8 BOM', () => {
    const csv = buildGrabShiftsCsv(grabShifts)
    expect(csv.startsWith('\uFEFFdate,fare,tip,bonus')).toBe(true)
    expect(csv).toContain('2026-12-07,650,30,50,10,4.5,100,0,รอบเย็น,g1')
  })
})
