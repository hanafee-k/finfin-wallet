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
import { isValidISODate, roundMoney } from './format'

export interface WalletBackupPayload {
  version: 1
  exportedAt: string
  categories: CategoryRecord[]
  accounts?: AccountRecord[]
  transactions: TransactionRecord[]
  grab_shifts: GrabShiftRecord[]
  budgets?: BudgetRecord[]
  recurring?: RecurringRecord[]
  goals?: GoalRecord[]
  allocation_spends?: AllocationSpendRecord[]
  fixed_expenses?: FixedExpenseRecord[]
  installments?: InstallmentRecord[]
}

export function buildJsonBackup(
  categories: readonly CategoryRecord[],
  transactions: readonly TransactionRecord[],
  grabShifts: readonly GrabShiftRecord[],
  now: Date = new Date(),
  budgets: readonly BudgetRecord[] = [],
  recurring: readonly RecurringRecord[] = [],
  accounts: readonly AccountRecord[] = [],
  goals: readonly GoalRecord[] = [],
  allocationSpends: readonly AllocationSpendRecord[] = [],
  fixedExpenses: readonly FixedExpenseRecord[] = [],
  installments: readonly InstallmentRecord[] = [],
): string {
  const payload: WalletBackupPayload = {
    version: 1,
    exportedAt: now.toISOString(),
    categories: [...categories],
    accounts: [...accounts],
    transactions: [...transactions],
    grab_shifts: [...grabShifts],
    budgets: [...budgets],
    recurring: [...recurring],
    goals: [...goals],
    allocation_spends: [...allocationSpends],
    fixed_expenses: [...fixedExpenses],
    installments: [...installments],
  }
  return JSON.stringify(payload, null, 2)
}

export function parseJsonBackup(rawText: string): WalletBackupPayload {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('ไฟล์ JSON ไม่ถูกต้อง')
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray((parsed as WalletBackupPayload).categories) ||
    !Array.isArray((parsed as WalletBackupPayload).transactions) ||
    !Array.isArray((parsed as WalletBackupPayload).grab_shifts)
  ) {
    throw new Error('โครงสร้างไฟล์สำรองไม่ถูกต้อง')
  }

  const payload = parsed as WalletBackupPayload
  for (const tx of payload.transactions) {
    if (!tx.id || !tx.category_id || !isValidISODate(tx.date)) {
      throw new Error('ข้อมูลรายการบัญชีในไฟล์ไม่ครบหรือวันที่ผิดรูปแบบ')
    }
  }
  for (const shift of payload.grab_shifts) {
    if (!shift.id || !isValidISODate(shift.date)) {
      throw new Error('ข้อมูลรอบขับ Grab ในไฟล์ไม่ครบหรือวันที่ผิดรูปแบบ')
    }
  }
  return payload
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value)
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildTransactionsCsv(
  transactions: readonly TransactionRecord[],
  categories: readonly CategoryRecord[],
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]))
  const header = ['date', 'type', 'category', 'amount', 'note', 'id'].join(',')
  const rows = transactions
    .filter((t) => !t.deleted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((t) =>
      [
        escapeCsvCell(t.date),
        escapeCsvCell(t.type),
        escapeCsvCell(catMap.get(t.category_id) ?? t.category_id),
        escapeCsvCell(roundMoney(t.amount)),
        escapeCsvCell(t.note),
        escapeCsvCell(t.id),
      ].join(','),
    )

  return '\uFEFF' + [header, ...rows].join('\r\n')
}

export function buildGrabShiftsCsv(shifts: readonly GrabShiftRecord[]): string {
  const header = [
    'date',
    'fare',
    'tip',
    'bonus',
    'trips',
    'hours',
    'fuel_cost',
    'other_cost',
    'note',
    'id',
  ].join(',')

  const rows = shifts
    .filter((s) => !s.deleted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((s) =>
      [
        escapeCsvCell(s.date),
        escapeCsvCell(roundMoney(s.fare)),
        escapeCsvCell(roundMoney(s.tip)),
        escapeCsvCell(roundMoney(s.bonus)),
        escapeCsvCell(s.trips),
        escapeCsvCell(roundMoney(s.hours)),
        escapeCsvCell(roundMoney(s.fuel_cost)),
        escapeCsvCell(roundMoney(s.other_cost)),
        escapeCsvCell(s.note),
        escapeCsvCell(s.id),
      ].join(','),
    )

  return '\uFEFF' + [header, ...rows].join('\r\n')
}

function splitCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      result.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current)
  return result
}

export interface ImportedCsvTransactionRow {
  date: string
  type: 'income' | 'expense'
  categoryName: string
  amount: number
  note: string
}

export function parseTransactionsCsv(
  rawCsv: string,
): ImportedCsvTransactionRow[] {
  const cleaned = rawCsv.replace(/^\uFEFF/, '').trim()
  if (!cleaned) throw new Error('ไฟล์ CSV ว่างเปล่า')

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) throw new Error('ไม่พบข้อมูลรายการในไฟล์ CSV')

  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase())
  const dateIdx = headers.indexOf('date')
  const typeIdx = headers.indexOf('type')
  const catIdx = headers.indexOf('category')
  const amountIdx = headers.indexOf('amount')
  const noteIdx = headers.indexOf('note')

  if (dateIdx < 0 || typeIdx < 0 || catIdx < 0 || amountIdx < 0) {
    throw new Error('หัวตาราง CSV ต้องมี date, type, category, amount')
  }

  const rows: ImportedCsvTransactionRow[] = []
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i])
    const date = (cols[dateIdx] ?? '').trim()
    const rawType = (cols[typeIdx] ?? '').trim().toLowerCase()
    const categoryName = (cols[catIdx] ?? '').trim()
    const amount = Number((cols[amountIdx] ?? '').trim())
    const note = noteIdx >= 0 ? (cols[noteIdx] ?? '').trim() : ''

    if (!isValidISODate(date)) {
      throw new Error(`วันที่ไม่ถูกต้องในแถวที่ ${i + 1}`)
    }
    if (rawType !== 'income' && rawType !== 'expense') {
      throw new Error(`ประเภทต้องเป็น income หรือ expense ในแถวที่ ${i + 1}`)
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error(`จำนวนเงินต้องมากกว่า 0 ในแถวที่ ${i + 1}`)
    }
    rows.push({
      date,
      type: rawType,
      categoryName: categoryName || 'อื่นๆ',
      amount: roundMoney(amount),
      note,
    })
  }
  return rows
}
