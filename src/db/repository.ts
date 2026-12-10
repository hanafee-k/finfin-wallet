import {
  db,
  type AccountRecord,
  type AccountType,
  type AllocationSpendRecord,
  type AllocationSpendSource,
  type BudgetRecord,
  type CategoryRecord,
  type FixedExpenseRecord,
  type GoalRecord,
  type GrabShiftRecord,
  type InstallmentRecord,
  type RecurringRecord,
  type SyncTableName,
  type TransactionRecord,
} from './index'
import { LOCAL_USER_ID } from './seed'
import { enqueueSyncChange, requestBackgroundSync } from './sync'
import { type DueRecurringItem } from '../lib/calculations'
import { isValidISODate, roundMoney } from '../lib/format'
import { useAppStore } from '../store/useAppStore'

function getActiveUserId(): string {
  return useAppStore.getState().user?.id ?? LOCAL_USER_ID
}

async function markChanged(table: SyncTableName, recordId: string) {
  await enqueueSyncChange(table, recordId)
  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
}

export interface TransactionInput {
  category_id: string
  account_id?: string | null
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
  userId: string = getActiveUserId(),
): Promise<TransactionRecord> {
  const error = validateTransactionInput(input)
  if (error) throw new Error(error)

  const record: TransactionRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    category_id: input.category_id,
    account_id: input.account_id ? input.account_id : null,
    type: input.type,
    amount: roundMoney(input.amount),
    date: input.date,
    note: input.note.trim(),
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.transactions.add(record)
  await markChanged('transactions', record.id)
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
    account_id: input.account_id ? input.account_id : null,
    type: input.type,
    amount: roundMoney(input.amount),
    date: input.date,
    note: input.note.trim(),
    updated_at: new Date().toISOString(),
  })
  await markChanged('transactions', id)
}

export async function deleteTransaction(id: string): Promise<void> {
  await db.transactions.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('transactions', id)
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
  userId: string = getActiveUserId(),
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
  await markChanged('grab_shifts', record.id)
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
  await markChanged('grab_shifts', id)
}

export async function deleteGrabShift(id: string): Promise<void> {
  await db.grab_shifts.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('grab_shifts', id)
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
  userId: string = getActiveUserId(),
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
  await markChanged('categories', record.id)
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
  await markChanged('categories', id)
}

export interface BudgetInput {
  category_id: string
  month: string
  limit_amount: number
}

export async function upsertBudget(
  input: BudgetInput,
  userId: string = getActiveUserId(),
): Promise<BudgetRecord> {
  if (!input.category_id.trim()) throw new Error('กรุณาเลือกหมวดหมู่')
  if (!/^\d{4}-\d{2}$/.test(input.month)) throw new Error('เดือนไม่ถูกต้อง')
  if (!Number.isFinite(input.limit_amount) || input.limit_amount <= 0) {
    throw new Error('วงเงินงบประมาณต้องมากกว่า 0')
  }

  const now = new Date().toISOString()
  const existing = await db.budgets
    .filter(
      (b) =>
        !b.deleted &&
        b.month === input.month &&
        b.category_id === input.category_id,
    )
    .first()

  if (existing) {
    const updated: BudgetRecord = {
      ...existing,
      limit_amount: roundMoney(input.limit_amount),
      updated_at: now,
    }
    await db.budgets.put(updated)
    await markChanged('budgets', updated.id)
    return updated
  }

  const created: BudgetRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    category_id: input.category_id,
    month: input.month,
    limit_amount: roundMoney(input.limit_amount),
    updated_at: now,
    deleted: false,
  }
  await db.budgets.add(created)
  await markChanged('budgets', created.id)
  return created
}

export async function deleteBudget(id: string): Promise<void> {
  await db.budgets.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('budgets', id)
}

export interface RecurringInput {
  category_id: string
  amount: number
  day_of_month: number
  note: string
  active?: boolean
}

export function validateRecurringInput(input: RecurringInput): string | null {
  if (!input.category_id.trim()) return 'กรุณาเลือกหมวดหมู่'
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'จำนวนเงินต้องมากกว่า 0'
  }
  if (
    !Number.isFinite(input.day_of_month) ||
    input.day_of_month < 1 ||
    input.day_of_month > 31
  ) {
    return 'วันที่ครบกำหนดต้องอยู่ระหว่าง 1 ถึง 31'
  }
  return null
}

export async function addRecurring(
  input: RecurringInput,
  userId: string = getActiveUserId(),
): Promise<RecurringRecord> {
  const err = validateRecurringInput(input)
  if (err) throw new Error(err)

  const record: RecurringRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    category_id: input.category_id,
    amount: roundMoney(input.amount),
    day_of_month: Math.round(input.day_of_month),
    note: input.note.trim(),
    active: input.active ?? true,
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.recurring.add(record)
  await markChanged('recurring', record.id)
  return record
}

