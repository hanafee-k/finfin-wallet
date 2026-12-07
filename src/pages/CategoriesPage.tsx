import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Eye, EyeOff, Pencil, Plus, Check, X } from 'lucide-react'
import { db, type CategoryRecord } from '../db'
import { addCategory, updateCategory } from '../db/repository'
import { cn } from '../lib/format'

const COLOR_PALETTE = [
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
  '#3b82f6',
  '#06b6d4',
  '#10b981',
  '#eab308',
  '#64748b',
] as const

export function CategoriesPage() {
  const [activeType, setActiveType] = useState<'expense' | 'income'>('expense')
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(COLOR_PALETTE[0])
  const [error, setError] = useState<string | null>(null)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState<string>(COLOR_PALETTE[0])

  const categories = useLiveQuery(
    () =>
      db.categories
        .filter((c) => !c.deleted && c.type === activeType)
        .toArray(),
    [activeType],
    [] as CategoryRecord[],
  )

  const sortedCategories = [...categories].sort((a, b) => {
    if (a.is_archived !== b.is_archived) return a.is_archived ? 1 : -1
    return a.name.localeCompare(b.name, 'th')
  })

  async function handleAdd(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await addCategory({ name, type: activeType, color })
      setName('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เพิ่มหมวดหมู่ไม่สำเร็จ')
    }
  }

  function startEdit(cat: CategoryRecord) {
    setEditingId(cat.id)
    setEditName(cat.name)
    setEditColor(cat.color)
    setError(null)
  }

  async function saveEdit(id: string) {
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

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">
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
              : 'text-slate-600',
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
              : 'text-slate-600',
          )}
        >
          หมวดรายรับ
        </button>
      </div>

      <form
        onSubmit={handleAdd}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <h2 className="text-sm font-semibold text-slate-900">
          เพิ่มหมวดหมู่{activeType === 'expense' ? 'รายจ่าย' : 'รายรับ'}
        </h2>

        <div className="flex gap-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="ชื่อหมวดหมู่ เช่น ค่ากาแฟ"
            className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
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
                color === c ? 'scale-110 border-slate-900' : 'border-transparent',
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
      </form>

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            รายการหมวดหมู่ ({sortedCategories.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            ซ่อนไว้ = ไม่แสดงตอนจดใหม่
          </span>
        </div>

        {sortedCategories.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            ยังไม่มีหมวดหมู่
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {sortedCategories.map((cat) => (
              <li key={cat.id} className="py-2.5">
                {editingId === cat.id ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => saveEdit(cat.id)}
                        className="rounded-lg bg-emerald-600 p-1.5 text-white"
                        aria-label="บันทึก"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg bg-slate-100 p-1.5 text-slate-600"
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
                              ? 'border-slate-900'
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
                            ? 'text-slate-400 line-through'
                            : 'text-slate-800',
                        )}
                      >
                        {cat.name}
                      </span>
                      {cat.is_archived && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">
                          ซ่อนอยู่
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(cat)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        aria-label={`แก้ไข ${cat.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleArchive(cat)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        aria-label={cat.is_archived ? 'แสดงหมวดหมู่' : 'ซ่อนหมวดหมู่'}
                        title={cat.is_archived ? 'แสดงหมวดหมู่' : 'ซ่อนหมวดหมู่'}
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
    </section>
  )
}
