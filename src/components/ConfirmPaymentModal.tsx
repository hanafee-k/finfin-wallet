import { useEffect, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { CategoryRecord } from '../db'
import { formatBaht, getTodayBangkokISO } from '../lib/format'

export interface ConfirmPaymentPayload {
  actualAmount: number
  date: string
  categoryId: string
  note: string
}

interface ConfirmPaymentModalProps {
  open: boolean
  title: string
  defaultAmount: number
  defaultCategoryId: string
  defaultNote: string
  amountLabel?: string
  subtitleHint?: string
  categories: readonly CategoryRecord[]
  onClose: () => void
  onConfirm: (payload: ConfirmPaymentPayload) => Promise<void>
}

export function ConfirmPaymentModal({
  open,
  title,
  defaultAmount,
  defaultCategoryId,
  defaultNote,
  amountLabel,
  subtitleHint,
  categories,
  onClose,
  onConfirm,
}: ConfirmPaymentModalProps) {
  const expenseCategories = categories.filter(
    (c) => !c.deleted && !c.is_archived && c.type === 'expense',
  )

  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(() => getTodayBangkokISO())
  const [categoryId, setCategoryId] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setAmount(String(defaultAmount))
    setDate(getTodayBangkokISO())
    setCategoryId(
      expenseCategories.some((c) => c.id === defaultCategoryId)
        ? defaultCategoryId
        : (expenseCategories[0]?.id ?? defaultCategoryId),
    )
    setNote(defaultNote)
    setError(null)
    setSubmitting(false)
  }, [open, defaultAmount, defaultCategoryId, defaultNote])

  if (!open) return null

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await onConfirm({
        actualAmount: Number(amount),
        date,
        categoryId,
        note,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ยืนยันการจ่ายไม่สำเร็จ')
    } finally {
      setSubmitting(false)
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
          <div>
            <h3 className="text-base font-bold text-[#1A1A1A]">
              ยืนยันยอดจ่ายจริง
            </h3>
            <p className="text-xs text-[#4B5563]">
              {title} · {amountLabel ?? 'ยอดตั้งไว้'} {formatBaht(defaultAmount)}
            </p>
            {subtitleHint && (
              <p className="mt-0.5 text-[11px] font-medium text-[#C15F37]">
                {subtitleHint}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#4B5563] hover:bg-gray-100"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[#EED8CC] bg-[#FBF1EC] px-3 py-2 text-[11px] text-[#4B5563]">
          แก้ยอดจ่ายจริงของเดือนนี้ได้ ระบบจะเปลี่ยนสถานะเป็น &ldquo;จ่ายแล้ว&rdquo;
          และบันทึกประวัติรายจ่ายแยกจากรายรับและรายได้ Grab อัตโนมัติ
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563]">
              ยอดจ่ายจริง (บาท)
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              autoFocus
              className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm font-bold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563]">
              วันที่จ่าย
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
            หมวดเงินที่ใช้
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

        <div>
          <label className="mb-1 block text-xs font-medium text-[#4B5563]">
            หมายเหตุ
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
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
            disabled={submitting}
            className="rounded-xl bg-[#C15F37] py-2.5 text-xs font-semibold text-white hover:bg-[#A84D2C] disabled:opacity-50"
          >
            ยืนยันจ่ายแล้ว
          </button>
        </div>
      </form>
    </div>
  )
}
