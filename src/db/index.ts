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

export type AccountType = 'cash' | 'bank' | 'ewallet'

export interface AccountRecord {
  id: string
  user_id: string
  name: string
  type: AccountType
  initial_balance: number
  updated_at: string
  deleted: boolean
}

export interface TransactionRecord {
  id: string
  user_id: string
  category_id: string
  account_id?: string | null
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

export interface BudgetRecord {
  id: string
  user_id: string
  category_id: string
  month: string
  limit_amount: number
  updated_at: string
  deleted: boolean
}

export interface RecurringRecord {
  id: string
  user_id: string
  category_id: string
  amount: number
  day_of_month: number
  note: string
  active: boolean
  updated_at: string
  deleted: boolean
}

export interface GoalRecord {
  id: string
  user_id: string
  name: string
  target_amount: number
  saved_amount: number
  deadline: string | null
  updated_at: string
  deleted: boolean
}

export type AllocationSpendSource = 'manual' | 'fixed_expense' | 'installment'

export interface AllocationSpendRecord {
  id: string
  user_id: string
  category_id: string
  amount: number
  date: string
  note: string
  source_type: AllocationSpendSource
  source_id: string | null
  updated_at: string
  deleted: boolean
}

export interface FixedExpenseRecord {
  id: string
  user_id: string
  name: string
  preset_type: string
  amount: number
  due_day: number
  category_id: string
  note: string
  last_paid_month: string | null
  last_paid_amount: number | null
  updated_at: string
  deleted: boolean
}

export interface InstallmentRecord {
  id: string
  user_id: string
  name: string
  monthly_amount: number
  total_installments: number
  paid_installments: number
  due_day: number
  category_id: string
  note: string
  last_paid_month: string | null
  updated_at: string
  deleted: boolean
}

export type SyncTableName =
  | 'categories'
  | 'accounts'
  | 'transactions'
  | 'grab_shifts'
  | 'budgets'
  | 'recurring'
  | 'goals'
  | 'allocation_spends'
  | 'fixed_expenses'
  | 'installments'

export interface SyncQueueItem {
  key: string
  table_name: SyncTableName
  record_id: string
  queued_at: string
}

class WalletDatabase extends Dexie {
  categories!: Table<CategoryRecord, string>
  accounts!: Table<AccountRecord, string>
  transactions!: Table<TransactionRecord, string>
  grab_shifts!: Table<GrabShiftRecord, string>
  budgets!: Table<BudgetRecord, string>
  recurring!: Table<RecurringRecord, string>
  goals!: Table<GoalRecord, string>
  allocation_spends!: Table<AllocationSpendRecord, string>
  fixed_expenses!: Table<FixedExpenseRecord, string>
  installments!: Table<InstallmentRecord, string>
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
    this.version(3).stores({
      categories: 'id, user_id, type, is_archived, updated_at, deleted',
      transactions: 'id, user_id, category_id, type, date, updated_at, deleted',
      grab_shifts: 'id, user_id, date, updated_at, deleted',
      budgets: 'id, user_id, category_id, month, updated_at, deleted',
      recurring: 'id, user_id, category_id, active, updated_at, deleted',
      sync_queue: 'key, table_name, record_id, queued_at',
    })
    this.version(4).stores({
      categories: 'id, user_id, type, is_archived, updated_at, deleted',
      accounts: 'id, user_id, type, updated_at, deleted',
      transactions:
        'id, user_id, category_id, account_id, type, date, updated_at, deleted',
      grab_shifts: 'id, user_id, date, updated_at, deleted',
      budgets: 'id, user_id, category_id, month, updated_at, deleted',
      recurring: 'id, user_id, category_id, active, updated_at, deleted',
      goals: 'id, user_id, deadline, updated_at, deleted',
      sync_queue: 'key, table_name, record_id, queued_at',
    })
    this.version(5).stores({
      categories: 'id, user_id, type, is_archived, updated_at, deleted',
      accounts: 'id, user_id, type, updated_at, deleted',
      transactions:
        'id, user_id, category_id, account_id, type, date, updated_at, deleted',
      grab_shifts: 'id, user_id, date, updated_at, deleted',
      budgets: 'id, user_id, category_id, month, updated_at, deleted',
      recurring: 'id, user_id, category_id, active, updated_at, deleted',
      goals: 'id, user_id, deadline, updated_at, deleted',
      allocation_spends:
        'id, user_id, category_id, date, source_type, source_id, updated_at, deleted',
      fixed_expenses:
        'id, user_id, category_id, due_day, last_paid_month, updated_at, deleted',
      installments:
        'id, user_id, category_id, due_day, updated_at, deleted',
      sync_queue: 'key, table_name, record_id, queued_at',
    })
  }
}

export const db = new WalletDatabase()