export async function updateRecurring(
  id: string,
  input: Partial<RecurringInput>,
): Promise<void> {
  if (
    input.amount !== undefined &&
    (!Number.isFinite(input.amount) || input.amount <= 0)
  ) {
    throw new Error('จำนวนเงินต้องมากกว่า 0')
  }
  if (
    input.day_of_month !== undefined &&
    (!Number.isFinite(input.day_of_month) ||
      input.day_of_month < 1 ||
      input.day_of_month > 31)
  ) {
    throw new Error('วันที่ครบกำหนดต้องอยู่ระหว่าง 1 ถึง 31')
  }

  await db.recurring.update(id, {
    ...(input.category_id !== undefined
      ? { category_id: input.category_id }
      : {}),
    ...(input.amount !== undefined
      ? { amount: roundMoney(input.amount) }
      : {}),
    ...(input.day_of_month !== undefined
      ? { day_of_month: Math.round(input.day_of_month) }
      : {}),
    ...(input.note !== undefined ? { note: input.note.trim() } : {}),
    ...(input.active !== undefined ? { active: input.active } : {}),
    updated_at: new Date().toISOString(),
  })
  await markChanged('recurring', id)
}

export async function deleteRecurring(id: string): Promise<void> {
  await db.recurring.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('recurring', id)
}

export async function postDueRecurringItems(
  items: readonly DueRecurringItem[],
  categories: readonly CategoryRecord[],
  userId: string = getActiveUserId(),
): Promise<number> {
  if (items.length === 0) return 0
  const catMap = new Map(categories.map((c) => [c.id, c]))
  const now = new Date().toISOString()

  const toCreate: TransactionRecord[] = []
  for (const item of items) {
    const existing = await db.transactions.get(item.instanceId)
    if (existing) continue
    const cat = catMap.get(item.recurring.category_id)
    toCreate.push({
      id: item.instanceId,
      user_id: userId,
      category_id: item.recurring.category_id,
      type: cat?.type ?? 'expense',
      amount: roundMoney(item.recurring.amount),
      date: item.dueDate,
      note: item.recurring.note || 'รายการประจำ',
      updated_at: now,
      deleted: false,
    })
  }

  if (toCreate.length === 0) return 0

  await db.transaction('rw', db.transactions, db.sync_queue, async () => {
    await db.transactions.bulkPut(toCreate)
    await db.sync_queue.bulkPut(
      toCreate.map((t) => ({
        key: `transactions:${t.id}`,
        table_name: 'transactions' as const,
        record_id: t.id,
        queued_at: now,
      })),
    )
  })

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
  return toCreate.length
}

export interface AccountInput {
  name: string
  type: AccountType
  initial_balance: number
}

export async function addAccount(
  input: AccountInput,
  userId: string = getActiveUserId(),
): Promise<AccountRecord> {
  if (!input.name.trim()) throw new Error('กรุณากรอกชื่อบัญชี/กระเป๋า')
  if (!Number.isFinite(input.initial_balance)) {
    throw new Error('ยอดเงินตั้งต้นไม่ถูกต้อง')
  }
  const record: AccountRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    name: input.name.trim(),
    type: input.type,
    initial_balance: roundMoney(input.initial_balance),
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.accounts.add(record)
  await markChanged('accounts', record.id)
  return record
}

export async function updateAccount(
  id: string,
  input: Partial<AccountInput>,
): Promise<void> {
  if (input.name !== undefined && !input.name.trim()) {
    throw new Error('กรุณากรอกชื่อบัญชี/กระเป๋า')
  }
  await db.accounts.update(id, {
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.type !== undefined ? { type: input.type } : {}),
    ...(input.initial_balance !== undefined
      ? { initial_balance: roundMoney(input.initial_balance) }
      : {}),
    updated_at: new Date().toISOString(),
  })
  await markChanged('accounts', id)
}

export async function deleteAccount(id: string): Promise<void> {
  await db.accounts.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('accounts', id)
}

export async function seedStarterAccounts(
  userId: string = getActiveUserId(),
): Promise<void> {
  const existing = await db.accounts.filter((a) => !a.deleted).count()
  if (existing > 0) return

  const now = new Date().toISOString()
  const templates: AccountInput[] = [
    { name: 'เงินสด', type: 'cash', initial_balance: 0 },
    { name: 'บัญชีธนาคาร', type: 'bank', initial_balance: 0 },
    { name: 'e-Wallet', type: 'ewallet', initial_balance: 0 },
  ]
  const records: AccountRecord[] = templates.map((t) => ({
    id: crypto.randomUUID(),
    user_id: userId,
    name: t.name,
    type: t.type,
    initial_balance: 0,
    updated_at: now,
    deleted: false,
  }))
  await db.transaction('rw', db.accounts, db.sync_queue, async () => {
    await db.accounts.bulkAdd(records)
    await db.sync_queue.bulkPut(
      records.map((r) => ({
        key: `accounts:${r.id}`,
        table_name: 'accounts' as const,
        record_id: r.id,
        queued_at: now,
      })),
    )
  })
  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
}

