import {
  db,
  type CategoryRecord,
  type GrabShiftRecord,
  type TransactionRecord,
} from './index'
import { LOCAL_USER_ID } from './seed'
import { isValidISODate, roundMoney } from '../lib/format'
import { useAppStore } from '../store/useAppStore'

function markPendingChange() {
  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
}

export interface TransactionInput {
  category_id: string
  type: 'income' | 'expense'
  amount: number
  date: string
  note: string
}

export function validateTransactionInput(input: TransactionInput): string | null {
  if (!input.category_id.trim()) return 'กรุณาเลือกหมวดหมู่'
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'จำนวนเงินต้องมากกว่า 0'
  }
  if (!isValidISODate(input.date)) return 'วันที่ไม่ถูกต้อง'
  return null
}

export async function addTransaction(
  input: TransactionInput,
  userId: string = LOCAL_USER_ID,
): Promise<TransactionRecord> {
  const error = validateTransactionInput(input)
  if (error) throw new Error(error)

  const record: TransactionRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    category_id: input.category_id,
    type: input.type,
    amount: roundMoney(input.amount),
    date: input.date,
    note: input.note.trim(),
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.transactions.add(record)
  markPendingChange()
  return record
}

export async function updateTransaction(
  id: string,
  input: TransactionInput,
): Promise<void> {
  const error = validateTransactionInput(input)
  if (error) throw new Error(error)

  await db.transactions.update(id, {
    category_id: input.category_id,
    type: input.type,
    amount: roundMoney(input.amount),
    date: input.date,
    note: input.note.trim(),
    updated_at: new Date().toISOString(),
  })
  markPendingChange()
}

export async function deleteTransaction(id: string): Promise<void> {
  await db.transactions.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  markPendingChange()
}

export interface GrabShiftInput {
  date: string
  fare: number
  tip: number
  bonus: number
  trips: number
  hours: number
  fuel_cost: number
  other_cost: number
  note: string
}

export function validateGrabShiftInput(input: GrabShiftInput): string | null {
  if (!isValidISODate(input.date)) return 'วันที่ไม่ถูกต้อง'
  const fields = [
    input.fare,
    input.tip,
    input.bonus,
    input.trips,
    input.hours,
    input.fuel_cost,
    input.other_cost,
  ]
  if (fields.some((v) => !Number.isFinite(v) || v < 0)) {
    return 'ตัวเลขต้องไม่ติดลบ'
  }
  if (
    input.fare === 0 &&
    input.tip === 0 &&
    input.bonus === 0 &&
    input.fuel_cost === 0 &&
    input.other_cost === 0
  ) {
    return 'กรุณากรอกรายได้หรือค่าใช้จ่ายอย่างน้อย 1 ช่อง'
  }
  return null
}

export async function addGrabShift(
  input: GrabShiftInput,
  userId: string = LOCAL_USER_ID,
): Promise<GrabShiftRecord> {
  const error = validateGrabShiftInput(input)
  if (error) throw new Error(error)

  const record: GrabShiftRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    date: input.date,
    fare: roundMoney(input.fare),
    tip: roundMoney(input.tip),
    bonus: roundMoney(input.bonus),
    trips: Math.round(input.trips),
    hours: roundMoney(input.hours),
    fuel_cost: roundMoney(input.fuel_cost),
    other_cost: roundMoney(input.other_cost),
    note: input.note.trim(),
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.grab_shifts.add(record)
  markPendingChange()
  return record
}

export async function updateGrabShift(
  id: string,
  input: GrabShiftInput,
): Promise<void> {
  const error = validateGrabShiftInput(input)
  if (error) throw new Error(error)

  await db.grab_shifts.update(id, {
    date: input.date,
    fare: roundMoney(input.fare),
    tip: roundMoney(input.tip),
    bonus: roundMoney(input.bonus),
    trips: Math.round(input.trips),
    hours: roundMoney(input.hours),
    fuel_cost: roundMoney(input.fuel_cost),
    other_cost: roundMoney(input.other_cost),
    note: input.note.trim(),
    updated_at: new Date().toISOString(),
  })
  markPendingChange()
}

