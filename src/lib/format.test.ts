import { describe, expect, it } from 'vitest'
import {
  formatBaht,
  formatThaiDate,
  getTodayBangkokISO,
  toBuddhistYear,
} from './format'

describe('format helpers', () => {
  it('formats Thai Baht correctly', () => {
    expect(formatBaht(0)).toBe('฿0')
    expect(formatBaht(1250)).toBe('฿1,250')
    expect(formatBaht(1250.5)).toBe('฿1,250.5')
    expect(formatBaht(-300)).toBe('-฿300')
  })

  it('converts Gregorian year to Buddhist Era', () => {
    expect(toBuddhistYear(2026)).toBe(2569)
  })

  it('formats ISO date to Thai short date with พ.ศ.', () => {
    expect(formatThaiDate('2026-12-07')).toBe('7 ธ.ค. 2569')
    expect(formatThaiDate('2026-01-15')).toBe('15 ม.ค. 2569')
  })

  it('formats Bangkok date in YYYY-MM-DD', () => {
    const sample = new Date('2026-12-07T18:00:00.000Z') // 2026-12-08 01:00+07:00
    expect(getTodayBangkokISO(sample)).toBe('2026-12-08')
  })
})
