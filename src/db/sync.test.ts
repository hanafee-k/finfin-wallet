import { describe, expect, it } from 'vitest'
import {
  formatSyncError,
  isMissingRelationError,
  normalizeRemoteGrabShift,
  normalizeRemoteTransaction,
  resolveMergeWinners,
} from './sync'

describe('sync helpers', () => {
  it('picks newer remote record or inserts missing remote record', () => {
    const local = [
      { id: '1', updated_at: '2026-12-07T10:00:00.000Z', name: 'local-older' },
      { id: '2', updated_at: '2026-12-07T12:00:00.000Z', name: 'local-newer' },
    ]
    const remote = [
      { id: '1', updated_at: '2026-12-07T11:00:00.000Z', name: 'remote-newer' },
      { id: '2', updated_at: '2026-12-07T09:00:00.000Z', name: 'remote-older' },
      { id: '3', updated_at: '2026-12-07T08:00:00.000Z', name: 'remote-new' },
    ]

    const winners = resolveMergeWinners(local, remote)
    expect(winners.map((w) => w.id)).toEqual(['1', '3'])
    expect(winners[0].name).toBe('remote-newer')
  })

  it('normalizes Postgres numeric strings cleanly to numbers', () => {
    const tx = normalizeRemoteTransaction({
      id: 't1',
      user_id: 'u1',
      category_id: 'c1',
      type: 'expense',
      amount: '150.50',
      date: '2026-12-07',
      note: 'อาหาร',
      updated_at: '2026-12-07T10:00:00.000Z',
      deleted: false,
    })
    expect(tx.amount).toBe(150.5)

    const shift = normalizeRemoteGrabShift({
      id: 'g1',
      user_id: 'u1',
      date: '2026-12-07',
      fare: '800.00',
      tip: '45.50',
      bonus: '100',
      trips: '12',
      hours: '5.5',
      fuel_cost: '120.25',
      other_cost: '0',
      note: '',
      updated_at: '2026-12-07T10:00:00.000Z',
      deleted: false,
    })
    expect(shift.fare).toBe(800)
    expect(shift.tip).toBe(45.5)
    expect(shift.trips).toBe(12)
    expect(shift.fuel_cost).toBe(120.25)
  })

  it('formats detailed sync errors', () => {
    expect(formatSyncError({
      message: 'permission denied',
      code: '42501',
      details: 'policy violation',
    }, 'ดึงข้อมูลตาราง transactions')).toBe(
      'ดึงข้อมูลตาราง transactions: permission denied (42501) — policy violation',
    )
  })

  it('detects missing Supabase relations', () => {
    expect(isMissingRelationError({ code: 'PGRST205' })).toBe(true)
    expect(isMissingRelationError({ code: '42P01' })).toBe(true)
    expect(
      isMissingRelationError({
        message: "Could not find the table 'public.fixed_expenses' in the schema cache",
      }),
    ).toBe(true)
    expect(isMissingRelationError({ code: '42501' })).toBe(false)
  })
})
