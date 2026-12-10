import {
  db,
  type AccountRecord,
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
import { ensureDefaultCategories, LOCAL_USER_ID } from './seed'
import { roundMoney } from '../lib/format'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useAppStore } from '../store/useAppStore'

const LAST_SYNC_STORAGE_PREFIX = 'finfin_last_sync_'
const SYNC_PAGE_SIZE = 1000
const SYNC_UPSERT_BATCH_SIZE = 500
const OPTIONAL_EXTENDED_TABLES = new Set<SyncTableName>([
  'allocation_spends',
  'fixed_expenses',
  'installments',
])

export function formatSyncError(error: unknown, context?: string): string {
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>
    const message = typeof record.message === 'string' ? record.message : null
    const code = typeof record.code === 'string' ? record.code : null
    const details = typeof record.details === 'string' ? record.details : null
    if (message) {
      const suffix = code ? ` (${code})` : ''
      const detailSuffix = details && details !== message ? ` — ${details}` : ''
      const prefix = context ? `${context}: ` : ''
      return `${prefix}${message}${suffix}${detailSuffix}`
    }
  }
  if (error instanceof Error) {
    return context ? `${context}: ${error.message}` : error.message
  }
  return context ? `${context}: ไม่สามารถซิงค์ข้อมูลได้` : 'ไม่สามารถซิงค์ข้อมูลได้'
}

export function getLastSyncTimestamp(userId: string): string | null {
  try {
    return localStorage.getItem(`${LAST_SYNC_STORAGE_PREFIX}${userId}`)
  } catch {
    return null
  }
}

export function setLastSyncTimestamp(userId: string, iso: string): void {
  try {
    localStorage.setItem(`${LAST_SYNC_STORAGE_PREFIX}${userId}`, iso)
  } catch {
    // ignore storage quota errors
  }
}

export function clearLastSyncTimestamp(userId: string): void {
  try {
    localStorage.removeItem(`${LAST_SYNC_STORAGE_PREFIX}${userId}`)
  } catch {
    // ignore
  }
}

/** Last-Write-Wins merge: returns remote records that are newer than or equal to local records. */
export function resolveMergeWinners<
  T extends { id: string; updated_at: string },
>(localRows: readonly T[], remoteRows: readonly T[]): T[] {
  const localMap = new Map(localRows.map((r) => [r.id, r]))
  const winners: T[] = []

  for (const remote of remoteRows) {
    const local = localMap.get(remote.id)
    if (!local) {
      winners.push(remote)
      continue
    }
    const remoteMs = Date.parse(remote.updated_at)
    const localMs = Date.parse(local.updated_at)
    if (
      Number.isNaN(localMs) ||
      (!Number.isNaN(remoteMs) && remoteMs >= localMs)
    ) {
      winners.push(remote)
    }
  }
  return winners
}