export interface GoalInput {
  name: string
  target_amount: number
  saved_amount: number
  deadline: string | null
}

export async function addGoal(
  input: GoalInput,
  userId: string = getActiveUserId(),
): Promise<GoalRecord> {
  if (!input.name.trim()) throw new Error('กรุณากรอกชื่อเป้าหมาย')
  if (!Number.isFinite(input.target_amount) || input.target_amount <= 0) {
    throw new Error('เป้าหมายต้องมากกว่า 0')
  }
  if (!Number.isFinite(input.saved_amount) || input.saved_amount < 0) {
    throw new Error('ยอดที่ออมแล้วต้องไม่ติดลบ')
  }
  if (input.deadline && !isValidISODate(input.deadline)) {
    throw new Error('วันที่เป้าหมายไม่ถูกต้อง')
  }

  const record: GoalRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    name: input.name.trim(),
    target_amount: roundMoney(input.target_amount),
    saved_amount: roundMoney(input.saved_amount),
    deadline: input.deadline || null,
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.goals.add(record)
  await markChanged('goals', record.id)
  return record
}

export async function depositToGoal(
  id: string,
  addAmount: number,
): Promise<{ completedNow: boolean }> {
  if (!Number.isFinite(addAmount) || addAmount <= 0) {
    throw new Error('จำนวนเงินที่เพิ่มต้องมากกว่า 0')
  }
  const existing = await db.goals.get(id)
  if (!existing) throw new Error('ไม่พบเป้าหมายนี้')

  const wasCompleted = existing.saved_amount >= existing.target_amount
  const nextSaved = roundMoney(existing.saved_amount + addAmount)
  await db.goals.update(id, {
    saved_amount: nextSaved,
    updated_at: new Date().toISOString(),
  })
  await markChanged('goals', id)
  return { completedNow: !wasCompleted && nextSaved >= existing.target_amount }
}

export async function deleteGoal(id: string): Promise<void> {
  await db.goals.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('goals', id)
}

export interface AllocationSpendInput {
  category_id: string
  amount: number
  date: string
  note: string
  source_type?: AllocationSpendSource
  source_id?: string | null
}

export async function addAllocationSpend(
  input: AllocationSpendInput,
  userId: string = getActiveUserId(),
): Promise<AllocationSpendRecord> {
  if (!input.category_id.trim()) throw new Error('กรุณาเลือกหมวดที่หัก')
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('จำนวนเงินต้องมากกว่า 0')
  }
  if (!isValidISODate(input.date)) throw new Error('วันที่ใช้ไม่ถูกต้อง')

  const record: AllocationSpendRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    category_id: input.category_id,
    amount: roundMoney(input.amount),
    date: input.date,
    note: input.note.trim(),
    source_type: input.source_type ?? 'manual',
    source_id: input.source_id ?? null,
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.allocation_spends.add(record)
  await markChanged('allocation_spends', record.id)
  return record
}

export async function updateAllocationSpend(
  id: string,
  input: Pick<AllocationSpendInput, 'category_id' | 'amount' | 'date' | 'note'>,
): Promise<void> {
  if (!input.category_id.trim()) throw new Error('กรุณาเลือกหมวดที่หัก')
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('จำนวนเงินต้องมากกว่า 0')
  }
  if (!isValidISODate(input.date)) throw new Error('วันที่ใช้ไม่ถูกต้อง')

  const now = new Date().toISOString()
  await db.transaction(
    'rw',
    [db.allocation_spends, db.sync_queue],
    async () => {
      const existing = await db.allocation_spends.get(id)
      if (!existing || existing.deleted) {
        throw new Error('ไม่พบรายการหักเงินนี้')
      }

      if (existing.source_type === 'installment' && existing.source_id) {
        const duplicateMonthPayment = await db.allocation_spends
          .where('source_id')
          .equals(existing.source_id)
          .filter(
            (spend) =>
              spend.id !== id &&
              spend.source_type === 'installment' &&
              spend.date.slice(0, 7) === input.date.slice(0, 7),
          )
          .first()
        if (duplicateMonthPayment) {
          throw new Error('รายการนี้บันทึกการจ่ายของเดือนนี้แล้ว')
        }
      }

      await db.allocation_spends.update(id, {
        category_id: input.category_id,
        amount: roundMoney(input.amount),
        date: input.date,
        note: input.note.trim(),
        updated_at: now,
      })
      await db.sync_queue.put({
        key: `allocation_spends:${id}`,
        table_name: 'allocation_spends',
        record_id: id,
        queued_at: now,
      })
    },
  )

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
}

