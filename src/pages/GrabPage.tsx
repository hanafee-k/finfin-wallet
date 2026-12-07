import { formatBaht } from '../lib/format'

export function GrabPage() {
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">
          รายได้ขับ Grab รายวัน
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          เตรียมบันทึก ค่ารอบ, ทิป, โบนัส, จำนวนเที่ยว, ชั่วโมง และค่าน้ำมัน/ค่าใช้จ่าย
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-slate-500">สุทธิวันนี้</span>
            <p className="mt-1 font-semibold text-slate-900">{formatBaht(0)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <span className="text-slate-500">เฉลี่ยต่อชั่วโมง</span>
            <p className="mt-1 font-semibold text-slate-900">{formatBaht(0)}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
