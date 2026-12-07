import Dexie, { type Table } from 'dexie'

export interface CategoryRecord {
  id: string
  user_id: string
  name: string
  type: 'income' | 'expense'
  color: string
  is_archived: boolean
  updated_at: string
  deleted: boolean
}

export interface TransactionRecord {
  id: string
  user_id: string
  category_id: string
  type: 'income' | 'expense'
  amount: number
  date: string
  note: string
  updated_at: string
  deleted: boolean
}

export interface GrabShiftRecord {
  id: string
  user_id: string
  date: string
  fare: number
  tip: number
  bonus: number
  trips: number
  hours: number
  fuel_cost: number
  other_cost: number
  note: string
  updated_at: string
  deleted: boolean
}

export type SyncTableName = 'categories' | 'transactions' | 'grab_shifts'

export interface SyncQueueItem {
  key: string
  table_name: SyncTableName
  record_id: string
  queued_at: string
}

class WalletDatabase extends Dexie {
  categories!: Table<CategoryRecord, string>
  transactions!: Table<TransactionRecord, string>
  grab_shifts!: Table<GrabShiftRecord, string>
  sync_queue!: Table<SyncQueueItem, string>

  constructor() {
    super('finfin-wallet-db')
    this.version(1).stores({
      categories: 'id, user_id, type, is_archived, updated_at, deleted',
      transactions: 'id, user_id, category_id, type, date, updated_at, deleted',
      grab_shifts: 'id, user_id, date, updated_at, deleted',
    })
    this.version(2).stores({
      categories: 'id, user_id, type, is_archived, updated_at, deleted',
      transactions: 'id, user_id, category_id, type, date, updated_at, deleted',
      grab_shifts: 'id, user_id, date, updated_at, deleted',
      sync_queue: 'key, table_name, record_id, queued_at',
    })
  }
}

export const db = new WalletDatabase()