export function normalizeRemoteCategory(
  row: Record<string, unknown>,
): CategoryRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    type: row.type === 'income' ? 'income' : 'expense',
    color: String(row.color ?? '#64748b'),
    is_archived: Boolean(row.is_archived),
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteAccount(
  row: Record<string, unknown>,
): AccountRecord {
  const type =
    row.type === 'bank' || row.type === 'ewallet' ? row.type : 'cash'
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    type,
    initial_balance: roundMoney(Number(row.initial_balance ?? 0)),
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteTransaction(
  row: Record<string, unknown>,
): TransactionRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    category_id: String(row.category_id),
    account_id: row.account_id ? String(row.account_id) : null,
    type: row.type === 'income' ? 'income' : 'expense',
    amount: roundMoney(Number(row.amount ?? 0)),
    date: String(row.date),
    note: String(row.note ?? ''),
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteGrabShift(
  row: Record<string, unknown>,
): GrabShiftRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    date: String(row.date),
    fare: roundMoney(Number(row.fare ?? 0)),
    tip: roundMoney(Number(row.tip ?? 0)),
    bonus: roundMoney(Number(row.bonus ?? 0)),
    trips: Math.round(Number(row.trips ?? 0)),
    hours: roundMoney(Number(row.hours ?? 0)),
    fuel_cost: roundMoney(Number(row.fuel_cost ?? 0)),
    other_cost: roundMoney(Number(row.other_cost ?? 0)),
    note: String(row.note ?? ''),
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteBudget(
  row: Record<string, unknown>,
): BudgetRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    category_id: String(row.category_id),
    month: String(row.month),
    limit_amount: roundMoney(Number(row.limit_amount ?? 0)),
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteRecurring(
  row: Record<string, unknown>,
): RecurringRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    category_id: String(row.category_id),
    amount: roundMoney(Number(row.amount ?? 0)),
    day_of_month: Math.round(Number(row.day_of_month ?? 1)),
    note: String(row.note ?? ''),
    active: row.active !== false,
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteGoal(row: Record<string, unknown>): GoalRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    target_amount: roundMoney(Number(row.target_amount ?? 0)),
    saved_amount: roundMoney(Number(row.saved_amount ?? 0)),
    deadline: row.deadline ? String(row.deadline) : null,
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteAllocationSpend(
  row: Record<string, unknown>,
): AllocationSpendRecord {
  const sourceType: AllocationSpendSource =
    row.source_type === 'fixed_expense' || row.source_type === 'installment'
      ? row.source_type
      : 'manual'
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    category_id: String(row.category_id),
    amount: roundMoney(Number(row.amount ?? 0)),
    date: String(row.date),
    note: String(row.note ?? ''),
    source_type: sourceType,
    source_id: row.source_id ? String(row.source_id) : null,
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteFixedExpense(
  row: Record<string, unknown>,
): FixedExpenseRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    preset_type: String(row.preset_type ?? 'other'),
    amount: roundMoney(Number(row.amount ?? 0)),
    due_day: Math.round(Number(row.due_day ?? 1)),
    category_id: String(row.category_id),
    note: String(row.note ?? ''),
    last_paid_month: row.last_paid_month ? String(row.last_paid_month) : null,
    last_paid_amount:
      row.last_paid_amount !== null && row.last_paid_amount !== undefined
        ? roundMoney(Number(row.last_paid_amount))
        : null,
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export function normalizeRemoteInstallment(
  row: Record<string, unknown>,
): InstallmentRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    monthly_amount: roundMoney(Number(row.monthly_amount ?? 0)),
    total_installments: Math.max(1, Math.round(Number(row.total_installments ?? 1))),
    paid_installments: Math.max(0, Math.round(Number(row.paid_installments ?? 0))),
    due_day: Math.round(Number(row.due_day ?? 1)),
    category_id: String(row.category_id),
    note: String(row.note ?? ''),
    last_paid_month: row.last_paid_month ? String(row.last_paid_month) : null,
    updated_at: String(row.updated_at),
    deleted: Boolean(row.deleted),
  }
}

export async function enqueueSyncChange(
  table: SyncTableName,
  recordId: string,
): Promise<void> {
  await db.sync_queue.put({
    key: `${table}:${recordId}`,
    table_name: table,
    record_id: recordId,
    queued_at: new Date().toISOString(),
  })
}

async function migrateLocalRecordsToUser(userId: string): Promise<void> {
  const now = new Date().toISOString()

  const [
    localCats,
    localAccs,
    localTxs,
    localShifts,
    localBudgets,
    localRecurring,
    localGoals,
    localSpends,
    localFixed,
    localInstallments,
  ] = await Promise.all([
    db.categories.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.accounts.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.transactions.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.grab_shifts.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.budgets.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.recurring.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.goals.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.allocation_spends.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.fixed_expenses.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.installments.where('user_id').equals(LOCAL_USER_ID).toArray(),
  ])

  if (
    localCats.length === 0 &&
    localAccs.length === 0 &&
    localTxs.length === 0 &&
    localShifts.length === 0 &&
    localBudgets.length === 0 &&
    localRecurring.length === 0 &&
    localGoals.length === 0 &&
    localSpends.length === 0 &&
    localFixed.length === 0 &&
    localInstallments.length === 0
  ) {
    return
  }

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
      const adopt = async <T extends { id: string; user_id: string; updated_at: string }>(
        table: { bulkPut: (rows: T[]) => Promise<unknown> },
        tableName: SyncTableName,
        rows: T[],
      ) => {
        if (rows.length === 0) return
        const updated = rows.map((r) => ({
          ...r,
          user_id: userId,
          updated_at: now,
        }))
        await table.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((r) => ({
            key: `${tableName}:${r.id}`,
            table_name: tableName,
            record_id: r.id,
            queued_at: now,
          })),
        )
      }

      await adopt(db.categories, 'categories', localCats)
      await adopt(db.accounts, 'accounts', localAccs)
      await adopt(db.transactions, 'transactions', localTxs)
      await adopt(db.grab_shifts, 'grab_shifts', localShifts)
      await adopt(db.budgets, 'budgets', localBudgets)
      await adopt(db.recurring, 'recurring', localRecurring)
      await adopt(db.goals, 'goals', localGoals)
      await adopt(db.allocation_spends, 'allocation_spends', localSpends)
      await adopt(db.fixed_expenses, 'fixed_expenses', localFixed)
      await adopt(db.installments, 'installments', localInstallments)
    },
  )
}

