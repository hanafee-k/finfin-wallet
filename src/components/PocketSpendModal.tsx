import { useEffect, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { CategoryRecord } from '../db'
import { addAllocationSpend } from '../db/repository'
import { getTodayBangkokISO } from '../lib/format'

interface PocketSpendModalProps {
  open: boolean
  categories: readonly CategoryRecord[]
  initialCategoryId?: string
  onClose: () => void
  onSaved?: (message: string) => void
}

export function PocketSpendModal({
  open,
  categories,
  initialCategoryId,
  onClose,
  onSaved,
}: PocketSpendModalProps) {
  const expenseCategories = categories.filter(
    (c) => !c.deleted && !c.is_archived && c.type === 'expense',
  )

  const [categoryId, setCategoryId] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => getTodayBangkokISO())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setAmount('')
    setDate(getTodayBangkokISO())
    setNote('')
    setError(null)
    if (
      initialCategoryId &&
      expenseCategories.some((c) => c.id === initialCategoryId)
    ) {
      setCategoryId(initialCategoryId)
    } else if (expenseCategories.length > 0) {
      setCategoryId(expenseCategories[0].id)
    }
  }, [open, initialCategoryId, expenseCategories.length])

  if (!open) return null

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await addAllocationSpend({
        category_id: categoryId,
        amount: Number(amount),
        date,
        note,
        source_type: 'manual',
      })
      onSaved?.('หักใช้เงินออกจากกระเป๋าหมวดนี้แล้ว')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-3 rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#1A1A1A]">
            หักใช้เงินออกจากกระเป๋า
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#4B5563] hover:bg-gray-100"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#4B5563]">
            หมวดที่หัก
          </label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
          >
            {expenseCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563]">
              จำนวนเงิน (บาท)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
              autoFocus
              className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm font-bold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563]">
              วันที่ใช้
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#4B5563]">
            หมายเหตุ
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เช่น ซื้อของใช้, ค่ากาแฟ"
            className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
          />
        </div>

        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E5E7EB] py-2.5 text-xs font-semibold text-[#4B5563] hover:bg-gray-50"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={expenseCategories.length === 0}
            className="rounded-xl bg-[#C15F37] py-2.5 text-xs font-semibold text-white hover:bg-[#A84D2C] disabled:opacity-50"
          >
            ยืนยันหักเงิน
          </button>
        </div>
      </form>
    </div>
  )
}
