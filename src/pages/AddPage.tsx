import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { Pencil, Trash2, X } from 'lucide-react'
import { db, type CategoryRecord, type GrabShiftRecord, type TransactionRecord } from '../db'
import {
  addTransaction,
  deleteTransaction,
  updateTransaction,
} from '../db/repository'
import { computeMonthlySummary } from '../lib/calculations'
import {
  cn,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthBangkok,
  getTodayBangkokISO,
} from '../lib/format'

export function AddPage() {
  const currentMonth = getCurrentMonthBangkok()
  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState(() => getTodayBangkokISO())
  const [note, setNote] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const allCategories = useLiveQuery(
    () => db.categories.filter((c) => !c.deleted).toArray(),
    [],
    [] as CategoryRecord[],
  )
  const transactions = useLiveQuery(
    () => db.transactions.filter((t) => !t.deleted).toArray(),
    [],
    [] as TransactionRecord[],
  )
  const grabShifts = useLiveQuery(
    () => db.grab_shifts.filter((g) => !g.deleted).toArray(),
    [],
    [] as GrabShiftRecord[],
  )

  const selectableCategories = useMemo(
    () =>
      allCategories
        .filter((c) => c.type === type && !c.is_archived)
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [allCategories, type],
  )

  const categoryMap = useMemo(
    () => new Map(allCategories.map((c) => [c.id, c])),
    [allCategories],
  )

  useEffect(() => {
    if (selectableCategories.length === 0) return
    const exists = selectableCategories.some((c) => c.id === categoryId)
    if (!exists) {
      setCategoryId(selectableCategories[0].id)
    }
  }, [selectableCategories, categoryId])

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
    setEditingId(tx.id)
    setType(tx.type)
    setAmount(String(tx.amount))
    setCategoryId(tx.category_id)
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
          type,
          amount: parsedAmount,
          date,
          note,
        })
        setFeedback('แก้ไขรายการเรียบร้อย')
      } else {
        await addTransaction({
          category_id: categoryId,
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
            <label className="text-xs font-medium text-slate-600">หมวดหมู่</label>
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
    </section>
  )
}
