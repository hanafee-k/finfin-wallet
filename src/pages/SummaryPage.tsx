export function SummaryPage() {
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">สรุปรายเดือน</h2>
        <p className="mt-1 text-xs text-slate-500">
          เตรียมแสดงกราฟสัดส่วนรายจ่ายแยกหมวดหมู่ (Recharts), รายรับ-รายจ่าย,
          เงินเหลือ และเทียบเดือนก่อนหน้า
        </p>
      </div>
    </section>
  )
}