export async function deleteAllocationSpend(id: string): Promise<void> {
  await db.allocation_spends.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('allocation_spends', id)
}

export const FIXED_EXPENSE_PRESETS = [
  'ค่าหอ',
  'ค่าน้ำ',
  'ค่าไฟ',
  'ค่าเน็ต',
  'ค่ารถ',
  'TikTok PayLater',
  'SPayLater',
  'รายจ่ายหมุนเวียน',
  'อื่นๆ',
] as const

export interface FixedExpenseInput {
  name: string
  preset_type: string
  amount: number
  due_day: number
  category_id: string
  note: string
}

export async function addFixedExpense(
  input: FixedExpenseInput,
  userId: string = getActiveUserId(),
): Promise<FixedExpenseRecord> {
  if (!input.name.trim()) throw new Error('กรุณากรอกชื่อรายการ')
  if (!input.category_id.trim()) throw new Error('กรุณาเลือกหมวดเงินที่ใช้')
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('ยอดจ่ายต่อเดือนต้องมากกว่า 0')
  }
  if (
    !Number.isInteger(input.due_day) ||
    input.due_day < 1 ||
    input.due_day > 31
  ) {
    throw new Error('กำหนดจ่ายต้องอยู่ระหว่างวันที่ 1–31')
  }

  const record: FixedExpenseRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    name: input.name.trim(),
    preset_type: input.preset_type || 'อื่นๆ',
    amount: roundMoney(input.amount),
    due_day: Math.round(input.due_day),
    category_id: input.category_id,
    note: input.note.trim(),
    last_paid_month: null,
    last_paid_amount: null,
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.fixed_expenses.add(record)
  await markChanged('fixed_expenses', record.id)
  return record
}

export async function updateFixedExpense(
  id: string,
  input: Partial<FixedExpenseInput>,
): Promise<void> {
  if (input.name !== undefined && !input.name.trim()) {
    throw new Error('กรุณากรอกชื่อรายการ')
  }
  if (
    input.amount !== undefined &&
    (!Number.isFinite(input.amount) || input.amount <= 0)
  ) {
    throw new Error('ยอดจ่ายต่อเดือนต้องมากกว่า 0')
  }
  if (
    input.due_day !== undefined &&
    (!Number.isFinite(input.due_day) ||
      input.due_day < 1 ||
      input.due_day > 31)
  ) {
    throw new Error('กำหนดจ่ายต้องอยู่ระหว่างวันที่ 1–31')
  }

  await db.fixed_expenses.update(id, {
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.preset_type !== undefined
      ? { preset_type: input.preset_type }
      : {}),
    ...(input.amount !== undefined
      ? { amount: roundMoney(input.amount) }
      : {}),
    ...(input.due_day !== undefined
      ? { due_day: Math.round(input.due_day) }
      : {}),
    ...(input.category_id !== undefined
      ? { category_id: input.category_id }
      : {}),
    ...(input.note !== undefined ? { note: input.note.trim() } : {}),
    updated_at: new Date().toISOString(),
  })
  await markChanged('fixed_expenses', id)
}

export async function deleteFixedExpense(id: string): Promise<void> {
  await db.fixed_expenses.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('fixed_expenses', id)
}

