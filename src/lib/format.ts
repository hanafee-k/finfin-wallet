import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const bahtFormatter = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

/** Format numeric amount in Thai Baht with ฿ prefix. */
export function formatBaht(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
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

/** Format YYYY-MM-DD date string to Thai short date with พ.ศ. (e.g. "7 ธ.ค. 2569"). */
export function formatThaiDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return isoDate
  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const day = Number(match[3])
  const monthLabel = THAI_MONTHS_SHORT[monthIndex]
  if (!monthLabel || day < 1 || day > 31) return isoDate
  return `${day} ${monthLabel} ${toBuddhistYear(year)}`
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
