import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  History,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  X,
  CalendarDays,
} from 'lucide-react'
import {
  ConfirmPaymentModal,
  type ConfirmPaymentPayload,
} from '../components/ConfirmPaymentModal'
import {
  db,
  type AccountRecord,
  type AllocationSpendRecord,
  type BudgetRecord,
  type CategoryRecord,
  type FixedExpenseRecord,
  type GrabShiftRecord,
  type InstallmentRecord,
  type TransactionRecord,
} from '../db'
import {
  addFixedExpense,
  addInstallment,
  addTransaction,
  confirmPayFixedExpense,
  confirmPayInstallment,
  convertFixedExpensesToInstallments,
  deleteAllocationSpend,
  deleteFixedExpense,
  deleteGrabShift,
  deleteInstallment,
  deleteTransaction,
  FIXED_EXPENSE_PRESETS,
  updateAllocationSpend,
  updateFixedExpense,
  updateInstallment,
  updateTransaction,
} from '../db/repository'
import {
  buildUnifiedHistory,
  computeBudgetStatuses,
  computeInstallmentDetail,
  computeInstallmentPlan,
  computeMonthlyObligations,
  computeMonthlySummary,
  formatInstallmentNoteWithTotal,
  parseInstallmentNoteMeta,
  type MonthlyObligationItem,
  type UnifiedHistoryItem,
} from '../lib/calculations'
import {
  cn,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthBangkok,
  getTodayBangkokISO,
  shiftYearMonth,
} from '../lib/format'

type PaymentModalState =
  | { kind: 'fixed'; item: FixedExpenseRecord }
  | { kind: 'installment'; item: InstallmentRecord }
  | null