export async function convertFixedExpensesToInstallments(
  fixedExpenseIds: readonly string[],
  totalInstallments: number,
): Promise<number> {
  const ids = [...new Set(fixedExpenseIds)]
  if (ids.length === 0) throw new Error('ไม่พบรายการรายจ่ายประจำที่ต้องการย้าย')
  if (!Number.isInteger(totalInstallments) || totalInstallments < 1) {
    throw new Error('จำนวนงวดต้องเป็นจำนวนเต็มตั้งแต่ 1 งวดขึ้นไป')
  }

  const now = new Date().toISOString()
  await db.transaction(
    'rw',
    [
      db.fixed_expenses,
      db.installments,
      db.allocation_spends,
      db.sync_queue,
    ],
    async () => {
      const fixedExpenses: FixedExpenseRecord[] = []
      for (const id of ids) {
        const fixed = await db.fixed_expenses.get(id)
        if (!fixed || fixed.deleted) {
          throw new Error('พบรายการรายจ่ายประจำที่ไม่มีอยู่หรือถูกย้ายแล้ว')
        }
        fixedExpenses.push(fixed)
      }

      const migrations = []
      for (const fixed of fixedExpenses) {
        const payments = await db.allocation_spends
          .where('source_id')
          .equals(fixed.id)
          .filter((spend) => spend.source_type === 'fixed_expense')
          .toArray()
        const activePayments = payments
          .filter((spend) => !spend.deleted)
          .sort(
            (a, b) =>
              a.date.localeCompare(b.date) ||
              a.updated_at.localeCompare(b.updated_at) ||
              a.id.localeCompare(b.id),
          )
        const paidCount = Math.max(
          activePayments.length,
          fixed.last_paid_month && activePayments.length === 0 ? 1 : 0,
        )
        if (paidCount > totalInstallments) {
          throw new Error(
            `"${fixed.name}" มีประวัติจ่าย ${paidCount} ครั้ง มากกว่าจำนวนงวด ${totalInstallments} งวด`,
          )
        }

        const installmentId = crypto.randomUUID()
        const installment: InstallmentRecord = {
          id: installmentId,
          user_id: fixed.user_id,
          name: fixed.name,
          monthly_amount: fixed.amount,
          total_installments: totalInstallments,
          paid_installments: paidCount,
          due_day: fixed.due_day,
          category_id: fixed.category_id,
          note: fixed.note,
          last_paid_month:
            activePayments.at(-1)?.date.slice(0, 7) ?? fixed.last_paid_month,
          updated_at: now,
          deleted: false,
        }
        const paymentUpdates = payments.map((payment) => {
          const paidIndex = activePayments.findIndex(
            (active) => active.id === payment.id,
          )
          const noteBase =
            payment.note.replace(/\s+\(งวด \d+\/\d+\)$/, '').trim() ||
            fixed.name
          return {
            ...payment,
            source_type: 'installment' as const,
            source_id: installmentId,
            ...(paidIndex >= 0
              ? {
                  note: `${noteBase} (งวด ${paidIndex + 1}/${totalInstallments})`,
                }
              : {}),
            updated_at: now,
          }
        })
        migrations.push({ fixed, installment, paymentUpdates })
      }

      const queueItems = []
      for (const { fixed, installment, paymentUpdates } of migrations) {
        await db.fixed_expenses.update(fixed.id, {
          deleted: true,
          updated_at: now,
        })
        await db.installments.add(installment)
        if (paymentUpdates.length > 0) {
          await db.allocation_spends.bulkPut(paymentUpdates)
        }
        queueItems.push(
          {
            key: `fixed_expenses:${fixed.id}`,
            table_name: 'fixed_expenses' as const,
            record_id: fixed.id,
            queued_at: now,
          },
          {
            key: `installments:${installment.id}`,
            table_name: 'installments' as const,
            record_id: installment.id,
            queued_at: now,
          },
          ...paymentUpdates.map((payment) => ({
            key: `allocation_spends:${payment.id}`,
            table_name: 'allocation_spends' as const,
            record_id: payment.id,
            queued_at: now,
          })),
        )
      }
      await db.sync_queue.bulkPut(queueItems)
    },
  )

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
  return ids.length
}

export async function confirmPayFixedExpense(params: {
  fixedExpenseId: string
  actualAmount: number
  date: string
  categoryId: string
  note: string
}): Promise<AllocationSpendRecord> {
  if (!params.categoryId.trim()) throw new Error('กรุณาเลือกหมวดเงินที่ใช้')
  if (!Number.isFinite(params.actualAmount) || params.actualAmount <= 0) {
    throw new Error('ยอดจ่ายจริงต้องมากกว่า 0')
  }
  if (!isValidISODate(params.date)) throw new Error('วันที่จ่ายไม่ถูกต้อง')

  const existing = await db.fixed_expenses.get(params.fixedExpenseId)
  if (!existing || existing.deleted) {
    throw new Error('ไม่พบรายจ่ายประจำนี้')
  }

  const now = new Date().toISOString()
  const paidMonth = params.date.slice(0, 7)
  const actual = roundMoney(params.actualAmount)
  const userId = getActiveUserId()

  const spendRecord: AllocationSpendRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    category_id: params.categoryId,
    amount: actual,
    date: params.date,
    note: params.note.trim() || existing.name,
    source_type: 'fixed_expense',
    source_id: existing.id,
    updated_at: now,
    deleted: false,
  }

  await db.transaction(
    'rw',
    [db.fixed_expenses, db.allocation_spends, db.sync_queue],
    async () => {
      await db.fixed_expenses.update(existing.id, {
        last_paid_month: paidMonth,
        last_paid_amount: actual,
        updated_at: now,
      })
      await db.allocation_spends.add(spendRecord)
      await db.sync_queue.bulkPut([
        {
          key: `fixed_expenses:${existing.id}`,
          table_name: 'fixed_expenses',
          record_id: existing.id,
          queued_at: now,
        },
        {
          key: `allocation_spends:${spendRecord.id}`,
          table_name: 'allocation_spends',
          record_id: spendRecord.id,
          queued_at: now,
        },
      ])
    },
  )

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
  return spendRecord
}