async function ensureRemoteParentCategories(
  categoryIds: string[],
  userId: string,
): Promise<void> {
  if (!supabase || categoryIds.length === 0) return
  const uniqueIds = Array.from(new Set(categoryIds))
  const parentCats = (await db.categories.bulkGet(uniqueIds)).filter(
    (r): r is CategoryRecord => Boolean(r),
  )
  if (parentCats.length === 0) return
  const { error } = await supabase
    .from('categories')
    .upsert(
      parentCats.map((c) => ({ ...c, user_id: userId })),
      { onConflict: 'id' },
    )
  if (error) throw error
}

async function ensureRemoteParentAccounts(
  accountIds: string[],
  userId: string,
): Promise<void> {
  if (!supabase || accountIds.length === 0) return
  const uniqueIds = Array.from(new Set(accountIds))
  const parentAccs = (await db.accounts.bulkGet(uniqueIds)).filter(
    (r): r is AccountRecord => Boolean(r),
  )
  if (parentAccs.length === 0) return
  const { error } = await supabase
    .from('accounts')
    .upsert(
      parentAccs.map((a) => ({
        ...a,
        user_id: userId,
        initial_balance: roundMoney(a.initial_balance),
      })),
      { onConflict: 'id' },
    )
  if (error) throw error
}

let activeSyncPromise: Promise<void> | null = null
let syncQueuedAgain = false

export function requestBackgroundSync(): void {
  const { user, isOnline } = useAppStore.getState()
  if (!user || !isOnline || !isSupabaseConfigured) return
  void syncWithSupabase(user.id)
}

