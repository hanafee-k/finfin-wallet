import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarClock,
  Pause,
  Pencil,
  Play,
  Trash2,
  X,
} from 'lucide-react'
import {
  db,
  type AccountRecord,
  type BudgetRecord,
  type CategoryRecord,
  type GrabShiftRecord,
  type RecurringRecord,
  type TransactionRecord,
} from '../db'
import {
  addRecurring,
  addTransaction,
  deleteRecurring,
  deleteTransaction,
  postDueRecurringItems,
  updateRecurring,
  updateTransaction,
} from '../db/repository'
import {
  computeBudgetStatuses,
  computeMonthlySummary,
  findDueRecurringItems,
} from '../lib/calculations'
import {
  cn,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthBangkok,
  getTodayBangkokISO,
} from '../lib/format'

export function AddPage() {
  const todayISO = getTodayBangkokISO()
  const currentMonth = getCurrentMonthBangkok()

  const [tab, setTab] = useState<'entry' | 'recurring'>('entry')

  // Transaction form state
  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [accountId, setAccountId] = useState('')
  const [date, setDate] = useState(() => getTodayBangkokISO())
  const [note, setNote] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  // Recurring form state
  const [recCategoryId, setRecCategoryId] = useState('')
  const [recAmount, setRecAmount] = useState('')
  const [recDay, setRecDay] = useState('1')
  const [recNote, setRecNote] = useState('')
  const [editingRecId, setEditingRecId] = useState<string | null>(null)
  const [recError, setRecError] = useState<string | null>(null)
  const [recFeedback, setRecFeedback] = useState<string | null>(null)

  const allCategories = useLiveQuery(
    () => db.categories.filter((c) => !c.deleted).toArray(),
    [],
    [] as CategoryRecord[],
  )
  const allTransactionsWithDeleted = useLiveQuery(
    () => db.transactions.toArray(),
    [],
    [] as TransactionRecord[],
  )
  const transactions = useMemo(
    () => allTransactionsWithDeleted.filter((t) => !t.deleted),
    [allTransactionsWithDeleted],
  )
  const grabShifts = useLiveQuery(
    () => db.grab_shifts.filter((g) => !g.deleted).toArray(),
    [],
    [] as GrabShiftRecord[],
  )
  const budgets = useLiveQuery(
    () => db.budgets.filter((b) => !b.deleted).toArray(),
    [],
    [] as BudgetRecord[],
  )
  const recurringList = useLiveQuery(
    () => db.recurring.filter((r) => !r.deleted).toArray(),
    [],
    [] as RecurringRecord[],
  )
  const accounts = useLiveQuery(
    () => db.accounts.filter((a) => !a.deleted).toArray(),
    [],
    [] as AccountRecord[],
  )

  const selectableCategories = useMemo(
    () =>
      allCategories
        .filter((c) => c.type === type && !c.is_archived)
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [allCategories, type],
  )

  const activeCategories = useMemo(
    () =>
      allCategories
        .filter((c) => !c.is_archived)
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [allCategories],
  )

  const categoryMap = useMemo(
    () => new Map(allCategories.map((c) => [c.id, c])),
    [allCategories],
  )
  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  )

  useEffect(() => {
    if (selectableCategories.length === 0) return
    const exists = selectableCategories.some((c) => c.id === categoryId)
    if (!exists) {
      setCategoryId(selectableCategories[0].id)
    }
  }, [selectableCategories, categoryId])

  useEffect(() => {
    if (activeCategories.length === 0) return
    const exists = activeCategories.some((c) => c.id === recCategoryId)
    if (!exists) {
      const firstExpense = activeCategories.find((c) => c.type === 'expense')
      setRecCategoryId((firstExpense ?? activeCategories[0]).id)
    }
  }, [activeCategories, recCategoryId])

  const monthSummary = useMemo(
    () =>
      computeMonthlySummary(
        currentMonth,
        transactions,
        grabShifts,
        allCategories,
      ),
    [currentMonth, transactions, grabShifts, allCategories],
  )

  const budgetAlerts = useMemo(
    () =>
      computeBudgetStatuses(
        currentMonth,
        budgets,
        transactions,
        allCategories,
      ).filter((b) => b.status === 'warning' || b.status === 'over'),
    [currentMonth, budgets, transactions, allCategories],
  )

  const dueRecurring = useMemo(
    () =>
      findDueRecurringItems(
        recurringList,
        allTransactionsWithDeleted,
        todayISO,
      ),
    [recurringList, allTransactionsWithDeleted, todayISO],
  )

  const recentTransactions = useMemo(
    () =>
      [...transactions].sort((a, b) => {
        const d = b.date.localeCompare(a.date)
        return d !== 0 ? d : b.updated_at.localeCompare(a.updated_at)
      }),
    [transactions],
  )

  function resetForm() {
    setAmount('')
    setNote('')
    setDate(getTodayBangkokISO())
    setEditingId(null)
    setError(null)
  }

  function startEdit(tx: TransactionRecord) {
    setTab('entry')
    setEditingId(tx.id)
    setType(tx.type)
    setAmount(String(tx.amount))
    setCategoryId(tx.category_id)
    setAccountId(tx.account_id ?? '')
    setDate(tx.date)
    setNote(tx.note)
    setError(null)
    setFeedback(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setFeedback(null)
    const parsedAmount = Number(amount)

    try {
      if (editingId) {
        await updateTransaction(editingId, {
          category_id: categoryId,
          account_id: accountId || null,
          type,
          amount: parsedAmount,
          date,
          note,
        })
        setFeedback('แก้ไขรายการเรียบร้อย')
      } else {
        await addTransaction({
          category_id: categoryId,
          account_id: accountId || null,
          type,
          amount: parsedAmount,
          date,
          note,
        })
        setFeedback('บันทึกรายการแล้ว')
      }
      resetForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  async function handleDelete(tx: TransactionRecord) {
    if (!window.confirm('ต้องการลบรายการนี้ใช่ไหม?')) return
    await deleteTransaction(tx.id)
    if (editingId === tx.id) resetForm()
  }

  function resetRecurringForm() {
    setRecAmount('')
    setRecDay('1')
    setRecNote('')
    setEditingRecId(null)
    setRecError(null)
  }

  function startEditRecurring(rec: RecurringRecord) {
    setEditingRecId(rec.id)
    setRecCategoryId(rec.category_id)
    setRecAmount(String(rec.amount))
    setRecDay(String(rec.day_of_month))
    setRecNote(rec.note)
    setRecError(null)
    setRecFeedback(null)
  }

  async function handleRecurringSubmit(e: FormEvent) {
    e.preventDefault()
    setRecError(null)
    setRecFeedback(null)
    try {
      if (editingRecId) {
        await updateRecurring(editingRecId, {
          category_id: recCategoryId,
          amount: Number(recAmount),
          day_of_month: Number(recDay),
          note: recNote,
        })
        setRecFeedback('แก้ไขรายการประจำแล้ว')
      } else {
        await addRecurring({
          category_id: recCategoryId,
          amount: Number(recAmount),
          day_of_month: Number(recDay),
          note: recNote,
        })
        setRecFeedback('เพิ่มรายการประจำแล้ว')
      }
      resetRecurringForm()
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  async function handlePostDueRecurring() {
    const count = await postDueRecurringItems(dueRecurring, allCategories)
    if (count > 0) {
      setFeedback(`บันทึกรายการประจำลงบัญชีแล้ว ${count} รายการ`)
      setRecFeedback(`บันทึกรายการประจำลงบัญชีแล้ว ${count} รายการ`)
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-700 p-4 text-white shadow-sm">
        <div className="flex items-center justify-between text-xs text-emerald-100">
          <span>เงินเหลือเดือน {formatThaiMonth(currentMonth)}</span>
          <Link to="/summary" className="underline">
            ดูสรุป
          </Link>
        </div>
        <p className="mt-1 text-2xl font-bold">
          {formatBaht(monthSummary.balance)}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-emerald-500/40 pt-2.5 text-xs">
          <div>
            <span className="text-emerald-100">รายรับรวม (รวม Grab)</span>
            <p className="font-semibold">
              {formatBaht(monthSummary.totalIncome)}
            </p>
          </div>
          <div>
            <span className="text-emerald-100">รายจ่ายรวม (รวม Grab)</span>
            <p className="font-semibold">
              {formatBaht(monthSummary.totalExpense)}
            </p>
          </div>
        </div>
      </div>

      {budgetAlerts.length > 0 && (
        <Link
          to="/summary?tab=budgets"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 shadow-sm"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              เตือนงบประมาณถึง 80% ({budgetAlerts.length} หมวด)
            </p>
            <p className="mt-0.5 truncate text-[11px] text-amber-800">
              {budgetAlerts
                .map((b) => `${b.categoryName} (${b.percentUsed}%)`)
                .join(' · ')}
            </p>
          </div>
          <span className="shrink-0 font-semibold text-amber-700 underline">
            ดูงบ
          </span>
        </Link>
      )}

      {dueRecurring.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 shadow-sm">
          <div className="flex min-w-0 items-start gap-2">
            <CalendarClock
              className="mt-0.5 h-4 w-4 shrink-0 text-blue-600"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-semibold">
                รายการประจำถึงกำหนด ({dueRecurring.length} รายการ)
              </p>
              <p className="truncate text-[11px] text-blue-700">
                {dueRecurring
                  .map(
                    (d) =>
                      `${d.recurring.note || categoryMap.get(d.recurring.category_id)?.name || 'รายการประจำ'} ${formatBaht(d.recurring.amount)}`,
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePostDueRecurring}
            className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700"
          >
            ลงบัญชีเลย
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setTab('entry')}
          className={cn(
            'rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'entry' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600',
          )}
        >
          จดรายรับ-จ่าย
        </button>
        <button
          type="button"
          onClick={() => setTab('recurring')}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'recurring'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600',
          )}
        >
          <span>รายการประจำ</span>
          {recurringList.filter((r) => r.active).length > 0 && (
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
              {recurringList.filter((r) => r.active).length}
            </span>
          )}
        </button>
      </div>

      {tab === 'entry' ? (
        <>
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                {editingId ? 'แก้ไขรายการ' : 'จดรายรับ - รายจ่าย'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                  ยกเลิกแก้ไข
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setType('expense')}
                className={cn(
                  'rounded-lg py-2 text-xs font-semibold transition-colors',
                  type === 'expense'
                    ? 'bg-white text-rose-600 shadow-sm'
                    : 'text-slate-600',
                )}
              >
                รายจ่าย
              </button>
              <button
                type="button"
                onClick={() => setType('income')}
                className={cn(
                  'rounded-lg py-2 text-xs font-semibold transition-colors',
                  type === 'income'
                    ? 'bg-white text-emerald-600 shadow-sm'
                    : 'text-slate-600',
                )}
              >
                รายรับ
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                จำนวนเงิน (บาท)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                required
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-lg font-bold text-slate-900 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600">
                  หมวดหมู่
                </label>
                <Link
                  to="/categories"
                  className="text-[11px] font-medium text-emerald-700 hover:underline"
                >
                  จัดการหมวด
                </Link>
              </div>
              {selectableCategories.length === 0 ? (
                <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">
                  ยังไม่มีหมวดหมู่ที่เปิดใช้งาน กรุณาเพิ่มในหน้าหมวดหมู่
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectableCategories.map((cat) => {
                    const selected = cat.id === categoryId
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryId(cat.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                          selected
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                        )}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  วันที่
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  โน้ต (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น ข้าวมันไก่"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {accounts.length > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600">
                    บัญชี / กระเป๋า (ไม่บังคับ)
                  </label>
                  <Link
                    to="/categories?tab=accounts"
                    className="text-[11px] font-medium text-emerald-700 hover:underline"
                  >
                    ยอดคงเหลือ
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAccountId('')}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[11px] font-medium',
                      accountId === ''
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600',
                    )}
                  >
                    ไม่ระบุ
                  </button>
                  {accounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setAccountId(acc.id)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] font-medium',
                        accountId === acc.id
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-700',
                      )}
                    >
                      {acc.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
            {feedback && (
              <p className="text-xs font-medium text-emerald-700">{feedback}</p>
            )}

            <button
              type="submit"
              disabled={selectableCategories.length === 0}
              className={cn(
                'w-full rounded-xl py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50',
                type === 'expense'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-600 hover:bg-emerald-700',
              )}
            >
              {editingId
                ? 'บันทึกการแก้ไข'
                : type === 'expense'
                  ? 'บันทึกรายจ่าย'
                  : 'บันทึกรายรับ'}
            </button>
          </form>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                รายการล่าสุด ({recentTransactions.length})
              </h3>
              <span className="text-[11px] text-slate-500">ล่าสุดอยู่บน</span>
            </div>

            {recentTransactions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                ยังไม่มีรายการบันทึกรายรับ-รายจ่าย
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentTransactions.slice(0, 30).map((tx) => {
                  const cat = categoryMap.get(tx.category_id)
                  return (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className="mt-1 h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: cat?.color ?? '#64748b' }}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {cat?.name ?? 'ไม่ระบุหมวดหมู่'}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {formatThaiDate(tx.date)}
                            {tx.account_id && accountMap.get(tx.account_id)
                              ? ` · ${accountMap.get(tx.account_id)?.name}`
                              : ''}
                            {tx.note ? ` · ${tx.note}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={cn(
                            'text-sm font-semibold',
                            tx.type === 'income'
                              ? 'text-emerald-600'
                              : 'text-rose-600',
                          )}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatBaht(tx.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEdit(tx)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label="แก้ไขรายการ"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(tx)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="ลบรายการ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      ) : (
        <>
          <form
            onSubmit={handleRecurringSubmit}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                {editingRecId
                  ? 'แก้ไขรายการประจำ'
                  : 'เพิ่มรายการประจำ (ค่าเน็ต / ค่างวด)'}
              </h2>
              {editingRecId && (
                <button
                  type="button"
                  onClick={resetRecurringForm}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                  ยกเลิก
                </button>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                หมวดหมู่
              </label>
              <select
                value={recCategoryId}
                onChange={(e) => setRecCategoryId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500"
              >
                {activeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    [{cat.type === 'expense' ? 'รายจ่าย' : 'รายรับ'}] {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  จำนวนเงิน (บาท)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                  placeholder="599"
                  required
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  ทุกวันที่ของเดือน (1–31)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="31"
                  value={recDay}
                  onChange={(e) => setRecDay(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                ชื่อรายการ / โน้ต
              </label>
              <input
                type="text"
                value={recNote}
                onChange={(e) => setRecNote(e.target.value)}
                placeholder="เช่น ค่าเน็ต AIS, ค่างวดมอเตอร์ไซค์"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500"
              />
            </div>

            {recError && (
              <p className="text-xs font-medium text-rose-600">{recError}</p>
            )}
            {recFeedback && (
              <p className="text-xs font-medium text-emerald-700">
                {recFeedback}
              </p>
            )}

            <button
              type="submit"
              disabled={activeCategories.length === 0}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {editingRecId ? 'บันทึกการแก้ไข' : 'เพิ่มรายการประจำ'}
            </button>
          </form>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-900">
              รายการประจำทั้งหมด ({recurringList.length})
            </h3>
            {recurringList.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                ยังไม่มีรายการประจำ เช่น ค่าเน็ต ค่าเช่า ค่างวด
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recurringList.map((rec) => {
                  const cat = categoryMap.get(rec.category_id)
                  return (
                    <li
                      key={rec.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: cat?.color ?? '#64748b' }}
                          />
                          <p
                            className={cn(
                              'truncate text-sm font-medium',
                              rec.active
                                ? 'text-slate-900'
                                : 'text-slate-400 line-through',
                            )}
                          >
                            {rec.note || cat?.name || 'รายการประจำ'}
                          </p>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {cat?.name ?? 'ไม่ระบุหมวด'} · ทุกวันที่{' '}
                          {rec.day_of_month}
                          {!rec.active ? ' (หยุดชั่วคราว)' : ''}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className={cn(
                            'text-sm font-semibold',
                            cat?.type === 'income'
                              ? 'text-emerald-600'
                              : 'text-rose-600',
                          )}
                        >
                          {formatBaht(rec.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void updateRecurring(rec.id, {
                              active: !rec.active,
                            })
                          }
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label={rec.active ? 'พักรายการ' : 'เปิดใช้งาน'}
                          title={rec.active ? 'พักรายการ' : 'เปิดใช้งาน'}
                        >
                          {rec.active ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditRecurring(rec)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label="แก้ไขรายการประจำ"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('ต้องการลบรายการประจำนี้ใช่ไหม?')) {
                              void deleteRecurring(rec.id)
                            }
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="ลบรายการประจำ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
