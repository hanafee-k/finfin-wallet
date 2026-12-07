import { db, type CategoryRecord } from './index'

export interface DefaultCategoryTemplate {
  name: string
  type: 'income' | 'expense'
  color: string
}

export const DEFAULT_CATEGORIES: readonly DefaultCategoryTemplate[] = [
  { name: 'อาหาร & เครื่องดื่ม', type: 'expense', color: '#f97316' },
  { name: 'เดินทาง & ค่ารถ', type: 'expense', color: '#3b82f6' },
  { name: 'ของใช้ & ช้อปปิ้ง', type: 'expense', color: '#ec4899' },
  { name: 'ค่าบิล & ที่พัก', type: 'expense', color: '#8b5cf6' },
  { name: 'สุขภาพ & อื่นๆ', type: 'expense', color: '#64748b' },
  { name: 'เงินเดือน', type: 'income', color: '#10b981' },
  { name: 'รายได้เสริม', type: 'income', color: '#06b6d4' },
  { name: 'เงินคืน / โบนัส', type: 'income', color: '#eab308' },
] as const

export const LOCAL_USER_ID = 'local'

let seedingPromise: Promise<void> | null = null

export async function ensureDefaultCategories(
  userId: string = LOCAL_USER_ID,
): Promise<void> {
  if (seedingPromise) return seedingPromise

  seedingPromise = (async () => {
    const existingCount = await db.categories
      .filter((c) => !c.deleted)
      .count()
    if (existingCount > 0) return

    const now = new Date().toISOString()
    const rows: CategoryRecord[] = DEFAULT_CATEGORIES.map((tpl) => ({
      id: crypto.randomUUID(),
      user_id: userId,
      name: tpl.name,
      type: tpl.type,
      color: tpl.color,
      is_archived: false,
      updated_at: now,
      deleted: false,
    }))

    await db.categories.bulkAdd(rows)
  })().finally(() => {
    seedingPromise = null
  })

  return seedingPromise
}