export async function deleteGrabShift(id: string): Promise<void> {
  await db.grab_shifts.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  markPendingChange()
}

export interface CategoryInput {
  name: string
  type: 'income' | 'expense'
  color: string
}

export function validateCategoryInput(input: CategoryInput): string | null {
  if (!input.name.trim()) return 'กรุณากรอกชื่อหมวดหมู่'
  if (!input.color.trim()) return 'กรุณาเลือกสีหมวดหมู่'
  return null
}

export async function addCategory(
  input: CategoryInput,
  userId: string = LOCAL_USER_ID,
): Promise<CategoryRecord> {
  const error = validateCategoryInput(input)
  if (error) throw new Error(error)

  const record: CategoryRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    name: input.name.trim(),
    type: input.type,
    color: input.color,
    is_archived: false,
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.categories.add(record)
  markPendingChange()
  return record
}

export async function updateCategory(
  id: string,
  input: Partial<Pick<CategoryRecord, 'name' | 'color' | 'is_archived'>>,
): Promise<void> {
  if (input.name !== undefined && !input.name.trim()) {
    throw new Error('กรุณากรอกชื่อหมวดหมู่')
  }
  await db.categories.update(id, {
    ...input,
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    updated_at: new Date().toISOString(),
  })
  markPendingChange()
}

export async function importJsonBackupToDb(payload: {
  categories: CategoryRecord[]
  transactions: TransactionRecord[]
  grab_shifts: GrabShiftRecord[]
}): Promise<{ categories: number; transactions: number; grabShifts: number }> {
  await db.transaction(
    'rw',
    db.categories,
    db.transactions,
    db.grab_shifts,
    async () => {
      if (payload.categories.length > 0) {
        await db.categories.bulkPut(payload.categories)
      }
      if (payload.transactions.length > 0) {
        await db.transactions.bulkPut(payload.transactions)
      }
      if (payload.grab_shifts.length > 0) {
        await db.grab_shifts.bulkPut(payload.grab_shifts)
      }
    },
  )
  markPendingChange()
  return {
    categories: payload.categories.length,
    transactions: payload.transactions.length,
    grabShifts: payload.grab_shifts.length,
  }
}

export async function importCsvTransactionsToDb(
  rows: readonly {
    date: string
    type: 'income' | 'expense'
    categoryName: string
    amount: number
    note: string
  }[],
  userId: string = LOCAL_USER_ID,
): Promise<number> {
  const now = new Date().toISOString()
  const existingCategories = await db.categories
    .filter((c) => !c.deleted)
    .toArray()

  const catLookup = new Map<string, string>()
  for (const c of existingCategories) {
    catLookup.set(`${c.type}:${c.name.toLowerCase()}`, c.id)
  }

  const newCategories: CategoryRecord[] = []
  const newTransactions: TransactionRecord[] = []

  for (const row of rows) {
    const key = `${row.type}:${row.categoryName.toLowerCase()}`
    let categoryId = catLookup.get(key)
    if (!categoryId) {
      categoryId = crypto.randomUUID()
      catLookup.set(key, categoryId)
      newCategories.push({
        id: categoryId,
        user_id: userId,
        name: row.categoryName,
        type: row.type,
        color: row.type === 'income' ? '#10b981' : '#64748b',
        is_archived: false,
        updated_at: now,
        deleted: false,
      })
    }

    newTransactions.push({
      id: crypto.randomUUID(),
      user_id: userId,
      category_id: categoryId,
      type: row.type,
      amount: roundMoney(row.amount),
      date: row.date,
      note: row.note,
      updated_at: now,
      deleted: false,
    })
  }

  await db.transaction('rw', db.categories, db.transactions, async () => {
    if (newCategories.length > 0) {
      await db.categories.bulkAdd(newCategories)
    }
    if (newTransactions.length > 0) {
      await db.transactions.bulkAdd(newTransactions)
    }
  })

  markPendingChange()
  return newTransactions.length
}
