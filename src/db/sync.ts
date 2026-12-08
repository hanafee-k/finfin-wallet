import {
  db,
  type AccountRecord,
  type BudgetRecord,
  type CategoryRecord,
  type GoalRecord,
  type GrabShiftRecord,
  type RecurringRecord,
  type SyncTableName,
  type TransactionRecord,
} from './index'
import { ensureDefaultCategories, LOCAL_USER_ID } from './seed'
import { roundMoney } from '../lib/format'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useAppStore } from '../store/useAppStore'

const LAST_SYNC_STORAGE_PREFIX = 'finfin_last_sync_'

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
  ] = await Promise.all([
    db.categories.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.accounts.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.transactions.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.grab_shifts.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.budgets.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.recurring.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.goals.where('user_id').equals(LOCAL_USER_ID).toArray(),
  ])

  if (
    localCats.length === 0 &&
    localAccs.length === 0 &&
    localTxs.length === 0 &&
    localShifts.length === 0 &&
    localBudgets.length === 0 &&
    localRecurring.length === 0 &&
    localGoals.length === 0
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
      db.sync_queue,
    ],
    async () => {
      if (localCats.length > 0) {
        const updated = localCats.map((c) => ({
          ...c,
          user_id: userId,
          updated_at: now,
        }))
        await db.categories.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((c) => ({
            key: `categories:${c.id}`,
            table_name: 'categories' as const,
            record_id: c.id,
            queued_at: now,
          })),
        )
      }
      if (localAccs.length > 0) {
        const updated = localAccs.map((a) => ({
          ...a,
          user_id: userId,
          updated_at: now,
        }))
        await db.accounts.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((a) => ({
            key: `accounts:${a.id}`,
            table_name: 'accounts' as const,
            record_id: a.id,
            queued_at: now,
          })),
        )
      }
      if (localTxs.length > 0) {
        const updated = localTxs.map((t) => ({
          ...t,
          user_id: userId,
          updated_at: now,
        }))
        await db.transactions.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((t) => ({
            key: `transactions:${t.id}`,
            table_name: 'transactions' as const,
            record_id: t.id,
            queued_at: now,
          })),
        )
      }
      if (localShifts.length > 0) {
        const updated = localShifts.map((g) => ({
          ...g,
          user_id: userId,
          updated_at: now,
        }))
        await db.grab_shifts.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((g) => ({
            key: `grab_shifts:${g.id}`,
            table_name: 'grab_shifts' as const,
            record_id: g.id,
            queued_at: now,
          })),
        )
      }
      if (localBudgets.length > 0) {
        const updated = localBudgets.map((b) => ({
          ...b,
          user_id: userId,
          updated_at: now,
        }))
        await db.budgets.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((b) => ({
            key: `budgets:${b.id}`,
            table_name: 'budgets' as const,
            record_id: b.id,
            queued_at: now,
          })),
        )
      }
      if (localRecurring.length > 0) {
        const updated = localRecurring.map((r) => ({
          ...r,
          user_id: userId,
          updated_at: now,
        }))
        await db.recurring.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((r) => ({
            key: `recurring:${r.id}`,
            table_name: 'recurring' as const,
            record_id: r.id,
            queued_at: now,
          })),
        )
      }
      if (localGoals.length > 0) {
        const updated = localGoals.map((g) => ({
          ...g,
          user_id: userId,
          updated_at: now,
        }))
        await db.goals.bulkPut(updated)
        await db.sync_queue.bulkPut(
          updated.map((g) => ({
            key: `goals:${g.id}`,
            table_name: 'goals' as const,
            record_id: g.id,
            queued_at: now,
          })),
        )
      }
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

      // 1. Push queued local changes in foreign-key order:
      // categories & accounts -> transactions -> budgets -> recurring -> grab_shifts -> goals
      const queueItems = await db.sync_queue.toArray()
      const idsFor = (table: SyncTableName) =>
        queueItems.filter((q) => q.table_name === table).map((q) => q.record_id)

      const catIds = idsFor('categories')
      const accIds = idsFor('accounts')
      const txIds = idsFor('transactions')
      const budgetIds = idsFor('budgets')
      const recurringIds = idsFor('recurring')
      const shiftIds = idsFor('grab_shifts')
      const goalIds = idsFor('goals')

      if (catIds.length > 0) {
        const rows = (await db.categories.bulkGet(catIds)).filter(
          (r): r is CategoryRecord => Boolean(r),
        )
        if (rows.length > 0) {
          const { error } = await supabase
            .from('categories')
            .upsert(
              rows.map((r) => ({ ...r, user_id: userId })),
              { onConflict: 'id' },
            )
          if (error) throw error
        }
      }

      if (accIds.length > 0) {
        const rows = (await db.accounts.bulkGet(accIds)).filter(
          (r): r is AccountRecord => Boolean(r),
        )
        if (rows.length > 0) {
          const { error } = await supabase.from('accounts').upsert(
            rows.map((r) => ({
              ...r,
              user_id: userId,
              initial_balance: roundMoney(r.initial_balance),
            })),
            { onConflict: 'id' },
          )
          if (error) throw error
        }
      }

      if (txIds.length > 0) {
        const rows = (await db.transactions.bulkGet(txIds)).filter(
          (r): r is TransactionRecord => Boolean(r),
        )
        if (rows.length > 0) {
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
          const { error } = await supabase.from('transactions').upsert(
            rows.map((r) => ({
              ...r,
              user_id: userId,
              account_id: r.account_id ?? null,
              amount: roundMoney(r.amount),
            })),
            { onConflict: 'id' },
          )
          if (error) throw error
        }
      }

      if (budgetIds.length > 0) {
        const rows = (await db.budgets.bulkGet(budgetIds)).filter(
          (r): r is BudgetRecord => Boolean(r),
        )
        if (rows.length > 0) {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          const { error } = await supabase.from('budgets').upsert(
            rows.map((r) => ({
              ...r,
              user_id: userId,
              limit_amount: roundMoney(r.limit_amount),
            })),
            { onConflict: 'id' },
          )
          if (error) throw error
        }
      }

      if (recurringIds.length > 0) {
        const rows = (await db.recurring.bulkGet(recurringIds)).filter(
          (r): r is RecurringRecord => Boolean(r),
        )
        if (rows.length > 0) {
          await ensureRemoteParentCategories(
            rows.map((r) => r.category_id),
            userId,
          )
          const { error } = await supabase.from('recurring').upsert(
            rows.map((r) => ({
              ...r,
              user_id: userId,
              amount: roundMoney(r.amount),
              day_of_month: Math.round(r.day_of_month),
            })),
            { onConflict: 'id' },
          )
          if (error) throw error
        }
      }

      if (shiftIds.length > 0) {
        const rows = (await db.grab_shifts.bulkGet(shiftIds)).filter(
          (r): r is GrabShiftRecord => Boolean(r),
        )
        if (rows.length > 0) {
          const { error } = await supabase.from('grab_shifts').upsert(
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
            { onConflict: 'id' },
          )
          if (error) throw error
        }
      }

      if (goalIds.length > 0) {
        const rows = (await db.goals.bulkGet(goalIds)).filter(
          (r): r is GoalRecord => Boolean(r),
        )
        if (rows.length > 0) {
          const { error } = await supabase.from('goals').upsert(
            rows.map((r) => ({
              ...r,
              user_id: userId,
              target_amount: roundMoney(r.target_amount),
              saved_amount: roundMoney(r.saved_amount),
              deadline: r.deadline ?? null,
            })),
            { onConflict: 'id' },
          )
          if (error) throw error
        }
      }

      if (queueItems.length > 0) {
        await db.sync_queue.bulkDelete(queueItems.map((q) => q.key))
      }

      // 2. Pull remote changes since last sync (or all rows on first sync)
      const since = getLastSyncTimestamp(userId)

      let catQuery = supabase
        .from('categories')
        .select('*')
        .eq('user_id', userId)
      let accQuery = supabase.from('accounts').select('*').eq('user_id', userId)
      let txQuery = supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
      let shiftQuery = supabase
        .from('grab_shifts')
        .select('*')
        .eq('user_id', userId)
      let budgetQuery = supabase
        .from('budgets')
        .select('*')
        .eq('user_id', userId)
      let recurringQuery = supabase
        .from('recurring')
        .select('*')
        .eq('user_id', userId)
      let goalQuery = supabase.from('goals').select('*').eq('user_id', userId)

      if (since) {
        catQuery = catQuery.gte('updated_at', since)
        accQuery = accQuery.gte('updated_at', since)
        txQuery = txQuery.gte('updated_at', since)
        shiftQuery = shiftQuery.gte('updated_at', since)
        budgetQuery = budgetQuery.gte('updated_at', since)
        recurringQuery = recurringQuery.gte('updated_at', since)
        goalQuery = goalQuery.gte('updated_at', since)
      }

      const [
        catRes,
        accRes,
        txRes,
        shiftRes,
        budgetRes,
        recurringRes,
        goalRes,
      ] = await Promise.all([
        catQuery,
        accQuery,
        txQuery,
        shiftQuery,
        budgetQuery,
        recurringQuery,
        goalQuery,
      ])

      if (catRes.error) throw catRes.error
      if (accRes.error) throw accRes.error
      if (txRes.error) throw txRes.error
      if (shiftRes.error) throw shiftRes.error
      if (budgetRes.error) throw budgetRes.error
      if (recurringRes.error) throw recurringRes.error
      if (goalRes.error) throw goalRes.error

      const remoteCats = (catRes.data ?? []).map(normalizeRemoteCategory)
      const remoteAccs = (accRes.data ?? []).map(normalizeRemoteAccount)
      const remoteTxs = (txRes.data ?? []).map(normalizeRemoteTransaction)
      const remoteShifts = (shiftRes.data ?? []).map(normalizeRemoteGrabShift)
      const remoteBudgets = (budgetRes.data ?? []).map(normalizeRemoteBudget)
      const remoteRecurring = (recurringRes.data ?? []).map(
        normalizeRemoteRecurring,
      )
      const remoteGoals = (goalRes.data ?? []).map(normalizeRemoteGoal)

      const [
        localCats,
        localAccs,
        localTxs,
        localShifts,
        localBudgets,
        localRecurring,
        localGoals,
      ] = await Promise.all([
        db.categories.toArray(),
        db.accounts.toArray(),
        db.transactions.toArray(),
        db.grab_shifts.toArray(),
        db.budgets.toArray(),
        db.recurring.toArray(),
        db.goals.toArray(),
      ])

      const catWinners = resolveMergeWinners(localCats, remoteCats)
      const accWinners = resolveMergeWinners(localAccs, remoteAccs)
      const txWinners = resolveMergeWinners(localTxs, remoteTxs)
      const shiftWinners = resolveMergeWinners(localShifts, remoteShifts)
      const budgetWinners = resolveMergeWinners(localBudgets, remoteBudgets)
      const recurringWinners = resolveMergeWinners(
        localRecurring,
        remoteRecurring,
      )
      const goalWinners = resolveMergeWinners(localGoals, remoteGoals)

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
        },
      )

      // 3. If brand new user has zero categories after initial pull, seed defaults & push
      const seeded = await ensureDefaultCategories(userId, true)
      if (seeded) {
        syncQueuedAgain = true
      }

      const syncedNow = new Date().toISOString()
      setLastSyncTimestamp(userId, syncedNow)
      useAppStore.getState().setLastSyncedAt(syncedNow)
      useAppStore.getState().setSyncStatus('synced')
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'ไม่สามารถซิงค์ข้อมูลได้'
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
      await db.sync_queue.clear()
    },
  )
}
