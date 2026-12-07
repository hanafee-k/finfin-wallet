import { Link } from 'react-router-dom'

export function SettingsPage() {
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">ตั้งค่าและสำรองข้อมูล</h2>
        <p className="mt-1 text-xs text-slate-500">
          เตรียมเชื่อมต่อบัญชี Google (Supabase Auth), ส่งออก/นำเข้า JSON &amp; CSV,
          และจัดการบัญชี
        </p>
        <div className="mt-4">
          <Link
            to="/login"
            className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            ไปหน้าเข้าสู่ระบบ
          </Link>
        </div>
      </div>
    </section>
  )
}