export async function syncWithSupabase(userId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return
  const store = useAppStore.getState()
  if (!store.isOnline) {
    store.setSyncStatus('offline')
    return
  }

  if (activeSyncPromise) {
    syncQueuedAgain = true
    return activeSyncPromise
  }

  activeSyncPromise = (async () => {
    try {
      store.setSyncStatus('pending')

      await migrateLocalRecordsToUser(userId)

      const queueItems = await db.sync_queue.toArray()
      const idsFor = (table: SyncTableName) =>
        queueItems.filter((q) => q.table_name === table).map((q) => q.record_id)
      const keysFor = (table: SyncTableName) =>
        queueItems.filter((q) => q.table_name === table).map((q) => q.key)

      const succeededQueueKeys: string[] = []
      const missingTables = new Set<SyncTableName>()

      const upsertInBatches = async (
        tableName: SyncTableName,
        payload: Record<string, unknown>[],
      ): Promise<boolean> => {
        for (let i = 0; i < payload.length; i += SYNC_UPSERT_BATCH_SIZE) {
          const chunk = payload.slice(i, i + SYNC_UPSERT_BATCH_SIZE)
          const { error } = await supabase!
            .from(tableName)
            .upsert(chunk, { onConflict: 'id' })
          if (error) {
            if (
              OPTIONAL_EXTENDED_TABLES.has(tableName) &&
              isMissingRelationError(error)
            ) {
              missingTables.add(tableName)
              return false
            }
            if (isMissingRelationError(error)) {
              throw new Error(
                `ตาราง ${tableName} ยังไม่ได้สร้างใน Supabase กรุณารัน supabase/schema.sql ใน SQL Editor แล้วกด Reload schema cache`,
              )
            }
            throw new Error(formatSyncError(error, `อัปโหลดตาราง ${tableName}`))
          }
        }
        return true
      }

      const catIds = idsFor('categories')
      const accIds = idsFor('accounts')
      const txIds = idsFor('transactions')
      const budgetIds = idsFor('budgets')
      const recurringIds = idsFor('recurring')
      const shiftIds = idsFor('grab_shifts')
      const goalIds = idsFor('goals')
      const spendIds = idsFor('allocation_spends')
      const fixedIds = idsFor('fixed_expenses')
      const installmentIds = idsFor('installments')

      if (catIds.length > 0) {
        const rows = (await db.categories.bulkGet(catIds)).filter(
          (r): r is CategoryRecord => Boolean(r),
        )
        if (
          rows.length === 0 ||
          (await upsertInBatches(
            'categories',
            rows.map((r) => ({ ...r, user_id: userId })),
          ))
        ) {
          succeededQueueKeys.push(...keysFor('categories'))
        }
      }

      if (accIds.length > 0) {
        const rows = (await db.accounts.bulkGet(accIds)).filter(
          (r): r is AccountRecord => Boolean(r),
        )
        if (
          rows.length === 0 ||
          (await upsertInBatches(
            'accounts',
            rows.map((r) => ({
              ...r,
              user_id: userId,
              initial_balance: roundMoney(r.initial_balance),
            })),
          ))
        ) {
          succeededQueueKeys.push(...keysFor('accounts'))
        }
      }

      if (txIds.length > 0) {
        const rows = (await db.transactions.bulkGet(txIds)).filter(
          (r): r is TransactionRecord => Boolean(r),
        )
        if (rows.length === 0) {
          succeededQueueKeys.push(...keysFor('transactions'))
        } else {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          await ensureRemoteParentAccounts(
            rows
              .map((r) => r.account_id)
              .filter((id): id is string => Boolean(id)),
            userId,
          )
          if (
            await upsertInBatches(
              'transactions',
              rows.map((r) => ({
                ...r,
                user_id: userId,
                account_id: r.account_id ?? null,
                amount: roundMoney(r.amount),
              })),
            )
          ) {
            succeededQueueKeys.push(...keysFor('transactions'))
          }
        }
      }

      if (budgetIds.length > 0) {
        const rows = (await db.budgets.bulkGet(budgetIds)).filter(
          (r): r is BudgetRecord => Boolean(r),
        )
        if (rows.length === 0) {
          succeededQueueKeys.push(...keysFor('budgets'))
        } else {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          if (
            await upsertInBatches(
              'budgets',
              rows.map((r) => ({
                ...r,
                user_id: userId,
                limit_amount: roundMoney(r.limit_amount),
              })),
            )
          ) {
            succeededQueueKeys.push(...keysFor('budgets'))
          }
        }
      }

      if (recurringIds.length > 0) {
        const rows = (await db.recurring.bulkGet(recurringIds)).filter(
          (r): r is RecurringRecord => Boolean(r),
        )
        if (rows.length === 0) {
          succeededQueueKeys.push(...keysFor('recurring'))
        } else {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          if (
            await upsertInBatches(
              'recurring',
              rows.map((r) => ({
                ...r,
                user_id: userId,
                amount: roundMoney(r.amount),
                day_of_month: Math.round(r.day_of_month),
              })),
            )
          ) {
            succeededQueueKeys.push(...keysFor('recurring'))
          }
        }
      }

      if (spendIds.length > 0) {
        const rows = (await db.allocation_spends.bulkGet(spendIds)).filter(
          (r): r is AllocationSpendRecord => Boolean(r),
        )
        if (rows.length === 0) {
          succeededQueueKeys.push(...keysFor('allocation_spends'))
        } else {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          if (
            await upsertInBatches(
              'allocation_spends',
              rows.map((r) => ({
                ...r,
                user_id: userId,
                amount: roundMoney(r.amount),
              })),
            )
          ) {
            succeededQueueKeys.push(...keysFor('allocation_spends'))
          }
        }
      }

      if (fixedIds.length > 0) {
        const rows = (await db.fixed_expenses.bulkGet(fixedIds)).filter(
          (r): r is FixedExpenseRecord => Boolean(r),
        )
        if (rows.length === 0) {
          succeededQueueKeys.push(...keysFor('fixed_expenses'))
        } else {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          if (
            await upsertInBatches(
              'fixed_expenses',
              rows.map((r) => ({
                ...r,
                user_id: userId,
                amount: roundMoney(r.amount),
                due_day: Math.round(r.due_day),
                last_paid_amount:
                  r.last_paid_amount !== null
                    ? roundMoney(r.last_paid_amount)
                    : null,
              })),
            )
          ) {
            succeededQueueKeys.push(...keysFor('fixed_expenses'))
          }
        }
      }

      if (installmentIds.length > 0) {
        const rows = (await db.installments.bulkGet(installmentIds)).filter(
          (r): r is InstallmentRecord => Boolean(r),
        )
        if (rows.length === 0) {
          succeededQueueKeys.push(...keysFor('installments'))
        } else {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          if (
            await upsertInBatches(
              'installments',
              rows.map((r) => ({
                ...r,
                user_id: userId,
                monthly_amount: roundMoney(r.monthly_amount),
                total_installments: Math.round(r.total_installments),
                paid_installments: Math.round(r.paid_installments),
                due_day: Math.round(r.due_day),
              })),
            )
          ) {
            succeededQueueKeys.push(...keysFor('installments'))
          }
        }
      }

      if (shiftIds.length > 0) {
        const rows = (await db.grab_shifts.bulkGet(shiftIds)).filter(
          (r): r is GrabShiftRecord => Boolean(r),
        )
        if (
          rows.length === 0 ||
          (await upsertInBatches(
            'grab_shifts',
            rows.map((r) => ({
              ...r,
              user_id: userId,
              fare: roundMoney(r.fare),
              tip: roundMoney(r.tip),
              bonus: roundMoney(r.bonus),
              trips: Math.round(r.trips),
              hours: roundMoney(r.hours),
              fuel_cost: roundMoney(r.fuel_cost),
              other_cost: roundMoney(r.other_cost),
            })),
          ))
        ) {
          succeededQueueKeys.push(...keysFor('grab_shifts'))
        }
      }

      if (goalIds.length > 0) {
        const rows = (await db.goals.bulkGet(goalIds)).filter(
          (r): r is GoalRecord => Boolean(r),
        )
        if (
          rows.length === 0 ||
          (await upsertInBatches(
            'goals',
            rows.map((r) => ({
              ...r,
              user_id: userId,
              target_amount: roundMoney(r.target_amount),
              saved_amount: roundMoney(r.saved_amount),
              deadline: r.deadline ?? null,
            })),
          ))
        ) {
          succeededQueueKeys.push(...keysFor('goals'))
        }
      }

      // 2. Pull the complete remote table in pages.
      // A full merge avoids stale timestamp gaps and missing rows in large databases.
      const pullTable = async (tableName: SyncTableName) => {
        const allRows: Record<string, unknown>[] = []
        for (let from = 0; ; from += SYNC_PAGE_SIZE) {
          const to = from + SYNC_PAGE_SIZE - 1
          const { data, error } = await supabase!
            .from(tableName)
            .select('*')
            .eq('user_id', userId)
            .order('updated_at', { ascending: true })
            .range(from, to)
          if (error) {
            if (isMissingRelationError(error)) {
              if (OPTIONAL_EXTENDED_TABLES.has(tableName)) {
                missingTables.add(tableName)
                return []
              }
              throw new Error(
                `ตาราง ${tableName} ยังไม่ได้สร้างใน Supabase กรุณารัน supabase/schema.sql ใน SQL Editor แล้วกด Reload schema cache`,
              )
            }
            throw new Error(formatSyncError(error, `ดึงข้อมูลตาราง ${tableName}`))
          }
          const rows = (data ?? []) as Record<string, unknown>[]
          allRows.push(...rows)
          if (rows.length < SYNC_PAGE_SIZE) break
        }
        return allRows
      }

      const [
        catData,
        accData,
        txData,
        shiftData,
        budgetData,
        recurringData,
        goalData,
        spendData,
        fixedData,
        installmentData,
      ] = await Promise.all([
        pullTable('categories'),
        pullTable('accounts'),
        pullTable('transactions'),
        pullTable('grab_shifts'),
        pullTable('budgets'),
        pullTable('recurring'),
        pullTable('goals'),
        pullTable('allocation_spends'),
        pullTable('fixed_expenses'),
        pullTable('installments'),
      ])

      const [
        localCats,
        localAccs,
        localTxs,
        localShifts,
        localBudgets,
        localRecurring,
        localGoals,
        localSpends,
        localFixed,
        localInstallments,
      ] = await Promise.all([
        db.categories.toArray(),
        db.accounts.toArray(),
        db.transactions.toArray(),
        db.grab_shifts.toArray(),
        db.budgets.toArray(),
        db.recurring.toArray(),
        db.goals.toArray(),
        db.allocation_spends.toArray(),
        db.fixed_expenses.toArray(),
        db.installments.toArray(),
      ])

      const catWinners = resolveMergeWinners(
        localCats,
        catData.map(normalizeRemoteCategory),
      )
      const accWinners = resolveMergeWinners(
        localAccs,
        accData.map(normalizeRemoteAccount),
      )
      const txWinners = resolveMergeWinners(
        localTxs,
        txData.map(normalizeRemoteTransaction),
      )
      const shiftWinners = resolveMergeWinners(
        localShifts,
        shiftData.map(normalizeRemoteGrabShift),
      )
      const budgetWinners = resolveMergeWinners(
        localBudgets,
        budgetData.map(normalizeRemoteBudget),
      )
      const recurringWinners = resolveMergeWinners(
        localRecurring,
        recurringData.map(normalizeRemoteRecurring),
      )
      const goalWinners = resolveMergeWinners(
        localGoals,
        goalData.map(normalizeRemoteGoal),
      )
      const spendWinners = resolveMergeWinners(
        localSpends,
        spendData.map(normalizeRemoteAllocationSpend),
      )
      const fixedWinners = resolveMergeWinners(
        localFixed,
        fixedData.map(normalizeRemoteFixedExpense),
      )
      const installmentWinners = resolveMergeWinners(
        localInstallments,
        installmentData.map(normalizeRemoteInstallment),
      )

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
        ],
        async () => {
          if (catWinners.length > 0) await db.categories.bulkPut(catWinners)
          if (accWinners.length > 0) await db.accounts.bulkPut(accWinners)
          if (txWinners.length > 0) await db.transactions.bulkPut(txWinners)
          if (shiftWinners.length > 0) {
            await db.grab_shifts.bulkPut(shiftWinners)
          }
          if (budgetWinners.length > 0) {
            await db.budgets.bulkPut(budgetWinners)
          }
          if (recurringWinners.length > 0) {
            await db.recurring.bulkPut(recurringWinners)
          }
          if (goalWinners.length > 0) await db.goals.bulkPut(goalWinners)
          if (spendWinners.length > 0) {
            await db.allocation_spends.bulkPut(spendWinners)
          }
          if (fixedWinners.length > 0) {
            await db.fixed_expenses.bulkPut(fixedWinners)
          }
          if (installmentWinners.length > 0) {
            await db.installments.bulkPut(installmentWinners)
          }
        },
      )

      // Queue entries are removed for all tables that completed sync.
      if (succeededQueueKeys.length > 0) {
        await db.sync_queue.bulkDelete(succeededQueueKeys)
      }

      const seeded = await ensureDefaultCategories(userId, true)
      if (seeded) {
        syncQueuedAgain = true
      }

      const syncedNow = new Date().toISOString()
      setLastSyncTimestamp(userId, syncedNow)
      useAppStore.getState().setLastSyncedAt(syncedNow)

      if (missingTables.size > 0) {
        const list = Array.from(missingTables).join(', ')
        useAppStore
          .getState()
          .setSyncStatus(
            'error',
            `ซิงค์ข้อมูลหลักแล้ว แต่ตารางเสริม (${list}) ยังไม่มีใน Supabase กรุณารัน supabase/sync_tables_migration.sql ใน SQL Editor`,
          )
      } else {
        useAppStore.getState().setSyncStatus('synced')
      }
    } catch (err) {
      const message = formatSyncError(err)
      useAppStore.getState().setSyncStatus('error', message)
    } finally {
      activeSyncPromise = null
      if (syncQueuedAgain) {
        syncQueuedAgain = false
        void syncWithSupabase(userId)
      }
    }
  })()

  return activeSyncPromise
}

export async function clearLocalDatabase(): Promise<void> {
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
      await db.categories.clear()
      await db.accounts.clear()
      await db.transactions.clear()
      await db.grab_shifts.clear()
      await db.budgets.clear()
      await db.recurring.clear()
      await db.goals.clear()
      await db.allocation_spends.clear()
      await db.fixed_expenses.clear()
      await db.installments.clear()
      await db.sync_queue.clear()
    },
  )
}

export function isMissingRelationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as Record<string, unknown>
  if (record.code === 'PGRST205' || record.code === '42P01') return true
  const msg = typeof record.message === 'string' ? record.message.toLowerCase() : ''
  return (
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  )
}
