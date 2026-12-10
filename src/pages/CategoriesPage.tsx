import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router-dom'
import confetti from 'canvas-confetti'
import {
  Banknote,
  Check,
  Eye,
  EyeOff,
  Landmark,
  Pencil,
  PiggyBank,
  Plus,
  Smartphone,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import {
  db,
  type AccountRecord,
  type AccountType,
  type CategoryRecord,
  type GoalRecord,
  type TransactionRecord,
} from '../db'
import {
  addAccount,
  addCategory,
  addGoal,
  deleteAccount,
  deleteGoal,
  depositToGoal,
  seedStarterAccounts,
  updateAccount,
  updateCategory,
} from '../db/repository'
import {
  computeAccountBalances,
  computeGoalProgress,
} from '../lib/calculations'
import { cn, formatBaht, formatThaiDate } from '../lib/format'

const COLOR_PALETTE = [
  '#C15F37',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
  '#3b82f6',
  '#10b981',
  '#eab308',
  '#64748b',
] as const

const ACCOUNT_TYPE_META: Record<
  AccountType,
  { label: string; Icon: typeof Banknote }
> = {
  cash: { label: 'เงินสด', Icon: Banknote },
  bank: { label: 'ธนาคาร', Icon: Landmark },
  ewallet: { label: 'e-Wallet', Icon: Smartphone },
}

export function CategoriesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const paramTab = searchParams.get('tab')
  const [mainTab, setMainTab] = useState<'categories' | 'accounts' | 'goals'>(
    paramTab === 'accounts' || paramTab === 'goals' ? paramTab : 'categories',
  )

  useEffect(() => {
    if (
      paramTab === 'categories' ||
      paramTab === 'accounts' ||
      paramTab === 'goals'
    ) {
      setMainTab(paramTab)
    }
  }, [paramTab])

  function switchMainTab(next: 'categories' | 'accounts' | 'goals') {
    setMainTab(next)
    setSearchParams(next === 'categories' ? {} : { tab: next }, {
      replace: true,
    })
  }

  // Categories state
  const [activeType, setActiveType] = useState<'expense' | 'income'>('expense')
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(COLOR_PALETTE[0])
  const [error, setError] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState<string>(COLOR_PALETTE[0])

  // Accounts state
  const [accName, setAccName] = useState('')
  const [accType, setAccType] = useState<AccountType>('cash')
  const [accInitial, setAccInitial] = useState('')
  const [editingAccId, setEditingAccId] = useState<string | null>(null)
  const [accError, setAccError] = useState<string | null>(null)

  // Goals state
  const [goalName, setGoalName] = useState('')
  const [goalTarget, setGoalTarget] = useState('')
  const [goalSaved, setGoalSaved] = useState('')
  const [goalDeadline, setGoalDeadline] = useState('')
  const [goalError, setGoalError] = useState<string | null>(null)
  const [depositDrafts, setDepositDrafts] = useState<Record<string, string>>({})

  const categories = useLiveQuery(
    () =>
      db.categories
        .filter((c) => !c.deleted && c.type === activeType)
        .toArray(),
    [activeType],
    [] as CategoryRecord[],
  )
  const accounts = useLiveQuery(
    () => db.accounts.filter((a) => !a.deleted).toArray(),
    [],
    [] as AccountRecord[],
  )
  const transactions = useLiveQuery(
    () => db.transactions.filter((t) => !t.deleted).toArray(),
    [],
    [] as TransactionRecord[],
  )
  const goals = useLiveQuery(
    () => db.goals.filter((g) => !g.deleted).toArray(),
    [],
    [] as GoalRecord[],
  )

  const sortedCategories = [...categories].sort((a, b) => {
    if (a.is_archived !== b.is_archived) return a.is_archived ? 1 : -1
    return a.name.localeCompare(b.name, 'th')
  })

  const accountBalances = useMemo(
    () => computeAccountBalances(accounts, transactions),
    [accounts, transactions],
  )

  const totalAccountsBalance = useMemo(
    () => accountBalances.reduce((sum, a) => sum + a.currentBalance, 0),
    [accountBalances],
  )

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await addCategory({ name, type: activeType, color })
      setName('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เพิ่มหมวดหมู่ไม่สำเร็จ')
    }
  }

  function startEditCategory(cat: CategoryRecord) {
    setEditingId(cat.id)
    setEditName(cat.name)
    setEditColor(cat.color)
    setError(null)
  }

  async function saveEditCategory(id: string) {
    setError(null)
    try {
      await updateCategory(id, { name: editName, color: editColor })
      setEditingId(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'แก้ไขหมวดหมู่ไม่สำเร็จ')
    }
  }

  async function toggleArchive(cat: CategoryRecord) {
    await updateCategory(cat.id, { is_archived: !cat.is_archived })
  }

  async function handleAccountSubmit(e: FormEvent) {
    e.preventDefault()
    setAccError(null)
    try {
      const initBal = Number(accInitial || 0)
      if (editingAccId) {
        await updateAccount(editingAccId, {
          name: accName,
          type: accType,
          initial_balance: initBal,
        })
        setEditingAccId(null)
      } else {
        await addAccount({
          name: accName,
          type: accType,
          initial_balance: initBal,
        })
      }
      setAccName('')
      setAccInitial('')
      setAccType('cash')
    } catch (err) {
      setAccError(err instanceof Error ? err.message : 'บันทึกบัญชีไม่สำเร็จ')
    }
  }

  async function handleGoalSubmit(e: FormEvent) {
    e.preventDefault()
    setGoalError(null)
    try {
      await addGoal({
        name: goalName,
        target_amount: Number(goalTarget),
        saved_amount: Number(goalSaved || 0),
        deadline: goalDeadline || null,
      })
      setGoalName('')
      setGoalTarget('')
      setGoalSaved('')
      setGoalDeadline('')
    } catch (err) {
      setGoalError(err instanceof Error ? err.message : 'บันทึกเป้าหมายไม่สำเร็จ')
    }
  }

  async function handleDeposit(goalId: string, amount: number) {
    setGoalError(null)
    try {
      const { completedNow } = await depositToGoal(goalId, amount)
      setDepositDrafts((prev) => ({ ...prev, [goalId]: '' }))
      if (completedNow) {
        void confetti({ particleCount: 70, spread: 65, origin: { y: 0.7 } })
      }
    } catch (err) {
      setGoalError(err instanceof Error ? err.message : 'เติมเงินเป้าหมายไม่สำเร็จ')
    }
  }

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[#E5E7EB] bg-gray-50 p-1">
        <button
          type="button"
          onClick={() => switchMainTab('categories')}
          className={cn(
            'rounded-xl py-2 text-xs font-semibold transition-colors',
            mainTab === 'categories'
              ? 'bg-white text-[#1A1A1A] shadow-sm'
              : 'text-[#4B5563]',
          )}
        >
          หมวดหมู่
        </button>
        <button
          type="button"
          onClick={() => switchMainTab('accounts')}
          className={cn(
            'rounded-xl py-2 text-xs font-semibold transition-colors',
            mainTab === 'accounts'
              ? 'bg-white text-[#1A1A1A] shadow-sm'
              : 'text-[#4B5563]',
          )}
        >
          บัญชี/กระเป๋า
        </button>
        <button
          type="button"
          onClick={() => switchMainTab('goals')}
          className={cn(
            'rounded-xl py-2 text-xs font-semibold transition-colors',
            mainTab === 'goals'
              ? 'bg-white text-[#1A1A1A] shadow-sm'
              : 'text-[#4B5563]',
          )}
        >
          เป้าออม/ซ่อมรถ
        </button>
      </div>

      {mainTab === 'categories' && (
        <>
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[#E5E7EB] bg-gray-50 p-1">
            <button
              type="button"
              onClick={() => {
                setActiveType('expense')
                setEditingId(null)
              }}
              className={cn(
                'rounded-xl py-2 text-xs font-semibold transition-colors',
                activeType === 'expense'
                  ? 'bg-white text-rose-600 shadow-sm'
                  : 'text-[#4B5563]',
              )}
            >
              หมวดรายจ่าย
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveType('income')
                setEditingId(null)
              }}
              className={cn(
                'rounded-xl py-2 text-xs font-semibold transition-colors',
                activeType === 'income'
                  ? 'bg-white text-emerald-600 shadow-sm'
                  : 'text-[#4B5563]',
              )}
            >
              หมวดรายรับ
            </button>
          </div>

          <form
            onSubmit={handleAddCategory}
            className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm"
          >
            <h2 className="text-sm font-semibold text-[#1A1A1A]">
              เพิ่มหมวดหมู่{activeType === 'expense' ? 'รายจ่าย' : 'รายรับ'}
            </h2>

            <div className="flex gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ชื่อหมวดหมู่ เช่น ค่ากาแฟ"
                className="flex-1 rounded-xl border border-[#E5E7EB] px-3 py-2 text-sm text-[#1A1A1A] outline-none focus:border-[#C15F37]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[#C15F37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A84D2C]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                เพิ่ม
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`เลือกสี ${c}`}
                  className={cn(
                    'h-6 w-6 rounded-full border-2 transition-transform',
                    color === c
                      ? 'scale-110 border-[#1A1A1A]'
                      : 'border-transparent',
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-600">{error}</p>
            )}
          </form>

          <div className="space-y-2 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1A1A1A]">
                รายการหมวดหมู่ ({sortedCategories.length})
              </h3>
              <span className="text-[11px] text-[#9CA3AF]">
                ซ่อนไว้ = ไม่แสดงตอนจดใหม่
              </span>
            </div>

            {sortedCategories.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">
                ยังไม่มีหมวดหมู่
              </p>
            ) : (
              <ul className="divide-y divide-[#E5E7EB]">
                {sortedCategories.map((cat) => (
                  <li key={cat.id} className="py-2.5">
                    {editingId === cat.id ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="flex-1 rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-sm text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                          />
                          <button
                            type="button"
                            onClick={() => saveEditCategory(cat.id)}
                            className="rounded-lg bg-[#C15F37] p-1.5 text-white"
                            aria-label="บันทึก"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg bg-gray-100 p-1.5 text-[#4B5563]"
                            aria-label="ยกเลิก"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {COLOR_PALETTE.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setEditColor(c)}
                              className={cn(
                                'h-5 w-5 rounded-full border-2',
                                editColor === c
                                  ? 'border-[#1A1A1A]'
                                  : 'border-transparent',
                              )}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span
                            className={cn(
                              'text-sm font-medium',
                              cat.is_archived
                                ? 'text-[#9CA3AF] line-through'
                                : 'text-[#1A1A1A]',
                            )}
                          >
                            {cat.name}
                          </span>
                          {cat.is_archived && (
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] text-[#4B5563]">
                              ซ่อนอยู่
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditCategory(cat)}
                            className="rounded-lg p-1.5 text-[#4B5563] hover:bg-gray-50 hover:text-[#1A1A1A]"
                            aria-label={`แก้ไข ${cat.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleArchive(cat)}
                            className="rounded-lg p-1.5 text-[#4B5563] hover:bg-gray-50 hover:text-[#1A1A1A]"
                            aria-label={
                              cat.is_archived ? 'แสดงหมวดหมู่' : 'ซ่อนหมวดหมู่'
                            }
                            title={
                              cat.is_archived ? 'แสดงหมวดหมู่' : 'ซ่อนหมวดหมู่'
                            }
                          >
                            {cat.is_archived ? (
                              <Eye className="h-4 w-4" />
                            ) : (
                              <EyeOff className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {mainTab === 'accounts' && (
        <>
          <div className="rounded-2xl border border-[#C15F37]/25 bg-[#FBF1EC] p-4 shadow-sm">
            <p className="text-xs font-medium text-[#4B5563]">
              ยอดรวมทุกกระเป๋า
            </p>
            <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
              {formatBaht(totalAccountsBalance)}
            </p>
            <p className="mt-1 text-[11px] text-[#4B5563]">
              คำนวณจากยอดตั้งต้น + รายรับ − รายจ่ายที่เลือกบัญชีนั้น
            </p>
          </div>

          <form
            onSubmit={handleAccountSubmit}
            className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#1A1A1A]">
                {editingAccId ? 'แก้ไขบัญชี/กระเป๋า' : 'เพิ่มบัญชี/กระเป๋า'}
              </h2>
              {editingAccId ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingAccId(null)
                    setAccName('')
                    setAccInitial('')
                  }}
                  className="text-xs font-medium text-[#4B5563]"
                >
                  ยกเลิก
                </button>
              ) : (
                accounts.length === 0 && (
                  <button
                    type="button"
                    onClick={() => void seedStarterAccounts()}
                    className="text-xs font-semibold text-[#C15F37] hover:underline"
                  >
                    สร้างชุดเริ่มต้น (3 กระเป๋า)
                  </button>
                )
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['cash', 'bank', 'ewallet'] as AccountType[]).map((t) => {
                const { label, Icon } = ACCOUNT_TYPE_META[t]
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAccType(t)}
                    className={cn(
                      'flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-semibold',
                      accType === t
                        ? 'border-[#C15F37] bg-[#FBF1EC] text-[#A84D2C]'
                        : 'border-[#E5E7EB] text-[#4B5563]',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                  ชื่อบัญชี
                </label>
                <input
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="เช่น กสิกร, TrueMoney"
                  required
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                  ยอดตั้งต้น (บาท)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={accInitial}
                  onChange={(e) => setAccInitial(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
            </div>

            {accError && (
              <p className="text-xs font-medium text-rose-600">{accError}</p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-[#C15F37] py-2.5 text-sm font-semibold text-white hover:bg-[#A84D2C]"
            >
              {editingAccId ? 'บันทึกการแก้ไข' : 'เพิ่มบัญชี/กระเป๋า'}
            </button>
          </form>

          <div className="space-y-2 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-[#1A1A1A]">
              กระเป๋าทั้งหมด ({accountBalances.length})
            </h3>
            {accountBalances.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">
                ยังไม่มีบัญชี กด “สร้างชุดเริ่มต้น” หรือเพิ่มด้านบนได้เลย
              </p>
            ) : (
              <ul className="divide-y divide-[#E5E7EB]">
                {accountBalances.map(({ account, currentBalance }) => {
                  const { label, Icon } = ACCOUNT_TYPE_META[account.type]
                  return (
                    <li
                      key={account.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FBF1EC] text-[#C15F37]">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#1A1A1A]">
                            {account.name}
                          </p>
                          <p className="text-[11px] text-[#4B5563]">
                            {label} · ตั้งต้น{' '}
                            {formatBaht(account.initial_balance)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <span
                          className={cn(
                            'text-sm font-bold',
                            currentBalance >= 0
                              ? 'text-emerald-600'
                              : 'text-rose-600',
                          )}
                        >
                          {formatBaht(currentBalance)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccId(account.id)
                            setAccName(account.name)
                            setAccType(account.type)
                            setAccInitial(String(account.initial_balance))
                          }}
                          className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-gray-50 hover:text-[#1A1A1A]"
                          aria-label="แก้ไขบัญชี"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('ต้องการลบบัญชีนี้ใช่ไหม?')) {
                              void deleteAccount(account.id)
                            }
                          }}
                          className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-rose-50 hover:text-rose-600"
                          aria-label="ลบบัญชี"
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

      {mainTab === 'goals' && (
        <>
          <form
            onSubmit={handleGoalSubmit}
            className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1A1A1A]">
                สร้างเป้าหมายการออม
              </h2>
              <button
                type="button"
                onClick={() => {
                  setGoalName('กองทุนซ่อมรถ / เปลี่ยนยาง')
                  setGoalTarget('5000')
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-[#C15F37] hover:bg-[#FBF1EC]"
              >
                <Wrench className="h-3 w-3" />
                กองทุนซ่อมรถ
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563]">
                ชื่อเป้าหมาย
              </label>
              <input
                type="text"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                placeholder="เช่น กองทุนซ่อมรถ, เงินสำรองฉุกเฉิน"
                required
                className="w-full rounded-xl border border-[#E5E7EB] px-3 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
                  เป้าหมาย (฿)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="1"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="5000"
                  required
                  className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs font-semibold text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
                  มีอยู่แล้ว (฿)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="1"
                  value={goalSaved}
                  onChange={(e) => setGoalSaved(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-[#E5E7EB] px-2.5 py-2 text-xs text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#4B5563]">
                  กำหนดส่ง
                </label>
                <input
                  type="date"
                  value={goalDeadline}
                  onChange={(e) => setGoalDeadline(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E7EB] px-2 py-2 text-[11px] text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                />
              </div>
            </div>

            {goalError && (
              <p className="text-xs font-medium text-rose-600">{goalError}</p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-[#C15F37] py-2.5 text-sm font-semibold text-white hover:bg-[#A84D2C]"
            >
              เพิ่มเป้าหมาย
            </button>
          </form>

          <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#1A1A1A]">
              <PiggyBank className="h-4 w-4 text-[#C15F37]" />
              เป้าหมายทั้งหมด ({goals.length})
            </h3>

            {goals.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">
                ยังไม่มีเป้าหมาย กด “กองทุนซ่อมรถ” ด้านบนเพื่อเริ่มเก็บเงินได้เลย
              </p>
            ) : (
              <ul className="space-y-3">
                {goals.map((g) => {
                  const prog = computeGoalProgress(g)
                  const draft = depositDrafts[g.id] ?? ''
                  return (
                    <li
                      key={g.id}
                      className="space-y-2 rounded-xl border border-[#E5E7EB] bg-gray-50 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#1A1A1A]">
                            {g.name}
                          </p>
                          <p className="text-[11px] text-[#4B5563]">
                            ออมแล้ว {formatBaht(g.saved_amount)} /{' '}
                            {formatBaht(g.target_amount)} ({prog.percent}%)
                            {g.deadline
                              ? ` · ครบกำหนด ${formatThaiDate(g.deadline)}`
                              : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('ลบเป้าหมายนี้ใช่ไหม?')) {
                              void deleteGoal(g.id)
                            }
                          }}
                          className="rounded-lg p-1 text-[#9CA3AF] hover:bg-rose-50 hover:text-rose-600"
                          aria-label="ลบเป้าหมาย"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-200">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            prog.isCompleted ? 'bg-emerald-500' : 'bg-[#C15F37]',
                          )}
                          style={{ width: `${prog.percent}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleDeposit(g.id, 100)}
                          className="rounded-lg border border-[#C15F37]/30 bg-[#FBF1EC] px-2.5 py-1 text-[11px] font-semibold text-[#A84D2C] hover:bg-orange-50"
                        >
                          +฿100
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeposit(g.id, 500)}
                          className="rounded-lg border border-[#C15F37]/30 bg-[#FBF1EC] px-2.5 py-1 text-[11px] font-semibold text-[#A84D2C] hover:bg-orange-50"
                        >
                          +฿500
                        </button>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="1"
                          value={draft}
                          onChange={(e) =>
                            setDepositDrafts((prev) => ({
                              ...prev,
                              [g.id]: e.target.value,
                            }))
                          }
                          placeholder="ยอดอื่น"
                          className="w-20 rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] text-[#1A1A1A] outline-none focus:border-[#C15F37]"
                        />
                        {Number(draft) > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleDeposit(g.id, Number(draft))
                            }
                            className="rounded-lg bg-[#C15F37] px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            เติม
                          </button>
                        )}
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