export interface InstallmentInput {
  name: string
  monthly_amount: number
  total_installments: number
  paid_installments: number
  due_day: number
  category_id: string
  note: string
}

export async function addInstallment(
  input: InstallmentInput,
  userId: string = getActiveUserId(),
): Promise<InstallmentRecord> {
  if (!input.name.trim()) throw new Error('กรุณากรอกชื่อรายการผ่อน')
  if (!input.category_id.trim()) throw new Error('กรุณาเลือกหมวดเงินที่ใช้')
  if (
    !Number.isFinite(input.monthly_amount) ||
    input.monthly_amount <= 0 ||
    roundMoney(input.monthly_amount) <= 0
  ) {
    throw new Error('ยอดต่องวดต้องมากกว่า 0')
  }
  if (
    !Number.isInteger(input.total_installments) ||
    input.total_installments < 1
  ) {
    throw new Error('จำนวนงวดต้องเป็นจำนวนเต็มตั้งแต่ 1 งวดขึ้นไป')
  }
  if (
    !Number.isInteger(input.paid_installments) ||
    input.paid_installments < 0 ||
    input.paid_installments > input.total_installments
  ) {
    throw new Error('จำนวนงวดที่จ่ายแล้วต้องเป็นจำนวนเต็มระหว่าง 0 ถึงจำนวนงวดทั้งหมด')
  }
  if (
    !Number.isFinite(input.due_day) ||
    input.due_day < 1 ||
    input.due_day > 31
  ) {
    throw new Error('กำหนดวันจ่ายต้องอยู่ระหว่าง 1–31')
  }

  const record: InstallmentRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    name: input.name.trim(),
    monthly_amount: roundMoney(input.monthly_amount),
    total_installments: Math.round(input.total_installments),
    paid_installments: Math.round(input.paid_installments),
    due_day: Math.round(input.due_day),
    category_id: input.category_id,
    note: input.note.trim(),
    last_paid_month: null,
    updated_at: new Date().toISOString(),
    deleted: false,
  }
  await db.installments.add(record)
  await markChanged('installments', record.id)
  return record
}

export async function updateInstallment(
  id: string,
  input: Partial<InstallmentInput>,
): Promise<void> {
  if (input.name !== undefined && !input.name.trim()) {
    throw new Error('กรุณากรอกชื่อรายการผ่อน')
  }
  if (
    input.monthly_amount !== undefined &&
    (!Number.isFinite(input.monthly_amount) ||
      input.monthly_amount <= 0 ||
      roundMoney(input.monthly_amount) <= 0)
  ) {
    throw new Error('ยอดต่อเดือนต้องมากกว่า 0')
  }
  if (
    input.total_installments !== undefined &&
    (!Number.isInteger(input.total_installments) || input.total_installments < 1)
  ) {
    throw new Error('จำนวนงวดทั้งหมดต้องอย่างน้อย 1 งวด')
  }
  if (input.category_id !== undefined && !input.category_id.trim()) {
    throw new Error('กรุณาเลือกหมวดเงินที่ใช้')
  }
  if (
    input.due_day !== undefined &&
    (!Number.isInteger(input.due_day) || input.due_day < 1 || input.due_day > 31)
  ) {
    throw new Error('กำหนดวันจ่ายต้องอยู่ระหว่าง 1–31')
  }

  const now = new Date().toISOString()
  await db.transaction(
    'rw',
    [db.installments, db.allocation_spends, db.sync_queue],
    async () => {
      const existing = await db.installments.get(id)
      if (!existing || existing.deleted) {
        throw new Error('ไม่พบรายการผ่อนนี้')
      }
      const historyCount = await db.allocation_spends
        .where('source_id')
        .equals(id)
        .filter((spend) => spend.source_type === 'installment' && !spend.deleted)
        .count()
      const paidCount = Math.max(existing.paid_installments, historyCount)
      const totalCount =
        input.total_installments !== undefined
          ? Math.round(input.total_installments)
          : existing.total_installments
      if (totalCount < paidCount) {
        throw new Error(`จำนวนงวดทั้งหมดต้องไม่น้อยกว่างวดที่จ่ายแล้ว ${paidCount} งวด`)
      }

      await db.installments.update(id, {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.monthly_amount !== undefined
          ? { monthly_amount: roundMoney(input.monthly_amount) }
          : {}),
        ...(input.total_installments !== undefined
          ? { total_installments: totalCount }
          : {}),
        ...(input.due_day !== undefined
          ? { due_day: Math.round(input.due_day) }
          : {}),
        ...(input.category_id !== undefined
          ? { category_id: input.category_id }
          : {}),
        ...(input.note !== undefined ? { note: input.note.trim() } : {}),
        paid_installments: paidCount,
        updated_at: now,
      })
      await db.sync_queue.put({
        key: `installments:${id}`,
        table_name: 'installments',
        record_id: id,
        queued_at: now,
      })
    },
  )

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
}

