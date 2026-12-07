import {
  db,
  type CategoryRecord,
  type GrabShiftRecord,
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

export function normalizeRemoteTransaction(
  row: Record<string, unknown>,
): TransactionRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    category_id: String(row.category_id),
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

  const [localCats, localTxs, localShifts] = await Promise.all([
    db.categories.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.transactions.where('user_id').equals(LOCAL_USER_ID).toArray(),
    db.grab_shifts.where('user_id').equals(LOCAL_USER_ID).toArray(),
  ])

  if (
    localCats.length === 0 &&
    localTxs.length === 0 &&
    localShifts.length === 0
  ) {
    return
  }

  await db.transaction(
    'rw',
    db.categories,
    db.transactions,
    db.grab_shifts,
    db.sync_queue,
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
    },
  )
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

      // 1. Push queued local changes in foreign-key order: categories -> transactions -> grab_shifts
      const queueItems = await db.sync_queue.toArray()
      const catIds = queueItems
        .filter((q) => q.table_name === 'categories')
        .map((q) => q.record_id)
      const txIds = queueItems
        .filter((q) => q.table_name === 'transactions')
        .map((q) => q.record_id)
      const shiftIds = queueItems
        .filter((q) => q.table_name === 'grab_shifts')
        .map((q) => q.record_id)

      if (catIds.length > 0) {
        const rows = (await db.categories.bulkGet(catIds)).filter(
          (r): r is CategoryRecord => Boolean(r),
        )
        if (rows.length > 0) {
          const payload = rows.map((r) => ({ ...r, user_id: userId }))
          const { error } = await supabase
            .from('categories')
            .upsert(payload, { onConflict: 'id' })
          if (error) throw error
        }
      }

      if (txIds.length > 0) {
        const rows = (await db.transactions.bulkGet(txIds)).filter(
          (r): r is TransactionRecord => Boolean(r),
        )
        if (rows.length > 0) {
          // Ensure parent categories of queued transactions exist remotely
          const parentCatIds = Array.from(
            new Set(rows.map((r) => r.category_id)),
          )
          const parentCats = (await db.categories.bulkGet(parentCatIds)).filter(
            (r): r is CategoryRecord => Boolean(r),
          )
          if (parentCats.length > 0) {
            const { error: catErr } = await supabase
              .from('categories')
              .upsert(
                parentCats.map((c) => ({ ...c, user_id: userId })),
                { onConflict: 'id' },
              )
            if (catErr) throw catErr
          }

          const payload = rows.map((r) => ({
            ...r,
            user_id: userId,
            amount: roundMoney(r.amount),
          }))
          const { error } = await supabase
            .from('transactions')
            .upsert(payload, { onConflict: 'id' })
          if (error) throw error
        }
      }

      if (shiftIds.length > 0) {
        const rows = (await db.grab_shifts.bulkGet(shiftIds)).filter(
          (r): r is GrabShiftRecord => Boolean(r),
        )
        if (rows.length > 0) {
          const payload = rows.map((r) => ({
            ...r,
            user_id: userId,
            fare: roundMoney(r.fare),
            tip: roundMoney(r.tip),
            bonus: roundMoney(r.bonus),
            trips: Math.round(r.trips),
            hours: roundMoney(r.hours),
            fuel_cost: roundMoney(r.fuel_cost),
            other_cost: roundMoney(r.other_cost),
          }))
          const { error } = await supabase
            .from('grab_shifts')
            .upsert(payload, { onConflict: 'id' })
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
      let txQuery = supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
      let shiftQuery = supabase
        .from('grab_shifts')
        .select('*')
        .eq('user_id', userId)

      if (since) {
        catQuery = catQuery.gte('updated_at', since)
        txQuery = txQuery.gte('updated_at', since)
        shiftQuery = shiftQuery.gte('updated_at', since)
      }

      const [catRes, txRes, shiftRes] = await Promise.all([
        catQuery,
        txQuery,
        shiftQuery,
      ])

      if (catRes.error) throw catRes.error
      if (txRes.error) throw txRes.error
      if (shiftRes.error) throw shiftRes.error

      const remoteCats = (catRes.data ?? []).map(normalizeRemoteCategory)
      const remoteTxs = (txRes.data ?? []).map(normalizeRemoteTransaction)
      const remoteShifts = (shiftRes.data ?? []).map(normalizeRemoteGrabShift)

      const [localCats, localTxs, localShifts] = await Promise.all([
        db.categories.toArray(),
        db.transactions.toArray(),
        db.grab_shifts.toArray(),
      ])

      const catWinners = resolveMergeWinners(localCats, remoteCats)
      const txWinners = resolveMergeWinners(localTxs, remoteTxs)
      const shiftWinners = resolveMergeWinners(localShifts, remoteShifts)

      await db.transaction(
        'rw',
        db.categories,
        db.transactions,
        db.grab_shifts,
        async () => {
          if (catWinners.length > 0) await db.categories.bulkPut(catWinners)
          if (txWinners.length > 0) await db.transactions.bulkPut(txWinners)
          if (shiftWinners.length > 0) {
            await db.grab_shifts.bulkPut(shiftWinners)
          }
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
    db.categories,
    db.transactions,
    db.grab_shifts,
    db.sync_queue,
    async () => {
      await db.categories.clear()
      await db.transactions.clear()
      await db.grab_shifts.clear()
      await db.sync_queue.clear()
    },
  )
}
