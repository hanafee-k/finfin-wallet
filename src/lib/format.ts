import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const bahtFormatter = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

/** Round money to 2 decimal places using integer satang arithmetic. */
export function roundMoney(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

/** Format numeric amount in Thai Baht with ฿ prefix. */
export function formatBaht(amount: number): string {
  const safe = roundMoney(amount)
  const sign = safe < 0 ? '-' : ''
  return `${sign}฿${bahtFormatter.format(Math.abs(safe))}`
}

/** Convert Gregorian year to Thai Buddhist Era (พ.ศ.). */
export function toBuddhistYear(gregorianYear: number): number {
  return gregorianYear + 543
}

const THAI_MONTHS_SHORT = [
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

const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const

/** Validate YYYY-MM-DD calendar date. */
export function isValidISODate(isoDate: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

/** Format YYYY-MM-DD date string to Thai short date with พ.ศ. (e.g. "7 ธ.ค. 2569"). */
export function formatThaiDate(isoDate: string): string {
  if (!isValidISODate(isoDate)) return isoDate
  const [y, m, d] = isoDate.split('-').map(Number)
  const monthLabel = THAI_MONTHS_SHORT[m - 1]
  return `${d} ${monthLabel} ${toBuddhistYear(y)}`
}

/** Format YYYY-MM month string to Thai full month + พ.ศ. (e.g. "ธันวาคม 2569"). */
export function formatThaiMonth(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim())
  if (!match) return yearMonth
  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const label = THAI_MONTHS_FULL[monthIndex]
  if (!label) return yearMonth
  return `${label} ${toBuddhistYear(year)}`
}

/** Return today's YYYY-MM-DD string in Asia/Bangkok timezone. */
export function getTodayBangkokISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** Return current YYYY-MM string in Asia/Bangkok timezone. */
export function getCurrentMonthBangkok(now: Date = new Date()): string {
  return getTodayBangkokISO(now).slice(0, 7)
}

/** Shift a YYYY-MM string by delta months (e.g. -1 for previous month). */
export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim())
  if (!match) return yearMonth
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const dt = new Date(Date.UTC(year, month + deltaMonths, 1))
  const nextYear = dt.getUTCFullYear()
  const nextMonth = String(dt.getUTCMonth() + 1).padStart(2, '0')
  return `${nextYear}-${nextMonth}`
}