export async function deleteInstallment(id: string): Promise<void> {
  await db.installments.update(id, {
    deleted: true,
    updated_at: new Date().toISOString(),
  })
  await markChanged('installments', id)
}

export async function confirmPayInstallment(params: {
  installmentId: string
  actualAmount: number
  date: string
  categoryId: string
  note: string
}): Promise<AllocationSpendRecord> {
  if (!params.categoryId.trim()) throw new Error('กรุณาเลือกหมวดเงินที่ใช้')
  if (!Number.isFinite(params.actualAmount) || params.actualAmount <= 0) {
    throw new Error('ยอดจ่ายจริงต้องมากกว่า 0')
  }
  if (!isValidISODate(params.date)) throw new Error('วันที่จ่ายไม่ถูกต้อง')

  const now = new Date().toISOString()
  const paidMonth = params.date.slice(0, 7)
  const actual = roundMoney(params.actualAmount)
  if (actual <= 0) throw new Error('ยอดจ่ายจริงต้องไม่น้อยกว่า 0.01 บาท')
  const userId = getActiveUserId()
  let spendRecord!: AllocationSpendRecord

  await db.transaction(
    'rw',
    [db.installments, db.allocation_spends, db.sync_queue],
    async () => {
      const existing = await db.installments.get(params.installmentId)
      if (!existing || existing.deleted) {
        throw new Error('ไม่พบรายการผ่อนนี้')
      }
      const allPayments = await db.allocation_spends
        .where('source_id')
        .equals(existing.id)
        .filter((spend) => spend.source_type === 'installment')
        .toArray()
      const paymentHistory = allPayments.filter((spend) => !spend.deleted)
      const paidCount = Math.max(existing.paid_installments, paymentHistory.length)
      if (paidCount >= existing.total_installments) {
        throw new Error('รายการนี้ผ่อนครบแล้ว')
      }
      const existingMonthPayment = allPayments.find(
        (spend) => spend.date.slice(0, 7) === paidMonth,
      )
      if (existingMonthPayment || existing.last_paid_month === paidMonth) {
        throw new Error('รายการนี้บันทึกการจ่ายของเดือนนี้แล้ว')
      }

      const nextPaid = Math.min(
        existing.total_installments,
        paidCount + 1,
      )
      spendRecord = {
        id: crypto.randomUUID(),
        user_id: userId,
        category_id: params.categoryId,
        amount: actual,
        date: params.date,
        note: `${params.note.trim() || existing.name} (งวด ${nextPaid}/${existing.total_installments})`,
        source_type: 'installment',
        source_id: existing.id,
        updated_at: now,
        deleted: false,
      }

      await db.installments.update(existing.id, {
        paid_installments: nextPaid,
        last_paid_month: paidMonth,
        updated_at: now,
      })
      await db.allocation_spends.add(spendRecord)
      await db.sync_queue.bulkPut([
        {
          key: `installments:${existing.id}`,
          table_name: 'installments',
          record_id: existing.id,
          queued_at: now,
        },
        {
          key: `allocation_spends:${spendRecord.id}`,
          table_name: 'allocation_spends',
          record_id: spendRecord.id,
          queued_at: now,
        },
      ])
    },
  )

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
  return spendRecord
}

