import { Link } from 'react-router-dom'
import { Wallet } from 'lucide-react'

export function LoginPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center bg-slate-50 px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white">
          <Wallet className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">กระเป๋าตัง</h1>
        <p className="mt-1 text-xs text-slate-500">
          เข้าสู่ระบบด้วย Gmail เพื่อซิงค์ข้อมูลข้ามอุปกรณ์
        </p>
        <button
          type="button"
          disabled
          className="mt-6 w-full cursor-not-allowed rounded-xl bg-slate-200 px-4 py-3 text-sm font-semibold text-slate-500"
        >
          เข้าสู่ระบบด้วย Google (รอเชื่อมต่อ Supabase ในขั้นที่ 4)
        </button>
        <Link
          to="/"
          className="mt-4 inline-block text-xs font-medium text-emerald-700 hover:underline"
        >
          ใช้งานแบบออฟไลน์ก่อน
        </Link>
      </div>
    </div>
  )
}