function InstallmentPaymentHistory({
  item,
  payments,
}: {
  item: InstallmentRecord
  payments: readonly AllocationSpendRecord[]
}) {
  if (payments.length === 0) {
    return (
      <p className="text-[11px] text-[#9CA3AF]">ยังไม่มีประวัติการชำระ</p>
    )
  }

  const latestFirst = [...payments].reverse()
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-3">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#4B5563]">
        <History className="h-3.5 w-3.5" /> ประวัติการชำระ ({payments.length})
      </p>
      <ul className="space-y-1.5">
        {latestFirst.map((payment, index) => {
          const recordedTerm = payment.note.match(/\(งวด\s+(\d+\/\d+)\)$/)?.[1]
          const term = recordedTerm ?? `${payments.length - index}/${item.total_installments}`
          return (
            <li
              key={payment.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]"
            >
              <span className="text-[#4B5563]">
                {formatThaiDate(payment.date)} · งวด {term}
              </span>
              <span className="font-semibold text-[#1A1A1A]">
                {formatBaht(payment.amount)}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function AddPage() {
  const navigate = useNavigate()
  const currentMonth = getCurrentMonthBangkok()
  const [fixedMonth, setFixedMonth] = useState(() => getCurrentMonthBangkok())

  const [tab, setTab] = useState<'entry' | 'fixed' | 'installments'>('entry')

  // Transaction or AllocationSpend edit form state
  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [accountId, setAccountId] = useState('')
  const [date, setDate] = useState(() => getTodayBangkokISO())
  const [note, setNote] = useState('')
  const [editingKind, setEditingKind] = useState<
    'transaction' | 'allocation_spend' | null
  >(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  // Unified history search/filter
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'income' | 'expense'
  >('all')
  const [searchQuery, setSearchQuery] = useState('')

  // Fixed expenses state
  const [fixedPreset, setFixedPreset] = useState<string>(
    FIXED_EXPENSE_PRESETS[0],
  )
  const [fixedName, setFixedName] = useState<string>(FIXED_EXPENSE_PRESETS[0])
  const [fixedAmount, setFixedAmount] = useState('')
  const [fixedDueDay, setFixedDueDay] = useState('5')
  const [fixedCategoryId, setFixedCategoryId] = useState('')
  const [fixedNote, setFixedNote] = useState('')
  const [editingFixedId, setEditingFixedId] = useState<string | null>(null)
  const [fixedError, setFixedError] = useState<string | null>(null)
  const [fixedFeedback, setFixedFeedback] = useState<string | null>(null)
  const [convertingCreditTikTok, setConvertingCreditTikTok] = useState(false)

  // Installments state
  const [instMode, setInstMode] = useState<'auto' | 'custom'>('auto')
  const [instName, setInstName] = useState('')
  const [instTotalAmount, setInstTotalAmount] = useState('')
  const [instMonthly, setInstMonthly] = useState('')
  const [instTotal, setInstTotal] = useState('6')
  const [instPaid, setInstPaid] = useState('0')
  const [instDueDay, setInstDueDay] = useState('5')
  const [instCategoryId, setInstCategoryId] = useState('')
  const [instNote, setInstNote] = useState('')
  const [editingInstallmentId, setEditingInstallmentId] = useState<string | null>(null)
  const [instError, setInstError] = useState<string | null>(null)
  const [instFeedback, setInstFeedback] = useState<string | null>(null)

  // Confirm Actual Payment modal
  const [paymentModal, setPaymentModal] = useState<PaymentModalState>(null)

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
  const allocationSpends = useLiveQuery(
    () => db.allocation_spends.filter((s) => !s.deleted).toArray(),
    [],
    [] as AllocationSpendRecord[],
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
  const accounts = useLiveQuery(
    () => db.accounts.filter((a) => !a.deleted).toArray(),
    [],
    [] as AccountRecord[],
  )
  const fixedExpenses = useLiveQuery(
    () => db.fixed_expenses.filter((f) => !f.deleted).toArray(),
    [],
    [] as FixedExpenseRecord[],
  )
  const installments = useLiveQuery(
    () => db.installments.filter((i) => !i.deleted).toArray(),
    [],
    [] as InstallmentRecord[],
  )

  const selectableCategories = useMemo(
    () =>
      allCategories
        .filter((c) => c.type === type && !c.is_archived)
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [allCategories, type],
  )

  const expenseCategories = useMemo(
    () =>
      allCategories
        .filter((c) => c.type === 'expense' && !c.is_archived)
        .sort((a, b) => a.name.localeCompare(b.name, 'th')),
    [allCategories],
  )

  const categoryMap = useMemo(
    () => new Map(allCategories.map((c) => [c.id, c])),
    [allCategories],
  )

  useEffect(() => {
    if (selectableCategories.length === 0) return
    if (!selectableCategories.some((c) => c.id === categoryId)) {
      setCategoryId(selectableCategories[0].id)
    }
  }, [selectableCategories, categoryId])

  useEffect(() => {
    if (expenseCategories.length === 0) return
    if (!expenseCategories.some((c) => c.id === fixedCategoryId)) {
      setFixedCategoryId(expenseCategories[0].id)
    }
    if (!expenseCategories.some((c) => c.id === instCategoryId)) {
      setInstCategoryId(expenseCategories[0].id)
    }
  }, [expenseCategories, fixedCategoryId, instCategoryId])

  const monthSummary = useMemo(
    () =>
      computeMonthlySummary(
        currentMonth,
        transactions,
        grabShifts,
        allCategories,
        allocationSpends,
      ),
    [currentMonth, transactions, grabShifts, allCategories, allocationSpends],
  )

  const budgetAlerts = useMemo(
    () =>
      computeBudgetStatuses(
        currentMonth,
        budgets,
        transactions,
        allCategories,
        allocationSpends,
      ).filter((b) => b.status === 'warning' || b.status === 'over'),
    [currentMonth, budgets, transactions, allCategories, allocationSpends],
  )

  const unifiedHistoryGroups = useMemo(
    () =>
      buildUnifiedHistory({
        transactions,
        allocationSpends,
        grabShifts,
        categories: allCategories,
        accounts,
        filterType: historyFilter,
        searchQuery,
      }),
    [
      transactions,
      allocationSpends,
      grabShifts,
      allCategories,
      accounts,
      historyFilter,
      searchQuery,
    ],
  )

  const monthlyObligations = useMemo(
    () =>
      computeMonthlyObligations(
        fixedMonth,
        fixedExpenses,
        installments,
        allocationSpends,
      ),
    [fixedMonth, fixedExpenses, installments, allocationSpends],
  )

  const unpaidObligationCount = monthlyObligations.unpaidCount

  const installmentPaymentHistory = useMemo(() => {
    const history = new Map<string, AllocationSpendRecord[]>()
    for (const spend of allocationSpends) {
      if (spend.source_type !== 'installment' || !spend.source_id) continue
      const entries = history.get(spend.source_id) ?? []
      entries.push(spend)
      history.set(spend.source_id, entries)
    }
    for (const entries of history.values()) {
      entries.sort((a, b) => a.date.localeCompare(b.date) || a.updated_at.localeCompare(b.updated_at))
    }
    return history
  }, [allocationSpends])

  const getPaidInstallmentCount = (item: InstallmentRecord) =>
    Math.max(
      item.paid_installments,
      installmentPaymentHistory.get(item.id)?.length ?? 0,
    )

  const activeInstallments = useMemo(
    () =>
      installments
        .filter((item) => getPaidInstallmentCount(item) < item.total_installments)
        .sort((a, b) => a.due_day - b.due_day),
    [installments, installmentPaymentHistory],
  )

  const completedInstallments = useMemo(
    () =>
      installments.filter(
        (item) => getPaidInstallmentCount(item) >= item.total_installments,
      ),
    [installments, installmentPaymentHistory],
  )

  const unpaidActiveInstallments = useMemo(
    () =>
      activeInstallments.filter((item) => {
        const paymentHistory = installmentPaymentHistory.get(item.id) ?? []
        return !(
          item.last_paid_month === currentMonth ||
          paymentHistory.some((p) => p.date.slice(0, 7) === currentMonth)
        )
      }),
    [activeInstallments, installmentPaymentHistory, currentMonth],
  )

  const paidActiveInstallments = useMemo(
    () =>
      activeInstallments.filter((item) => {
        const paymentHistory = installmentPaymentHistory.get(item.id) ?? []
        return (
          item.last_paid_month === currentMonth ||
          paymentHistory.some((p) => p.date.slice(0, 7) === currentMonth)
        )
      }),
    [activeInstallments, installmentPaymentHistory, currentMonth],
  )

  const installmentPlanPreview = useMemo(() => {
    const totalCount = Number(instTotal)
    const totalAmt = Number(instTotalAmount)
    const customMonthly = Number(instMonthly)
    if (!Number.isFinite(totalCount) || totalCount < 1) return null
    if (instMode === 'auto') {
      if (!Number.isFinite(totalAmt) || totalAmt <= 0) return null
      return computeInstallmentPlan({
        mode: 'auto',
        totalAmount: totalAmt,
        totalInstallments: totalCount,
      })
    }
    if (!Number.isFinite(customMonthly) || customMonthly <= 0) return null
    const effectiveTotal =
      Number.isFinite(totalAmt) && totalAmt > 0
        ? totalAmt
        : customMonthly * Math.round(totalCount)
    return computeInstallmentPlan({
      mode: 'custom',
      totalAmount: effectiveTotal,
      totalInstallments: totalCount,
      customMonthlyAmount: customMonthly,
    })
  }, [instMode, instTotalAmount, instMonthly, instTotal])

  const totalRemainingDebtAll = useMemo(
    () =>
      activeInstallments.reduce((sum, item) => {
        const payments = installmentPaymentHistory.get(item.id) ?? []
        const detail = computeInstallmentDetail(item, payments)
        return sum + detail.remainingAmount
      }, 0),
    [activeInstallments, installmentPaymentHistory],
  )

  const creditTikTokFixedExpenses = useMemo(
    () =>
      fixedExpenses.filter(
        (item) => item.name.trim().toLocaleLowerCase() === 'credit tiktok',
      ),
    [fixedExpenses],
  )

  function resetForm() {
    setAmount('')
    setNote('')
    setDate(getTodayBangkokISO())
    setEditingId(null)
    setEditingKind(null)
    setError(null)
  }

  function handleEditHistoryItem(item: UnifiedHistoryItem) {
    if (item.kind === 'grab') {
      navigate('/grab')
      return
    }
    if (item.kind === 'allocation_spend') {
      const spend = allocationSpends.find((s) => s.id === item.id)
      if (!spend) return
      setTab('entry')
      setEditingKind('allocation_spend')
      setEditingId(spend.id)
      setType('expense')
      setAmount(String(spend.amount))
      setCategoryId(spend.category_id)
      setDate(spend.date)
      setNote(spend.note)
      setError(null)
      setFeedback(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    const tx = transactions.find((t) => t.id === item.id)
    if (!tx) return
    setTab('entry')
    setEditingKind('transaction')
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

  async function handleDeleteHistoryItem(item: UnifiedHistoryItem) {
    if (item.kind === 'grab') {
      const rawId = item.id.endsWith(':cost')
        ? item.id.slice(0, -5)
        : item.id
      if (!window.confirm('ต้องการลบรอบขับ Grab นี้ใช่ไหม?')) return
      await deleteGrabShift(rawId)
      return
    }
    if (item.kind === 'allocation_spend') {
      if (
        !window.confirm(
          'ต้องการลบรายการหักเงินนี้และคืนยอดเข้ากระเป๋าหมวดนี้ใช่ไหม?',
        )
      ) {
        return
      }
      await deleteAllocationSpend(item.id)
      if (editingId === item.id) resetForm()
      return
    }
    if (!window.confirm('ต้องการลบรายการนี้ใช่ไหม?')) return
    await deleteTransaction(item.id)
    if (editingId === item.id) resetForm()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setFeedback(null)
    const parsedAmount = Number(amount)

    try {
      if (editingId && editingKind === 'allocation_spend') {
        await updateAllocationSpend(editingId, {
          category_id: categoryId,
          amount: parsedAmount,
          date,
          note,
        })
        setFeedback('แก้ไขรายการหักเงินเรียบร้อย')
      } else if (editingId) {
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

  function resetFixedForm() {
    setFixedPreset(FIXED_EXPENSE_PRESETS[0])
    setFixedName(FIXED_EXPENSE_PRESETS[0])
    setFixedAmount('')
    setFixedDueDay('5')
    setFixedNote('')
    setEditingFixedId(null)
    setFixedError(null)
    setFixedFormOpen(false)
  }

  async function handleFixedSubmit(e: FormEvent) {
    e.preventDefault()
    setFixedError(null)
    setFixedFeedback(null)
    try {
      if (editingFixedId) {
        await updateFixedExpense(editingFixedId, {
          name: fixedName,
          preset_type: fixedPreset,
          amount: Number(fixedAmount),
          due_day: Number(fixedDueDay),
          category_id: fixedCategoryId,
          note: fixedNote,
        })
        setFixedFeedback('แก้ไขรายจ่ายประจำเรียบร้อย')
      } else {
        await addFixedExpense({
          name: fixedName,
          preset_type: fixedPreset,
          amount: Number(fixedAmount),
          due_day: Number(fixedDueDay),
          category_id: fixedCategoryId,
          note: fixedNote,
        })
        setFixedFeedback('เพิ่มรายจ่ายประจำแล้ว')
      }
      resetFixedForm()
      setFixedFormOpen(false)
    } catch (err) {
      setFixedError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  async function handleConvertCreditTikTok() {
    if (convertingCreditTikTok) return
    const items = creditTikTokFixedExpenses
    if (items.length === 0) return
    if (
      !window.confirm(
        `ย้าย Credit TikTok ${items.length} รายการ เป็นผ่อนชำระรายการละ 6 งวด โดยเก็บประวัติการจ่ายเดิมไว้ใช่ไหม?`,
      )
    ) {
      return
    }

    setFixedError(null)
    setFixedFeedback(null)
    setConvertingCreditTikTok(true)
    try {
      const count = await convertFixedExpensesToInstallments(
        items.map((item) => item.id),
        6,
      )
      setInstFeedback(`ย้าย Credit TikTok ${count} รายการเป็นผ่อน 6 งวดแล้ว`)
      setTab('installments')
    } catch (err) {
      setFixedError(err instanceof Error ? err.message : 'ย้ายรายการไม่สำเร็จ')
    } finally {
      setConvertingCreditTikTok(false)
    }
  }

  async function handleInstallmentSubmit(e: FormEvent) {
    e.preventDefault()
    setInstError(null)
    setInstFeedback(null)
    try {
      const totalCount = Math.round(Number(instTotal))
      if (!Number.isInteger(totalCount) || totalCount < 1) {
        throw new Error('จำนวนงวดต้องเป็นจำนวนเต็มตั้งแต่ 1 งวดขึ้นไป')
      }

      const rawTotalAmount = instTotalAmount.trim()
        ? Number(instTotalAmount)
        : null
      if (
        rawTotalAmount !== null &&
        (!Number.isFinite(rawTotalAmount) || rawTotalAmount <= 0)
      ) {
        throw new Error('ยอดหนี้ทั้งหมดต้องมากกว่า 0')
      }

      let resolvedMonthly: number
      let resolvedTotalAmount: number | null = rawTotalAmount

      if (instMode === 'auto') {
        if (rawTotalAmount === null) {
          throw new Error('กรุณากรอกยอดหนี้ทั้งหมดเพื่อเฉลี่ยยอดอัตโนมัติ')
        }
        const plan = computeInstallmentPlan({
          mode: 'auto',
          totalAmount: rawTotalAmount,
          totalInstallments: totalCount,
        })
        if (!plan) throw new Error('ไม่สามารถคำนวณยอดผ่อนอัตโนมัติได้')
        resolvedMonthly = plan.monthlyAmount
      } else {
        const customMonthly = Number(instMonthly)
        if (!Number.isFinite(customMonthly) || customMonthly <= 0) {
          throw new Error('กรุณากรอกยอดผ่อนต่อเดือนที่มากกว่า 0')
        }
        resolvedMonthly = customMonthly
        if (resolvedTotalAmount === null) {
          resolvedTotalAmount = null
        }
      }

      const encodedNote = formatInstallmentNoteWithTotal(
        instNote,
        resolvedTotalAmount,
      )

      const installmentInput = {
        name: instName,
        monthly_amount: resolvedMonthly,
        total_installments: totalCount,
        due_day: Number(instDueDay),
        category_id: instCategoryId,
        note: encodedNote,
      }
      if (editingInstallmentId) {
        await updateInstallment(editingInstallmentId, installmentInput)
        setInstFeedback('บันทึกการแก้ไขรายการผ่อนแล้ว โดยเก็บประวัติการจ่ายเดิมไว้')
      } else {
        await addInstallment({
          ...installmentInput,
          paid_installments: Number(instPaid || 0),
        })
        setInstFeedback('เพิ่มรายการผ่อนชำระแล้ว')
      }
      setInstMode('auto')
      setInstName('')
      setInstTotalAmount('')
      setInstMonthly('')
      setInstTotal('6')
      setInstPaid('0')
      setInstDueDay('5')
      setInstCategoryId('')
      setInstNote('')
      setEditingInstallmentId(null)
    } catch (err) {
      setInstError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ')
    }
  }

  function beginEditInstallment(item: InstallmentRecord) {
    const meta = parseInstallmentNoteMeta(item.note)
    const autoPlan =
      meta.totalAmount !== null
        ? computeInstallmentPlan({
            mode: 'auto',
            totalAmount: meta.totalAmount,
            totalInstallments: item.total_installments,
          })
        : null
    const isAutoMatch =
      autoPlan !== null &&
      Math.abs(autoPlan.monthlyAmount - item.monthly_amount) < 0.01

    setEditingInstallmentId(item.id)
    setInstMode(isAutoMatch ? 'auto' : 'custom')
    setInstName(item.name)
    setInstTotalAmount(
      meta.totalAmount !== null ? String(meta.totalAmount) : '',
    )
    setInstMonthly(String(item.monthly_amount))
    setInstTotal(String(item.total_installments))
    setInstPaid(String(item.paid_installments))
    setInstDueDay(String(item.due_day))
    setInstCategoryId(item.category_id)
    setInstNote(meta.cleanNote)
    setInstError(null)
    setInstFeedback(null)
  }

  function cancelEditInstallment() {
    setEditingInstallmentId(null)
    setInstMode('auto')
    setInstName('')
    setInstTotalAmount('')
    setInstMonthly('')
    setInstTotal('6')
    setInstPaid('0')
    setInstDueDay('5')
    setInstCategoryId('')
    setInstNote('')
    setInstError(null)
  }

  async function handleConfirmPayment(payload: ConfirmPaymentPayload) {
    if (!paymentModal) return
    if (paymentModal.kind === 'fixed') {
      await confirmPayFixedExpense({
        fixedExpenseId: paymentModal.item.id,
        actualAmount: payload.actualAmount,
        date: payload.date,
        categoryId: payload.categoryId,
        note: payload.note,
      })
      const msg = `จ่าย "${paymentModal.item.name}" ยอดจริง ${formatBaht(payload.actualAmount)} · เปลี่ยนสถานะเป็น "จ่ายแล้ว" และบันทึกประวัติรายจ่ายแล้ว (ไม่หักจากรายรับ)`
      setFixedFeedback(msg)
    } else {
      const target = paymentModal.item
      const createdSpend = await confirmPayInstallment({
        installmentId: target.id,
        actualAmount: payload.actualAmount,
        date: payload.date,
        categoryId: payload.categoryId,
        note: payload.note,
      })
      const prevPayments = installmentPaymentHistory.get(target.id) ?? []
      const updatedDetail = computeInstallmentDetail(
        {
          ...target,
          paid_installments: Math.min(
            target.total_installments,
            getPaidInstallmentCount(target) + 1,
          ),
        },
        [...prevPayments, createdSpend],
      )
      const successMsg = `จ่ายงวด "${target.name}" ยอด ${formatBaht(payload.actualAmount)} · สถานะ "จ่ายแล้ว" · เหลืออีก ${updatedDetail.remainingInstallments} งวด · ยอดหนี้ผ่อนคงเหลือ ${formatBaht(updatedDetail.remainingAmount)} (ไม่หักจากรายรับ)`
      setInstFeedback(successMsg)
      setFixedFeedback(successMsg)
    }
  }

  const [fixedFormOpen, setFixedFormOpen] = useState(false)

  function openObligationPayment(item: MonthlyObligationItem) {
    if (item.kind === 'fixed' && item.fixedExpense) {
      setPaymentModal({ kind: 'fixed', item: item.fixedExpense })
    } else if (item.kind === 'installment' && item.installment) {
      setPaymentModal({ kind: 'installment', item: item.installment })
    }
  }

  function renderObligationRow(item: MonthlyObligationItem) {
    const cat = categoryMap.get(item.categoryId)
    const isInstallment = item.kind === 'installment'
    const termLabel =
      isInstallment && item.paidInstallments !== undefined && item.totalInstallments !== undefined
        ? item.isPaid
          ? `งวด ${item.paidInstallments}/${item.totalInstallments}`
          : `งวดถัดไป ${Math.min(item.totalInstallments, item.paidInstallments + 1)}/${item.totalInstallments}`
        : null

    return (
      <li
        key={`${item.kind}:${item.id}`}
        className={cn(
          'group flex items-center gap-3 rounded-2xl border px-3 py-3 shadow-[0_3px_14px_rgba(15,23,42,0.05)]',
          item.isPaid
            ? 'border-emerald-100 bg-emerald-50/30'
            : 'border-[#EEF0F3] bg-white',
        )}
      >
        <div
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
            isInstallment
              ? 'bg-[#FBF1EC] text-[#C15F37]'
              : 'bg-[#EEF5FF] text-[#4F80C8]',
          )}
        >
          {isInstallment ? (
            <CreditCard className="h-5 w-5" />
          ) : (
            <ReceiptText className="h-5 w-5" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-bold text-[#1A1A1A]">
              {item.name}
            </p>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                isInstallment
                  ? 'bg-[#FBF1EC] text-[#A84D2C]'
                  : 'bg-[#EEF5FF] text-[#3B6CB7]',
              )}
            >
              {isInstallment ? `ผ่อนชำระ${termLabel ? ` · ${termLabel}` : ''}` : 'รายจ่ายประจำ'}
            </span>
            {item.isPaid && (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-[#6B7280]">
            {formatBaht(item.scheduledAmount)} / เดือน · จ่ายทุกวันที่ {item.dueDay}
          </p>
          {item.isPaid ? (
            <p className="mt-1 text-[10px] font-semibold text-emerald-600">
              จ่ายแล้ว {formatBaht(item.paidAmount)}
              {isInstallment && (item.remainingInstallments ?? 0) > 0
                ? ` · เหลือ ${item.remainingInstallments} งวด`
                : isInstallment
                  ? ' · ผ่อนครบแล้ว'
                  : ''}
            </p>
          ) : (
            <p className="mt-1 text-[10px] font-semibold text-[#C15F37]">
              หมวด {cat?.name ?? 'ไม่ระบุ'}
              {isInstallment && item.remainingInstallments !== undefined
                ? ` · เหลือ ${item.remainingInstallments} งวด`
                : ''}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!item.isPaid && (
            <button
              type="button"
              onClick={() => openObligationPayment(item)}
              className="rounded-xl bg-[#F06C3D] px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#D85A2F]"
            >
              จ่ายแล้ว
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (item.kind === 'fixed' && item.fixedExpense) {
                const fixed = item.fixedExpense
                setEditingFixedId(fixed.id)
                setFixedPreset(fixed.preset_type)
                setFixedName(fixed.name)
                setFixedAmount(String(fixed.amount))
                setFixedDueDay(String(fixed.due_day))
                setFixedCategoryId(fixed.category_id)
                setFixedNote(fixed.note)
                setFixedFormOpen(true)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              } else if (item.kind === 'installment' && item.installment) {
                beginEditInstallment(item.installment)
                setTab('installments')
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }
            }}
            className="rounded-lg p-1.5 text-[#A0A7B1] hover:bg-[#FFF4EE] hover:text-[#C15F37]"
            aria-label={isInstallment ? 'แก้ไขรายการผ่อน' : 'แก้ไขรายจ่ายประจำ'}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (item.kind === 'fixed') {
                if (window.confirm('ต้องการลบรายจ่ายประจำนี้ใช่ไหม?')) {
                  void deleteFixedExpense(item.id)
                }
              } else if (window.confirm('ต้องการลบรายการผ่อนนี้ใช่ไหม?')) {
                void deleteInstallment(item.id)
              }
            }}
            className="rounded-lg p-1.5 text-[#A0A7B1] hover:bg-rose-50 hover:text-rose-600"
            aria-label={isInstallment ? 'ลบรายการผ่อน' : 'ลบรายจ่ายประจำ'}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </li>
    )
  }

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-[#EED8CC] bg-[#FBF1EC] p-4 shadow-sm">
        <div className="flex items-center justify-between text-xs text-[#4B5563]">
          <span>สรุปเดือน {formatThaiMonth(currentMonth)} (แยกบัญชีรายรับ-รายจ่าย)</span>
          <Link
            to="/summary"
            className="font-semibold text-[#C15F37] hover:underline"
          >
            ดูสรุป
          </Link>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-white/80 p-3">
            <span className="text-[11px] text-[#4B5563]">รายรับรวม (รวม Grab)</span>
            <p className="mt-0.5 text-lg font-bold text-emerald-600">
              {formatBaht(monthSummary.totalIncome)}
            </p>
          </div>
          <div className="rounded-xl bg-white/80 p-3">
            <span className="text-[11px] text-[#4B5563]">รายจ่ายรวม (แยกจากรายรับ)</span>
            <p className="mt-0.5 text-lg font-bold text-rose-600">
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

      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[#E5E7EB] bg-gray-50 p-1">
        <button
          type="button"
          onClick={() => setTab('entry')}
          className={cn(
            'rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'entry'
              ? 'bg-white text-[#1A1A1A] shadow-sm'
              : 'text-[#4B5563]',
          )}
        >
          บันทึก &amp; ประวัติ
        </button>
        <button
          type="button"
          onClick={() => setTab('fixed')}
          className={cn(
            'inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'fixed'
              ? 'bg-white text-[#1A1A1A] shadow-sm'
              : 'text-[#4B5563]',
          )}
        >
          <span>รายจ่ายประจำ</span>
          {unpaidObligationCount > 0 && (
            <span className="rounded-full bg-[#FBF1EC] px-1.5 py-0.5 text-[10px] font-bold text-[#C15F37]">
              {unpaidObligationCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('installments')}
          className={cn(
            'inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold transition-colors',
            tab === 'installments'
              ? 'bg-white text-[#1A1A1A] shadow-sm'
              : 'text-[#4B5563]',
          )}
        >
          <span>ผ่อนชำระ</span>
          {activeInstallments.length > 0 && (
            <span className="rounded-full bg-[#FBF1EC] px-1.5 py-0.5 text-[10px] font-bold text-[#C15F37]">
              {activeInstallments.length}
            </span>
          )}
        </button>
      </div>

      {tab === 'entry' && (
        <>
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#1A1A1A]">
                {editingId
                  ? editingKind === 'allocation_spend'
                    ? 'แก้ไขรายการหักเงิน'
                    : 'แก้ไขรายการ'
                  : 'จดรายรับ - รายจ่าย'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 rounded-lg bg-gray-50 px-2.5 py-1 text-xs font-medium text-[#4B5563]"
                >
                  <X className="h-3.5 w-3.5" />
                  ยกเลิกแก้ไข
                </button>
              )}
            </div>

            {editingKind !== 'allocation_spend' && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-50 p-1">
                <button
                  type="button"
                  onClick={() => setType('expense')}
                  className={cn(
                    'rounded-lg py-2 text-xs font-semibold transition-colors',
                    type === 'expense'
                      ? 'bg-white text-rose-600 shadow-sm'
                      : 'text-[#4B5563]',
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
                      : 'text-[#4B5563]',
                  )}
                >
                  รายรับ
                </button>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563]">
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
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2.5 text-lg font-bold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-[#4B5563]">
                  หมวดหมู่
                </label>
                <Link
                  to="/categories"
                  className="text-[11px] font-medium text-[#C15F37] hover:underline"
                >
                  จัดการหมวด
                </Link>
              </div>
              {selectableCategories.length === 0 ? (
                <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">
                  ยังไม่มีหมวดหมู่ที่เปิดใช้งาน กรุณาเพิ่มในหน้าจัดการ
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
                            ? 'border-[#C15F37] bg-[#FBF1EC] text-[#A84D2C]'
                            : 'border-[#E5E7EB] bg-white text-[#1A1A1A] hover:bg-gray-50',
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
                <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                  วันที่
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                  โน้ต (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น ข้าวมันไก่"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
            </div>

            {editingKind !== 'allocation_spend' && accounts.length > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#4B5563]">
                    บัญชี / กระเป๋า (ไม่บังคับ)
                  </label>
                  <Link
                    to="/categories?tab=accounts"
                    className="text-[11px] font-medium text-[#C15F37] hover:underline"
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
                        ? 'border-[#C15F37] bg-[#FBF1EC] text-[#A84D2C]'
                        : 'border-[#E5E7EB] bg-white text-[#4B5563]',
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
                          ? 'border-[#C15F37] bg-[#FBF1EC] text-[#A84D2C]'
                          : 'border-[#E5E7EB] bg-white text-[#1A1A1A]',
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

          {/* 6. ประวัติรายรับและรายจ่ายรวม */}
          <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#1A1A1A]">
                ประวัติรายรับและรายจ่ายรวม
              </h3>
              <div className="flex rounded-lg bg-gray-50 p-0.5 text-[11px] font-medium">
                {(['all', 'income', 'expense'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setHistoryFilter(f)}
                    className={cn(
                      'rounded-md px-2 py-0.5',
                      historyFilter === f
                        ? 'bg-white text-[#1A1A1A] shadow-sm'
                        : 'text-[#4B5563]',
                    )}
                  >
                    {f === 'all' ? 'ทั้งหมด' : f === 'income' ? 'รายรับ' : 'รายจ่าย'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาโน้ต, หมวดหมู่, บัญชี, จำนวนเงิน..."
                className="w-full rounded-xl border border-[#E5E7EB] bg-gray-50 py-2 pl-8 pr-3 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37] focus:bg-white"
              />
            </div>

            {unifiedHistoryGroups.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">
                ไม่พบรายการที่ตรงกับเงื่อนไข
              </p>
            ) : (
              <div className="space-y-4">
                {unifiedHistoryGroups.map((group) => (
                  <div key={group.month} className="space-y-1.5">
                    <div className="flex items-center justify-between rounded-xl bg-[#FBF1EC] px-3 py-1.5 text-xs">
                      <span className="font-semibold text-[#1A1A1A]">
                        {formatThaiMonth(group.month)} ({group.items.length})
                      </span>
                      <span className="text-[11px] font-medium">
                        {group.totalIncome > 0 && (
                          <span className="text-emerald-600">
                            +{formatBaht(group.totalIncome)}
                          </span>
                        )}
                        {group.totalIncome > 0 && group.totalExpense > 0 && (
                          <span className="mx-1 text-[#9CA3AF]">/</span>
                        )}
                        {group.totalExpense > 0 && (
                          <span className="text-rose-600">
                            -{formatBaht(group.totalExpense)}
                          </span>
                        )}
                      </span>
                    </div>

                    <ul className="divide-y divide-[#E5E7EB]">
                      {group.items.map((item) => (
                        <li
                          key={`${item.kind}:${item.id}`}
                          className="flex items-center justify-between gap-2.5 py-2.5"
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span
                              className="mt-1 h-3 w-3 shrink-0 rounded-full"
                              style={{ backgroundColor: item.categoryColor }}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#1A1A1A]">
                                {item.title}
                              </p>
                              <p className="truncate text-[11px] text-[#4B5563]">
                                {formatThaiDate(item.date)}
                                {item.subtitle ? ` · ${item.subtitle}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={cn(
                                'text-sm font-semibold',
                                item.type === 'income'
                                  ? 'text-emerald-600'
                                  : 'text-rose-600',
                              )}
                            >
                              {item.type === 'income' ? '+' : '-'}
                              {formatBaht(item.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleEditHistoryItem(item)}
                              className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-gray-50 hover:text-[#1A1A1A]"
                              aria-label="แก้ไขรายการ"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteHistoryItem(item)}
                              className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-rose-50 hover:text-rose-600"
                              aria-label="ลบรายการ"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'fixed' && (
        <>
          <div className="overflow-hidden rounded-[26px] bg-[#171a1d] text-white shadow-lg">
            <div className="px-5 pb-4 pt-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                  <CalendarDays className="h-4 w-4" />
                  <span>รายจ่ายประจำ · {formatThaiMonth(fixedMonth)}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFixedMonth((m) => shiftYearMonth(m, -1))}
                    className="rounded-lg p-1 text-[#AAB2BD] hover:bg-white/10 hover:text-white"
                    aria-label="เดือนก่อนหน้า"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFixedMonth((m) => shiftYearMonth(m, 1))}
                    className="rounded-lg p-1 text-[#AAB2BD] hover:bg-white/10 hover:text-white"
                    aria-label="เดือนถัดไป"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p className="mt-1 text-[10px] text-[#9CA3AF]">
                รวมรายจ่ายประจำและรายการผ่อนชำระที่ยังไม่ครบงวด (แยกจากรายรับ)
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-[10px] text-[#AAB2BD]">ยอดรวมต้องจ่าย</p>
                  <p className="mt-1 text-lg font-bold text-white">
                    {formatBaht(monthlyObligations.totalScheduled)}
                  </p>
                </div>
                <div className="border-x border-white/10">
                  <p className="text-[10px] text-[#AAB2BD]">จ่ายแล้ว</p>
                  <p className="mt-1 text-lg font-bold text-emerald-400">
                    {formatBaht(monthlyObligations.totalPaid)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#AAB2BD]">เหลือต้องจ่าย</p>
                  <p className="mt-1 text-lg font-bold text-amber-400">
                    {formatBaht(monthlyObligations.totalRemaining)}
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#AAB2BD]">
                  <span>
                    {monthlyObligations.paidCount}/{monthlyObligations.totalCount}{' '}
                    รายการ
                  </span>
                  <span>{monthlyObligations.progressPercent}% เสร็จสิ้น</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all"
                    style={{ width: `${monthlyObligations.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-white/10 p-2">
              <button
                type="button"
                onClick={() => {
                  resetFixedForm()
                  setFixedFormOpen(true)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white py-3 text-sm font-bold text-[#C15F37]"
              >
                <Plus className="h-4 w-4" /> เพิ่มรายการ
              </button>
              <button
                type="button"
                onClick={() => setTab('entry')}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 py-3 text-sm font-bold text-white"
              >
                <History className="h-4 w-4" /> ประวัติการจ่าย
              </button>
            </div>
          </div>

          {(fixedFormOpen || editingFixedId) && (
            <form
              onSubmit={handleFixedSubmit}
              className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#1A1A1A]">
                  <ReceiptText className="h-4 w-4 text-[#C15F37]" />
                  {editingFixedId ? 'แก้ไขรายจ่ายประจำ' : 'เพิ่มรายจ่ายประจำ'}
                </h2>
                {editingFixedId && (
                  <button
                    type="button"
                    onClick={resetFixedForm}
                    className="text-xs font-medium text-[#4B5563]"
                  >
                    ยกเลิก
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {FIXED_EXPENSE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setFixedPreset(preset)
                      if (preset !== 'อื่นๆ') setFixedName(preset)
                    }}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[11px] font-medium',
                      fixedPreset === preset
                        ? 'border-[#C15F37] bg-[#FBF1EC] text-[#A84D2C]'
                        : 'border-[#E5E7EB] bg-white text-[#4B5563]',
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                    ชื่อรายการ
                  </label>
                  <input
                    type="text"
                    value={fixedName}
                    onChange={(e) => setFixedName(e.target.value)}
                    placeholder="เช่น ค่าหอ, ค่าเน็ต AIS"
                    required
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                    ยอดจ่ายต่อเดือน (฿)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={fixedAmount}
                    onChange={(e) => setFixedAmount(e.target.value)}
                    placeholder="500"
                    required
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                    กำหนดจ่ายทุกวันที่ (1–31)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="31"
                    value={fixedDueDay}
                    onChange={(e) => setFixedDueDay(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                    หมวดเงินที่ใช้
                  </label>
                  <select
                    value={fixedCategoryId}
                    onChange={(e) => setFixedCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                  หมายเหตุ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={fixedNote}
                  onChange={(e) => setFixedNote(e.target.value)}
                  placeholder="เช่น จ่ายผ่าน Mobile Banking"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>

              {fixedError && (
                <p className="text-xs font-medium text-rose-600">{fixedError}</p>
              )}
              {fixedFeedback && (
                <p className="text-xs font-medium text-emerald-700">
                  {fixedFeedback}
                </p>
              )}

              <button
                type="submit"
                disabled={expenseCategories.length === 0}
                className="w-full rounded-xl bg-[#C15F37] py-2.5 text-sm font-semibold text-white hover:bg-[#A84D2C] disabled:opacity-50"
              >
                {editingFixedId ? 'บันทึกการแก้ไข' : 'เพิ่มรายจ่ายประจำ'}
              </button>
            </form>
          )}

            <div className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#1A1A1A]">
                  รายการต้องจ่ายเดือน {formatThaiMonth(fixedMonth)} (
                  {monthlyObligations.totalCount})
                </h3>
                {fixedFeedback && (
                  <span className="text-[10px] font-medium text-emerald-700">
                    อัปเดตแล้ว
                  </span>
                )}
              </div>

              {fixedFeedback && (
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                  {fixedFeedback}
                </p>
              )}

              {creditTikTokFixedExpenses.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[#EED8CC] bg-[#FBF1EC] p-3">
                  <p className="text-xs text-[#4B5563]">
                    พบ Credit TikTok {creditTikTokFixedExpenses.length} รายการ
                    ที่กำหนดให้เป็นผ่อนชำระ 6 งวดได้
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleConvertCreditTikTok()}
                    disabled={convertingCreditTikTok}
                    className="w-full rounded-xl bg-[#C15F37] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#A84D2C]"
                  >
                    {convertingCreditTikTok
                      ? 'กำลังย้ายรายการ...'
                      : 'ย้าย Credit TikTok เป็นผ่อน 6 งวด'}
                  </button>
                  {fixedError && (
                    <p className="text-xs font-medium text-rose-600">{fixedError}</p>
                  )}
                </div>
              )}

              {monthlyObligations.totalCount === 0 ? (
                <p className="py-6 text-center text-xs text-[#9CA3AF]">
                  ยังไม่มีรายจ่ายประจำหรือรายการผ่อนชำระ เช่น ค่าหอ ค่าน้ำ ค่าไฟ ค่าเน็ต
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-[#C15F37]">
                        ยังไม่จ่าย ({monthlyObligations.unpaidItems.length})
                      </h4>
                      <span className="text-[11px] font-semibold text-[#4B5563]">
                        รวม {formatBaht(monthlyObligations.totalRemaining)}
                      </span>
                    </div>
                    {monthlyObligations.unpaidItems.length === 0 ? (
                      <p className="rounded-xl bg-emerald-50/70 py-3 text-center text-xs font-medium text-emerald-700">
                        จ่ายครบทุกรายการแล้ว 🎉
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {monthlyObligations.unpaidItems.map(renderObligationRow)}
                      </ul>
                    )}
                  </div>

                  {monthlyObligations.paidItems.length > 0 && (
                    <div className="space-y-2 border-t border-[#E5E7EB] pt-3">
                      <div className="flex items-center justify-between">
                        <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          จ่ายแล้ว ({monthlyObligations.paidItems.length})
                        </h4>
                        <span className="text-[11px] font-semibold text-emerald-700">
                          รวม {formatBaht(monthlyObligations.totalPaid)}
                        </span>
                      </div>
                      <ul className="space-y-2">
                        {monthlyObligations.paidItems.map(renderObligationRow)}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
        </>
      )}

      {tab === 'installments' && (
        <>
          <form
            onSubmit={handleInstallmentSubmit}
            className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm"
          >
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#1A1A1A]">
                <CreditCard className="h-4 w-4 text-[#C15F37]" />
                {editingInstallmentId ? 'แก้ไขรายการผ่อนชำระ' : 'เพิ่มรายการผ่อนชำระ'}
              </h2>
              <p className="mt-0.5 text-[11px] text-[#4B5563]">
                ยอดผ่อนจะถูกนำไปรวมในรายจ่ายเฉพาะเดือนที่กดจ่ายจริงเท่านั้น
                ไม่นำยอดหนี้ทั้งหมดไปนับเป็นรายจ่ายล่วงหน้า
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                ชื่อรายการผ่อน
              </label>
              <input
                type="text"
                value={instName}
                onChange={(e) => setInstName(e.target.value)}
                placeholder="เช่น iPhone, Credit TikTok, มอเตอร์ไซค์"
                required
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                รูปแบบการกำหนดยอดผ่อน
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E5E7EB] bg-gray-50 p-1">
                <button
                  type="button"
                  onClick={() => setInstMode('auto')}
                  className={cn(
                    'rounded-lg py-2 text-xs font-semibold transition-colors',
                    instMode === 'auto'
                      ? 'bg-white text-[#C15F37] shadow-sm'
                      : 'text-[#4B5563]',
                  )}
                >
                  เฉลี่ยอัตโนมัติ
                </button>
                <button
                  type="button"
                  onClick={() => setInstMode('custom')}
                  className={cn(
                    'rounded-lg py-2 text-xs font-semibold transition-colors',
                    instMode === 'custom'
                      ? 'bg-white text-[#C15F37] shadow-sm'
                      : 'text-[#4B5563]',
                  )}
                >
                  กำหนดยอดเอง
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                  {instMode === 'auto'
                    ? 'ยอดหนี้ทั้งหมด (฿)'
                    : 'ยอดหนี้ทั้งหมด (฿, ไม่บังคับ)'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={instTotalAmount}
                  onChange={(e) => setInstTotalAmount(e.target.value)}
                  placeholder="เช่น 1465"
                  required={instMode === 'auto'}
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
              {instMode === 'custom' ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                    ยอดที่ต้องการจ่าย/เดือน (฿)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={instMonthly}
                    onChange={(e) => setInstMonthly(e.target.value)}
                    placeholder="เช่น 250"
                    required
                    className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                  />
                </div>
              ) : (
                <div className="flex flex-col justify-center rounded-xl border border-[#EED8CC] bg-[#FBF1EC] px-3 py-2">
                  <span className="text-[10px] text-[#4B5563]">
                    ยอดเฉลี่ยต่อเดือน
                  </span>
                  <span className="text-sm font-bold text-[#C15F37]">
                    {installmentPlanPreview
                      ? formatBaht(installmentPlanPreview.monthlyAmount)
                      : '—'}
                  </span>
                </div>
              )}
            </div>

            {installmentPlanPreview && (
              <div className="space-y-1 rounded-xl border border-[#EED8CC] bg-[#FBF1EC]/70 px-3 py-2.5 text-[11px] text-[#4B5563]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    ยอดผ่อนต่องวด:{' '}
                    <strong className="text-[#1A1A1A]">
                      {formatBaht(installmentPlanPreview.monthlyAmount)}
                    </strong>
                  </span>
                  <span>
                    งวดสุดท้าย:{' '}
                    <strong className="text-[#C15F37]">
                      {formatBaht(installmentPlanPreview.lastInstallmentAmount)}
                    </strong>
                  </span>
                </div>
                <p className="text-[10px]">
                  ยอดหนี้รวม {formatBaht(installmentPlanPreview.totalAmount)} ·{' '}
                  {installmentPlanPreview.mode === 'auto'
                    ? `เฉลี่ย ${installmentPlanPreview.totalInstallments} งวด`
                    : `คำนวณงวดสุดท้ายอัตโนมัติ (คาดว่าจะครบในประมาณ ${installmentPlanPreview.estimatedPayoffMonths} เดือน)`}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
                  จำนวนเดือนที่ผ่อน
                </label>
                <select
                  value={['3', '6', '9', '12'].includes(instTotal) ? instTotal : 'custom'}
                  onChange={(e) => setInstTotal(e.target.value === 'custom' ? '' : e.target.value)}
                  className="w-full rounded-xl border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                >
                  <option value="3">3 เดือน</option>
                  <option value="6">6 เดือน</option>
                  <option value="9">9 เดือน</option>
                  <option value="12">12 เดือน</option>
                  <option value="custom">กำหนดเอง</option>
                </select>
                {!['3', '6', '9', '12'].includes(instTotal) && (
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    value={instTotal}
                    onChange={(e) => setInstTotal(e.target.value)}
                    placeholder="จำนวนเดือน"
                    required
                    className="mt-2 w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
                  จ่ายแล้ว (งวด)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={instPaid}
                  onChange={(e) => setInstPaid(e.target.value)}
                  disabled={Boolean(editingInstallmentId)}
                  className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37] disabled:bg-gray-100 disabled:text-[#6B7280]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
                  วันจ่าย (1–31)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="31"
                  step="1"
                  value={instDueDay}
                  onChange={(e) => setInstDueDay(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                  หมวดเงินที่ใช้
                </label>
                <select
                  value={instCategoryId}
                  onChange={(e) => setInstCategoryId(e.target.value)}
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
                  value={instNote}
                  onChange={(e) => setInstNote(e.target.value)}
                  placeholder="เช่น ผ่อน 0%"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
            </div>

            {instError && (
              <p className="text-xs font-medium text-rose-600">{instError}</p>
            )}
            {instFeedback && (
              <p className="text-xs font-medium text-emerald-700">
                {instFeedback}
              </p>
            )}

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={expenseCategories.length === 0}
                className="flex-1 rounded-xl bg-[#C15F37] py-2.5 text-sm font-semibold text-white hover:bg-[#A84D2C] disabled:opacity-50"
              >
                {editingInstallmentId ? 'บันทึกการแก้ไข' : 'เพิ่มรายการผ่อนชำระ'}
              </button>
              {editingInstallmentId && (
                <button
                  type="button"
                  onClick={cancelEditInstallment}
                  className="rounded-xl border border-[#E5E7EB] px-4 py-2.5 text-sm font-semibold text-[#4B5563]"
                >
                  ยกเลิก
                </button>
              )}
            </div>
          </form>

          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EED8CC] bg-[#FBF1EC] p-3.5 text-center shadow-sm">
            <div>
              <p className="text-[10px] text-[#4B5563]">หนี้ผ่อนคงเหลือรวม</p>
              <p className="mt-0.5 text-sm font-bold text-[#1A1A1A]">
                {formatBaht(totalRemainingDebtAll)}
              </p>
            </div>
            <div className="border-x border-[#EED8CC]">
              <p className="text-[10px] text-[#4B5563]">ยังไม่จ่ายเดือนนี้</p>
              <p className="mt-0.5 text-sm font-bold text-[#C15F37]">
                {unpaidActiveInstallments.length} รายการ
              </p>
            </div>
            <div>
              <p className="text-[10px] text-[#4B5563]">จ่ายแล้วเดือนนี้</p>
              <p className="mt-0.5 text-sm font-bold text-emerald-700">
                {paidActiveInstallments.length} รายการ
              </p>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-[#1A1A1A]">
              กำลังผ่อนอยู่ ({activeInstallments.length})
            </h3>
            {activeInstallments.length === 0 ? (
              <p className="py-5 text-center text-xs text-[#9CA3AF]">
                ไม่มีรายการที่กำลังผ่อนชำระ
              </p>
            ) : (
              <>
                {[
                  {
                    key: 'unpaid',
                    title: `ยังไม่จ่ายเดือนนี้ (${unpaidActiveInstallments.length})`,
                    items: unpaidActiveInstallments,
                    titleClass: 'text-[#C15F37]',
                  },
                  {
                    key: 'paid',
                    title: `จ่ายแล้วเดือนนี้ (${paidActiveInstallments.length})`,
                    items: paidActiveInstallments,
                    titleClass: 'text-emerald-700',
                  },
                ]
                  .filter((group) => group.items.length > 0)
                  .map((group) => (
                    <div key={group.key} className="space-y-2">
                      <h4 className={cn('text-xs font-bold', group.titleClass)}>
                        {group.title}
                      </h4>
                      <ul className="space-y-3">
                        {group.items.map((item) => {
                          const paidInstallments = getPaidInstallmentCount(item)
                          const paymentHistory =
                            installmentPaymentHistory.get(item.id) ?? []
                          const detail = computeInstallmentDetail(
                            {
                              ...item,
                              paid_installments: paidInstallments,
                            },
                            paymentHistory,
                          )
                          const cat = categoryMap.get(item.category_id)
                          const paidThisMonth =
                            item.last_paid_month === currentMonth ||
                            paymentHistory.some(
                              (payment) =>
                                payment.date.slice(0, 7) === currentMonth,
                            )
                          return (
                            <li
                              key={item.id}
                              className={cn(
                                'space-y-2.5 rounded-xl border p-3',
                                paidThisMonth
                                  ? 'border-emerald-200 bg-emerald-50/30'
                                  : 'border-[#E5E7EB] bg-gray-50',
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-sm font-semibold text-[#1A1A1A]">
                                      {item.name}
                                    </span>
                                    <span
                                      className={cn(
                                        'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                        paidThisMonth
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-[#FBF1EC] text-[#C15F37]',
                                      )}
                                    >
                                      {paidThisMonth
                                        ? 'จ่ายแล้ว'
                                        : 'ยังไม่จ่าย'}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-[#4B5563]">
                                    งวดนี้ {formatBaht(detail.nextPaymentAmount)} ·
                                    ทุกวันที่ {item.due_day} · หมวด{' '}
                                    {cat?.name ?? 'ไม่ระบุ'}
                                  </p>
                                  {detail.cleanNote && (
                                    <p className="mt-0.5 text-[10px] text-[#6B7280]">
                                      {detail.cleanNote}
                                    </p>
                                  )}
                                </div>

                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => beginEditInstallment(item)}
                                    className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-orange-50 hover:text-[#C15F37]"
                                    aria-label={`แก้ไขรายการผ่อน ${item.name}`}
                                    title="แก้ไขรายการผ่อน"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPaymentModal({
                                        kind: 'installment',
                                        item,
                                      })
                                    }
                                    disabled={paidThisMonth}
                                    className="rounded-xl bg-[#C15F37] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#A84D2C] disabled:cursor-not-allowed disabled:bg-gray-300"
                                  >
                                    {paidThisMonth ? 'จ่ายแล้ว' : 'จ่ายเงิน'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (
                                        window.confirm(
                                          'ต้องการลบรายการผ่อนนี้ใช่ไหม?',
                                        )
                                      ) {
                                        void deleteInstallment(item.id)
                                      }
                                    }}
                                    className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-rose-50 hover:text-rose-600"
                                    aria-label="ลบรายการผ่อน"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div
                                role="progressbar"
                                aria-label={`ความคืบหน้าการผ่อน ${item.name}`}
                                aria-valuemin={0}
                                aria-valuemax={item.total_installments}
                                aria-valuenow={paidInstallments}
                                aria-valuetext={`จ่ายแล้ว ${paidInstallments} จาก ${item.total_installments} งวด`}
                                className="h-2 w-full overflow-hidden rounded-full bg-gray-200"
                              >
                                <div
                                  className="h-full rounded-full bg-[#C15F37] transition-all"
                                  style={{
                                    width: `${detail.progressPercent}%`,
                                  }}
                                />
                              </div>

                              <div className="grid grid-cols-2 gap-1 text-[11px] text-[#4B5563]">
                                <span>
                                  จ่ายแล้ว {paidInstallments}/
                                  {item.total_installments} งวด
                                </span>
                                <span>
                                  เหลือ {detail.remainingInstallments} งวด
                                </span>
                                <span>
                                  ยอดหนี้รวม {formatBaht(detail.totalAmount)}
                                </span>
                                <span className="font-semibold text-[#1A1A1A]">
                                  หนี้คงเหลือ{' '}
                                  {formatBaht(detail.remainingAmount)}
                                </span>
                              </div>

                              <InstallmentPaymentHistory
                                item={item}
                                payments={paymentHistory}
                              />
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  ))}
              </>
            )}
          </div>

          {completedInstallments.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                ผ่อนครบแล้ว ({completedInstallments.length})
              </h3>
              <ul className="divide-y divide-emerald-100">
                {completedInstallments.map((item) => (
                  <li key={item.id} className="space-y-2 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#1A1A1A]">
                          {item.name}
                          <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            ผ่อนครบแล้ว
                          </span>
                        </p>
                        <p className="text-[11px] text-[#4B5563]">
                          ครบ {item.total_installments} งวด (งวดละ{' '}
                          {formatBaht(item.monthly_amount)})
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => beginEditInstallment(item)}
                          className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-orange-50 hover:text-[#C15F37]"
                          aria-label={`แก้ไขรายการผ่อน ${item.name}`}
                          title="แก้ไขรายการผ่อน"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('ต้องการลบรายการที่ผ่อนครบแล้วใช่ไหม?')) {
                              void deleteInstallment(item.id)
                            }
                          }}
                          className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-rose-50 hover:text-rose-600"
                          aria-label="ลบรายการผ่อน"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <InstallmentPaymentHistory
                      item={item}
                      payments={installmentPaymentHistory.get(item.id) ?? []}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <ConfirmPaymentModal
        open={paymentModal !== null}
        title={paymentModal ? paymentModal.item.name : ''}
        amountLabel={
          paymentModal?.kind === 'installment' ? 'ยอดผ่อนงวดนี้' : 'ยอดตั้งไว้'
        }
        subtitleHint={
          paymentModal?.kind === 'installment'
            ? (() => {
                const payments =
                  installmentPaymentHistory.get(paymentModal.item.id) ?? []
                const paidCount = getPaidInstallmentCount(paymentModal.item)
                const detail = computeInstallmentDetail(
                  { ...paymentModal.item, paid_installments: paidCount },
                  payments,
                )
                const nextTerm = Math.min(
                  paymentModal.item.total_installments,
                  paidCount + 1,
                )
                return `งวดที่ ${nextTerm}/${paymentModal.item.total_installments} · หนี้คงเหลือ ${formatBaht(detail.remainingAmount)} (จ่ายเฉพาะงวดนี้ ไม่ใช่ยอดหนี้ทั้งหมด)`
              })()
            : undefined
        }
        defaultAmount={
          paymentModal
            ? paymentModal.kind === 'fixed'
              ? paymentModal.item.amount
              : (() => {
                  const payments =
                    installmentPaymentHistory.get(paymentModal.item.id) ?? []
                  const detail = computeInstallmentDetail(
                    {
                      ...paymentModal.item,
                      paid_installments: getPaidInstallmentCount(
                        paymentModal.item,
                      ),
                    },
                    payments,
                  )
                  return detail.nextPaymentAmount > 0
                    ? detail.nextPaymentAmount
                    : paymentModal.item.monthly_amount
                })()
            : 0
        }
        defaultCategoryId={
          paymentModal ? paymentModal.item.category_id : ''
        }
        defaultNote={paymentModal ? paymentModal.item.name : ''}
        categories={allCategories}
        onClose={() => setPaymentModal(null)}
        onConfirm={handleConfirmPayment}
      />
    </section>
  )
}