export async function importJsonBackupToDb(payload: {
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
}): Promise<{ categories: number; transactions: number; grabShifts: number }> {
  const activeUserId = getActiveUserId()
  const now = new Date().toISOString()

  const cats = payload.categories.map((c) => ({
    ...c,
    user_id: activeUserId,
    updated_at: now,
  }))
  const accs = (payload.accounts ?? []).map((a) => ({
    ...a,
    user_id: activeUserId,
    updated_at: now,
  }))
  const txs = payload.transactions.map((t) => ({
    ...t,
    user_id: activeUserId,
    updated_at: now,
  }))
  const shifts = payload.grab_shifts.map((g) => ({
    ...g,
    user_id: activeUserId,
    updated_at: now,
  }))
  const budgets = (payload.budgets ?? []).map((b) => ({
    ...b,
    user_id: activeUserId,
    updated_at: now,
  }))
  const recurring = (payload.recurring ?? []).map((r) => ({
    ...r,
    user_id: activeUserId,
    updated_at: now,
  }))
  const goals = (payload.goals ?? []).map((g) => ({
    ...g,
    user_id: activeUserId,
    updated_at: now,
  }))
  const spends = (payload.allocation_spends ?? []).map((s) => ({
    ...s,
    user_id: activeUserId,
    updated_at: now,
  }))
  const fixedExpenses = (payload.fixed_expenses ?? []).map((f) => ({
    ...f,
    user_id: activeUserId,
    updated_at: now,
  }))
  const installments = (payload.installments ?? []).map((i) => ({
    ...i,
    user_id: activeUserId,
    updated_at: now,
  }))

  await db.transaction(
    'rw',
    [
      db.categories,
      db.accounts,
      db.transactions,
      db.grab_shifts,
      db.budgets,
      db.recurring,
      db.goals,
      db.allocation_spends,
      db.fixed_expenses,
      db.installments,
      db.sync_queue,
    ],
    async () => {
      if (cats.length > 0) {
        await db.categories.bulkPut(cats)
        await db.sync_queue.bulkPut(
          cats.map((c) => ({
            key: `categories:${c.id}`,
            table_name: 'categories' as const,
            record_id: c.id,
            queued_at: now,
          })),
        )
      }
      if (accs.length > 0) {
        await db.accounts.bulkPut(accs)
        await db.sync_queue.bulkPut(
          accs.map((a) => ({
            key: `accounts:${a.id}`,
            table_name: 'accounts' as const,
            record_id: a.id,
            queued_at: now,
          })),
        )
      }
      if (txs.length > 0) {
        await db.transactions.bulkPut(txs)
        await db.sync_queue.bulkPut(
          txs.map((t) => ({
            key: `transactions:${t.id}`,
            table_name: 'transactions' as const,
            record_id: t.id,
            queued_at: now,
          })),
        )
      }
      if (shifts.length > 0) {
        await db.grab_shifts.bulkPut(shifts)
        await db.sync_queue.bulkPut(
          shifts.map((g) => ({
            key: `grab_shifts:${g.id}`,
            table_name: 'grab_shifts' as const,
            record_id: g.id,
            queued_at: now,
          })),
        )
      }
      if (budgets.length > 0) {
        await db.budgets.bulkPut(budgets)
        await db.sync_queue.bulkPut(
          budgets.map((b) => ({
            key: `budgets:${b.id}`,
            table_name: 'budgets' as const,
            record_id: b.id,
            queued_at: now,
          })),
        )
      }
      if (recurring.length > 0) {
        await db.recurring.bulkPut(recurring)
        await db.sync_queue.bulkPut(
          recurring.map((r) => ({
            key: `recurring:${r.id}`,
            table_name: 'recurring' as const,
            record_id: r.id,
            queued_at: now,
          })),
        )
      }
      if (goals.length > 0) {
        await db.goals.bulkPut(goals)
        await db.sync_queue.bulkPut(
          goals.map((g) => ({
            key: `goals:${g.id}`,
            table_name: 'goals' as const,
            record_id: g.id,
            queued_at: now,
          })),
        )
      }
      if (spends.length > 0) {
        await db.allocation_spends.bulkPut(spends)
        await db.sync_queue.bulkPut(
          spends.map((s) => ({
            key: `allocation_spends:${s.id}`,
            table_name: 'allocation_spends' as const,
            record_id: s.id,
            queued_at: now,
          })),
        )
      }
      if (fixedExpenses.length > 0) {
        await db.fixed_expenses.bulkPut(fixedExpenses)
        await db.sync_queue.bulkPut(
          fixedExpenses.map((f) => ({
            key: `fixed_expenses:${f.id}`,
            table_name: 'fixed_expenses' as const,
            record_id: f.id,
            queued_at: now,
          })),
        )
      }
      if (installments.length > 0) {
        await db.installments.bulkPut(installments)
        await db.sync_queue.bulkPut(
          installments.map((i) => ({
            key: `installments:${i.id}`,
            table_name: 'installments' as const,
            record_id: i.id,
            queued_at: now,
          })),
        )
      }
    },
  )

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()

  return {
    categories: cats.length,
    transactions: txs.length,
    grabShifts: shifts.length,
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
  userId: string = getActiveUserId(),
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

  await db.transaction(
    'rw',
    db.categories,
    db.transactions,
    db.sync_queue,
    async () => {
      if (newCategories.length > 0) {
        await db.categories.bulkAdd(newCategories)
        await db.sync_queue.bulkPut(
          newCategories.map((c) => ({
            key: `categories:${c.id}`,
            table_name: 'categories' as const,
            record_id: c.id,
            queued_at: now,
          })),
        )
      }
      if (newTransactions.length > 0) {
        await db.transactions.bulkAdd(newTransactions)
        await db.sync_queue.bulkPut(
          newTransactions.map((t) => ({
            key: `transactions:${t.id}`,
            table_name: 'transactions' as const,
            record_id: t.id,
            queued_at: now,
          })),
        )
      }
    },
  )

  const { isOnline, setSyncStatus } = useAppStore.getState()
  setSyncStatus(isOnline ? 'pending' : 'offline')
  requestBackgroundSync()
  return newTransactions.length
}
